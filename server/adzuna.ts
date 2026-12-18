import type { ProfileSummary } from "../src/types.ts";
import { normalizePostedAt } from "../src/utils/date.ts";
import {
  getExperienceSpec,
  isClearlyTooSenior,
  type ExperienceLevel,
} from "../src/utils/experience.ts";
import {
  classifyJobType,
  classifyWorkMode,
  inferProfileFields,
  mapSourceCategoryToField,
  type JobField,
  type JobType,
  type WorkMode,
} from "../src/utils/jobMeta.ts";
import {
  classifyIndiaLocation,
  matchesLocations,
  sanitizeCustomCity,
  type IndiaLocation,
} from "../src/utils/location.ts";
import {
  isSafeExternalUrl,
  normalizeCompanyDedupeKey,
  normalizeTitleDedupeKey,
} from "../src/utils/validation.ts";
import { extractEmailsFromText } from "./hn.ts";

const ADZUNA_TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [1_200, 2_500];
const RESULTS_PER_PAGE = 50;
const PAGES_PER_QUERY = 3;
const QUERY_CONCURRENCY = 2;
const UNCACHED_REQUEST_GAP_MS = 280;
const RATE_LIMIT_BURST_RETRY_MS = 1_800;
const MIN_QUERIES = 6;
const MAX_QUERIES = 10;
const MAX_ADZUNA_JOBS = 900;
const MAX_DESC_CHARS = 1_800;

// Short-lived in-memory cache of public, non-personal Adzuna India API pages.
// Keeps "Load more" instant without re-querying the same public pages.
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 320;

interface CachedAdzunaPage {
  items: RawAdzunaItem[];
  expiresAt: number;
}

const publicPageCache = new Map<string, CachedAdzunaPage>();

function getCachedPage(key: string): RawAdzunaItem[] | null {
  const entry = publicPageCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    publicPageCache.delete(key);
    return null;
  }
  return entry.items;
}

function setCachedPage(key: string, items: RawAdzunaItem[]): void {
  if (publicPageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = publicPageCache.keys().next().value;
    if (oldestKey) publicPageCache.delete(oldestKey);
  }
  publicPageCache.set(key, { items, expiresAt: Date.now() + CACHE_TTL_MS });
}

export interface AdzunaJob {
  id: string;
  source: "adzuna";
  sourceLabel: "Adzuna India";
  companyName: string;
  companyWebsite: null;
  title: string;
  locationLabel: string;
  locationTags: IndiaLocation[];
  workMode: WorkMode;
  jobType: JobType;
  field: JobField | null;
  sourceCategoryTag: string;
  sourceCategoryLabel: string;
  postedAt: string | null;
  sourceUrl: string;
  applyUrl: string;
  text: string;
  emails: string[];
  urls: string[];
}

export interface AdzunaFetchResult {
  jobs: AdzunaJob[];
  configured: boolean;
  rawReturned: number;
  removedByLocation: number;
  removedByExperience: number;
  removedByDuplicates: number;
  queriesRun: string[];
  pagesFetched: number;
  failedRequests: number;
  rateLimited: boolean;
  error: string | null;
  warning: string | null;
}

interface RawAdzunaItem {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  created?: unknown;
  redirect_url?: unknown;
  company?: { display_name?: unknown } | null;
  location?: { display_name?: unknown; area?: unknown } | null;
  contract_type?: unknown;
  contract_time?: unknown;
  category?: { tag?: unknown; label?: unknown } | null;
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

async function fetchJsonWithRetry(
  url: string
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; message: string }> {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ADZUNA_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "StartupMatch-AdzunaIndia/1.0",
        },
        signal: controller.signal,
      });

      if (response.ok) {
        return { ok: true, data: await response.json() };
      }

      if (attempt < RETRY_DELAYS_MS.length && isRetryableStatus(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
        continue;
      }

      return { ok: false, status: response.status, message: `HTTP ${response.status}` };
    } catch (err) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
        continue;
      }
      const isTimeout = err instanceof Error && err.name === "AbortError";
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        message: isTimeout ? "Request timed out" : "Network error",
      };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, status: 503, message: "Service unavailable" };
}

function cleanRoleForQuery(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:founding|early[\s-]?stage|junior|jr\.?|senior|sr\.?|fresher|entry[\s-]?level|staff|principal|lead)\b/gi, " ")
    .replace(/[^a-zA-Z0-9+#./\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 4)
    .join(" ")
    .toLowerCase();
}

const SKILL_QUERY_MAP: Array<{ pattern: RegExp; query: string; entryQuery?: string }> = [
  // Technology & Data
  { pattern: /\bpython\b/i, query: "python developer", entryQuery: "python intern" },
  { pattern: /\b(?:machine\s+learning|deep\s+learning|pytorch|tensorflow|scikit|ml)\b/i, query: "machine learning engineer", entryQuery: "machine learning intern" },
  { pattern: /\b(?:ai|llm|generative\s+ai|genai|nlp|langchain|openai|rag|computer\s+vision)\b/i, query: "AI engineer", entryQuery: "AI engineer intern" },
  { pattern: /\b(?:sql|pandas|power\s*bi|tableau|analytics|data\s+analysis)\b/i, query: "data analyst", entryQuery: "data analyst intern" },
  { pattern: /\b(?:data\s+science|statistics)\b/i, query: "data scientist", entryQuery: "data science intern" },
  { pattern: /\b(?:react|next\.?js|vue|angular|svelte)\b/i, query: "react developer", entryQuery: "frontend developer intern" },
  { pattern: /\b(?:node\.?js|express|nestjs)\b/i, query: "node js developer", entryQuery: "backend developer intern" },
  { pattern: /\b(?:typescript|javascript)\b/i, query: "javascript developer", entryQuery: "web developer intern" },
  { pattern: /\b(?:java|spring\s*boot)\b/i, query: "java developer", entryQuery: "java developer intern" },
  { pattern: /\b(?:golang|\bgo\b)\b/i, query: "golang developer" },
  { pattern: /\b(?:c\+\+|cpp|rust|embedded)\b/i, query: "c++ developer" },
  { pattern: /\b(?:aws|gcp|azure|docker|kubernetes|terraform|devops|ci\/cd)\b/i, query: "cloud devops engineer", entryQuery: "cloud intern" },
  { pattern: /\b(?:flutter|react\s+native|android|kotlin|ios|swift)\b/i, query: "mobile app developer", entryQuery: "mobile developer intern" },
  { pattern: /\b(?:cybersecurity|security|infosec|pentest)\b/i, query: "cybersecurity analyst", entryQuery: "cybersecurity intern" },
  { pattern: /\b(?:testing|qa|selenium|playwright|cypress)\b/i, query: "QA engineer", entryQuery: "QA intern" },
  // Engineering (physical/core)
  { pattern: /\b(?:mechanical|solidworks|autocad|ansys|catia)\b/i, query: "mechanical engineer", entryQuery: "mechanical engineer trainee" },
  { pattern: /\b(?:electrical|plc|scada|power\s+systems|substation)\b/i, query: "electrical engineer", entryQuery: "electrical engineer trainee" },
  { pattern: /\b(?:civil|structural|staad|revit|site\s+engineer)\b/i, query: "civil engineer", entryQuery: "civil engineer trainee" },
  { pattern: /\b(?:chemical\s+engineer|process\s+engineer|aspen)\b/i, query: "chemical engineer", entryQuery: "chemical engineer trainee" },
  { pattern: /\b(?:electronics|vlsi|verilog|pcb|firmware|robotics)\b/i, query: "electronics engineer", entryQuery: "embedded systems intern" },
  // Design & Creative
  { pattern: /\b(?:figma|ui\/ux|ux|product\s+design)\b/i, query: "UI UX designer", entryQuery: "UI UX design intern" },
  { pattern: /\b(?:photoshop|illustrator|graphic\s+design|indesign|canva)\b/i, query: "graphic designer", entryQuery: "graphic design intern" },
  { pattern: /\b(?:premiere\s+pro|after\s+effects|video\s+edit|motion\s+design|animation)\b/i, query: "video editor", entryQuery: "video editing intern" },
  { pattern: /\b(?:interior\s+design|sketchup|3ds\s+max|architecture)\b/i, query: "interior designer", entryQuery: "architecture intern" },
  { pattern: /\b(?:fashion\s+design|textile\s+design|apparel)\b/i, query: "fashion designer", entryQuery: "fashion design intern" },
  // Marketing & Content
  { pattern: /\b(?:seo|sem|google\s+ads|meta\s+ads|digital\s+marketing|performance\s+marketing)\b/i, query: "digital marketing executive", entryQuery: "digital marketing intern" },
  { pattern: /\b(?:social\s+media|instagram|community\s+management)\b/i, query: "social media manager", entryQuery: "social media intern" },
  { pattern: /\b(?:content\s+writ|copywrit|blogging|editorial|journalis|technical\s+writ)\b/i, query: "content writer", entryQuery: "content writing intern" },
  { pattern: /\b(?:public\s+relations|communications|brand\s+management)\b/i, query: "communications executive", entryQuery: "marketing intern" },
  // Sales
  { pattern: /\b(?:sales|business\s+development|b2b|crm|lead\s+generation|cold\s+call)\b/i, query: "business development executive", entryQuery: "business development intern" },
  { pattern: /\b(?:account\s+management|key\s+account|client\s+relationship)\b/i, query: "account manager", entryQuery: "sales trainee" },
  // Operations & Product & HR
  { pattern: /\b(?:product\s+management|roadmap|jira)\b/i, query: "product manager", entryQuery: "product management intern" },
  { pattern: /\b(?:supply\s+chain|logistics|procurement|inventory|warehouse)\b/i, query: "supply chain executive", entryQuery: "operations intern" },
  { pattern: /\b(?:human\s+resources|recruitment|talent\s+acquisition|payroll|hrms)\b/i, query: "HR executive", entryQuery: "HR intern" },
  { pattern: /\b(?:customer\s+support|customer\s+service|customer\s+success|helpdesk)\b/i, query: "customer support executive", entryQuery: "customer support" },
  { pattern: /\b(?:project\s+management|program\s+management|operations)\b/i, query: "operations coordinator", entryQuery: "operations trainee" },
  // Finance
  { pattern: /\b(?:accounting|tally|gst|bookkeeping|accounts\s+payable)\b/i, query: "accountant", entryQuery: "accounts intern" },
  { pattern: /\b(?:audit|taxation|chartered\s+accountant|ca\s+inter|articleship)\b/i, query: "audit associate", entryQuery: "finance intern" },
  { pattern: /\b(?:finance|financial\s+modeling|cfa|banking|credit\s+analysis)\b/i, query: "financial analyst", entryQuery: "financial analyst intern" },
  { pattern: /\b(?:consulting|business\s+analysis|excel)\b/i, query: "business analyst", entryQuery: "business analyst intern" },
  // Healthcare
  { pattern: /\b(?:nursing|staff\s+nurse|gnm|b\.?sc\s+nursing|icu|patient\s+care)\b/i, query: "staff nurse", entryQuery: "trainee nurse" },
  { pattern: /\b(?:pharmacy|pharmacist|b\.?pharm|m\.?pharm|pharmacovigilance)\b/i, query: "pharmacist", entryQuery: "pharmacy trainee" },
  { pattern: /\b(?:physiotherapy|physiotherapist|rehabilitation)\b/i, query: "physiotherapist", entryQuery: "physiotherapy intern" },
  { pattern: /\b(?:clinical\s+research|mbbs|doctor|medical\s+officer|dentist)\b/i, query: "medical officer", entryQuery: "clinical intern" },
  { pattern: /\b(?:pathology|radiology|lab\s+technician|phlebotomy|diagnostics)\b/i, query: "lab technician", entryQuery: "lab technician trainee" },
  { pattern: /\b(?:nutrition|dietitian|psychology|counseling|counselling)\b/i, query: "counselor", entryQuery: "psychology intern" },
  // Education
  { pattern: /\b(?:teaching|teacher|b\.?ed|classroom|lesson\s+planning|montessori)\b/i, query: "school teacher", entryQuery: "assistant teacher" },
  { pattern: /\b(?:tutor|tutoring|coaching|ielts|spoken\s+english|faculty)\b/i, query: "subject tutor", entryQuery: "teaching intern" },
  { pattern: /\b(?:curriculum|instructional\s+design|corporate\s+training|trainer)\b/i, query: "training specialist", entryQuery: "curriculum intern" },
  // Hospitality
  { pattern: /\b(?:chef|culinary|cooking|bakery|pastry|kitchen)\b/i, query: "commis chef", entryQuery: "kitchen trainee" },
  { pattern: /\b(?:hotel\s+management|front\s+desk|housekeeping|hospitality|f&b)\b/i, query: "hotel front office", entryQuery: "hotel management trainee" },
  { pattern: /\b(?:barista|restaurant|catering|banquet|event\s+management)\b/i, query: "hospitality executive", entryQuery: "event management intern" },
  // Retail
  { pattern: /\b(?:retail|store\s+operations|visual\s+merchandising|cashier|showroom)\b/i, query: "retail store executive", entryQuery: "retail trainee" },
  { pattern: /\b(?:merchandising|pos\s+billing|inventory\s+control)\b/i, query: "store associate", entryQuery: "store assistant" },
  // Manufacturing
  { pattern: /\b(?:cnc|production\s+planning|quality\s+control|lean\s+manufacturing|six\s+sigma)\b/i, query: "production supervisor", entryQuery: "production trainee" },
  { pattern: /\b(?:manufacturing|plant\s+operations|assembly\s+line|quality\s+assurance)\b/i, query: "quality control inspector", entryQuery: "apprentice manufacturing" },
  // Non-profit & Social Impact
  { pattern: /\b(?:ngo|non[\s-]?profit|social\s+work|msw|community\s+outreach|livelihood)\b/i, query: "NGO program coordinator", entryQuery: "NGO intern" },
  { pattern: /\b(?:fundraising|grant\s+writing|csr|monitoring\s+and\s+evaluation|sustainability)\b/i, query: "CSR executive", entryQuery: "social impact intern" },
  // Government & Public Sector
  { pattern: /\b(?:public\s+policy|governance|urban\s+planning|public\s+sector|e[\s-]?governance)\b/i, query: "public policy analyst", entryQuery: "policy research intern" },
  { pattern: /\b(?:government|municipal|psu|regulatory|public\s+administration)\b/i, query: "government project associate", entryQuery: "government fellowship" },
  // Research
  { pattern: /\b(?:biotechnology|microbiology|chemistry|biology|molecular|lab\s+research)\b/i, query: "research associate", entryQuery: "research intern" },
  { pattern: /\b(?:market\s+research|ux\s+research|economist|qualitative\s+research)\b/i, query: "research analyst", entryQuery: "research assistant" },
  // Skilled Trades
  { pattern: /\b(?:electrician|wiring|electrical\s+maintenance|iti\s+electrical)\b/i, query: "electrician", entryQuery: "electrical apprentice" },
  { pattern: /\b(?:plumber|plumbing|pipe\s+fitting)\b/i, query: "plumber", entryQuery: "plumbing technician" },
  { pattern: /\b(?:hvac|ac\s+technician|refrigeration)\b/i, query: "HVAC technician", entryQuery: "AC technician trainee" },
  { pattern: /\b(?:welder|welding|fitter|machinist|carpenter|mechanic|automotive\s+service)\b/i, query: "maintenance technician", entryQuery: "ITI apprentice" },
  { pattern: /\b(?:driver|forklift|crane\s+operator|field\s+technician)\b/i, query: "field service technician", entryQuery: "technician trainee" },
];

const FIELD_QUERY_BANK: Record<JobField, { entry: string[]; general: string[] }> = {
  Technology: {
    entry: ["software engineer intern", "graduate engineer trainee", "data analyst intern", "web developer intern", "software developer", "IT support"],
    general: ["software engineer", "software developer", "backend engineer", "full stack developer", "data analyst", "IT support engineer"],
  },
  Engineering: {
    entry: ["graduate engineer trainee", "engineering intern", "mechanical engineer trainee", "electrical engineer trainee", "junior engineer", "apprentice engineer"],
    general: ["mechanical engineer", "electrical engineer", "civil engineer", "site engineer", "project engineer", "design engineer"],
  },
  "Design & Creative": {
    entry: ["graphic design intern", "UI UX design intern", "video editing intern", "junior designer", "creative intern", "freelance designer"],
    general: ["graphic designer", "UI UX designer", "video editor", "visual designer", "interior designer", "creative designer"],
  },
  "Marketing & Content": {
    entry: ["digital marketing intern", "content writing intern", "social media intern", "marketing trainee", "junior copywriter", "part time content writer"],
    general: ["digital marketing executive", "content writer", "social media manager", "marketing executive", "SEO specialist", "communications specialist"],
  },
  Sales: {
    entry: ["sales intern", "business development intern", "sales trainee", "inside sales executive", "field sales executive", "junior sales"],
    general: ["business development executive", "sales executive", "account executive", "inside sales", "relationship manager", "field sales"],
  },
  Operations: {
    entry: ["management trainee", "operations intern", "operations coordinator", "HR intern", "customer support executive", "office assistant"],
    general: ["operations executive", "operations coordinator", "supply chain executive", "HR executive", "project coordinator", "customer support"],
  },
  Healthcare: {
    entry: ["trainee nurse", "medical intern", "pharmacy trainee", "lab technician trainee", "healthcare assistant", "hospital coordinator"],
    general: ["staff nurse", "pharmacist", "lab technician", "medical officer", "physiotherapist", "healthcare executive"],
  },
  Education: {
    entry: ["assistant teacher", "teaching intern", "tutor", "part time teacher", "academic counselor", "training coordinator"],
    general: ["school teacher", "tutor", "trainer", "lecturer", "curriculum developer", "academic coordinator"],
  },
  Finance: {
    entry: ["finance intern", "accounts intern", "audit associate", "junior accountant", "management trainee finance", "billing executive"],
    general: ["accountant", "financial analyst", "accounts executive", "audit associate", "tax consultant", "banking executive"],
  },
  Hospitality: {
    entry: ["hotel management trainee", "kitchen trainee", "front desk receptionist", "restaurant staff", "barista", "event coordinator intern"],
    general: ["hotel front office", "chef", "housekeeping supervisor", "restaurant manager", "guest relations executive", "event coordinator"],
  },
  Retail: {
    entry: ["retail trainee", "store associate", "cashier", "retail sales associate", "part time store assistant", "showroom executive"],
    general: ["store manager", "retail sales executive", "visual merchandiser", "store associate", "cashier", "inventory executive"],
  },
  Manufacturing: {
    entry: ["production trainee", "apprentice manufacturing", "quality control trainee", "machine operator", "graduate engineer trainee", "assembly operator"],
    general: ["production supervisor", "quality control engineer", "manufacturing engineer", "plant operator", "machine operator", "maintenance engineer"],
  },
  "Non-profit & Social Impact": {
    entry: ["NGO intern", "social work intern", "field coordinator", "program associate NGO", "community coordinator", "CSR intern"],
    general: ["NGO program coordinator", "social worker", "community outreach coordinator", "CSR executive", "program officer", "fundraising executive"],
  },
  "Government & Public Sector": {
    entry: ["policy research intern", "government project associate", "public policy intern", "project assistant", "graduate apprentice", "research assistant"],
    general: ["public policy analyst", "government project coordinator", "project associate", "urban planner", "research officer", "administrative officer"],
  },
  Research: {
    entry: ["research intern", "research assistant", "junior research fellow", "lab assistant", "market research intern", "project assistant"],
    general: ["research associate", "research analyst", "research scientist", "lab technician", "market research analyst", "clinical research associate"],
  },
  "Skilled Trades": {
    entry: ["ITI apprentice", "electrical apprentice", "technician trainee", "helper technician", "AC technician trainee", "mechanic apprentice"],
    general: ["electrician", "maintenance technician", "HVAC technician", "plumber", "mechanic", "welder"],
  },
};

const TRANSFERABLE_QUERIES: Array<{ pattern: RegExp; field: JobField; query: string }> = [
  { pattern: /\b(?:python|sql|excel|data|analytics|statistics|research|math)\b/i, field: "Research", query: "research assistant" },
  { pattern: /\b(?:python|sql|excel|data|analytics|statistics|finance|audit)\b/i, field: "Operations", query: "operations coordinator" },
  { pattern: /\b(?:python|sql|excel|data|analytics|engineering|software)\b/i, field: "Education", query: "technical trainer" },
  { pattern: /\b(?:communication|writing|content|teaching|mentoring|presentation|community)\b/i, field: "Non-profit & Social Impact", query: "NGO program coordinator" },
  { pattern: /\b(?:communication|customer|support|sales|hospitality|retail|patient)\b/i, field: "Operations", query: "customer support executive" },
  { pattern: /\b(?:communication|customer|retail|hospitality|event)\b/i, field: "Hospitality", query: "event coordinator" },
  { pattern: /\b(?:teaching|mentoring|training|tutor|education)\b/i, field: "Education", query: "part time tutor" },
  { pattern: /\b(?:policy|writing|research|economics|law|social|data)\b/i, field: "Government & Public Sector", query: "public policy associate" },
  { pattern: /\b(?:health|biology|chemistry|care|psychology|science)\b/i, field: "Healthcare", query: "healthcare coordinator" },
  { pattern: /\b(?:design|video|photo|creative|marketing|social\s+media|art)\b/i, field: "Marketing & Content", query: "social media coordinator" },
  { pattern: /\b(?:management|planning|project|coordination|logistics|admin|operations)\b/i, field: "Non-profit & Social Impact", query: "project coordinator NGO" },
  { pattern: /\b(?:hardware|electrical|mechanical|repair|maintenance|tools|electronics)\b/i, field: "Skilled Trades", query: "field service technician" },
  { pattern: /\b(?:retail|sales|cash|inventory|billing|accounts)\b/i, field: "Retail", query: "store coordinator" },
  { pattern: /\b(?:writing|editing|english|blog|journalism|content)\b/i, field: "Marketing & Content", query: "freelance content writer" },
];

const GENERAL_CROSS_FIELD_QUERIES = [
  "project coordinator",
  "operations coordinator",
  "NGO program associate",
  "research assistant",
  "training coordinator",
  "customer support executive",
];

/**
 * Builds 6 to 10 diverse Adzuna India search queries from a user's profile across
 * any of the 16 fields (corporate, non-corporate, startups, established employers,
 * small businesses, non-profits, and public sector). Never forces tech-only defaults
 * onto non-tech users. When `includeOutsideBackground` is true, swaps in cross-field
 * transferable-skill queries.
 */
export function buildBroadAdzunaQueries(
  summary: ProfileSummary,
  experienceLevel: ExperienceLevel,
  includeOutsideBackground = false
): string[] {
  const spec = getExperienceSpec(experienceLevel);
  const queries: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string) => {
    const cleaned = raw.replace(/\s+/g, " ").trim();
    if (cleaned.length < 3 || cleaned.length > 60) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    queries.push(cleaned);
  };

  const skillsAndProfile = [
    ...summary.topSkills,
    summary.headline,
    ...summary.startupRoles.map((r) => r.title),
    ...summary.projectTypes.map((p) => p.category),
    summary.overview.slice(0, 400),
  ].join(" ");

  const cleanRoles = summary.startupRoles
    .map((r) => cleanRoleForQuery(r.title))
    .filter((r) => r.length >= 3);

  const profileFields = inferProfileFields({
    topSkills: summary.topSkills,
    headline: summary.headline,
    roleTitles: summary.startupRoles.map((r) => r.title),
    projectCategories: summary.projectTypes.map((p) => p.category),
    overview: summary.overview,
  });
  const primaryFieldSet = new Set<JobField>(profileFields);
  const primaryField: JobField = profileFields[0] ?? "Operations";
  const matchedSkills = SKILL_QUERY_MAP.filter((entry) => entry.pattern.test(skillsAndProfile));

  const coreBudget = includeOutsideBackground ? 6 : MAX_QUERIES;

  if (spec.includeInternships) {
    // 1. Entry/intern/trainee queries tailored to the user's inferred primary field(s).
    for (const field of profileFields.slice(0, 2)) {
      const bank = FIELD_QUERY_BANK[field];
      for (const q of bank.entry.slice(0, 2)) {
        if (queries.length < Math.min(coreBudget, 4)) add(q);
      }
    }

    // 2. User's own target roles as intern/trainee variants.
    for (const role of cleanRoles.slice(0, 2)) {
      if (queries.length >= Math.min(coreBudget, 5)) break;
      if (/\b(?:intern|trainee|apprentice)\b/i.test(role)) {
        add(role);
      } else {
        add(`${role} intern`);
      }
    }

    // 3. Skill-derived entry-level and standard queries for a mix of role types.
    for (const skill of matchedSkills) {
      if (queries.length >= Math.min(coreBudget, 7)) break;
      if (skill.entryQuery) add(skill.entryQuery);
    }
    for (const skill of matchedSkills) {
      if (queries.length >= Math.min(coreBudget, 8)) break;
      add(skill.query);
    }

    // 4. Un-leveled target roles so full-time/part-time/contract roles without "intern" appear.
    for (const role of cleanRoles.slice(0, 2)) {
      if (queries.length >= coreBudget) break;
      add(role);
    }

    // 5. Fill remaining core slots from the user's inferred field bank(s).
    for (const field of profileFields.length > 0 ? profileFields : [primaryField]) {
      for (const q of FIELD_QUERY_BANK[field].entry) {
        if (queries.length >= coreBudget) break;
        add(q);
      }
    }
  } else {
    const levelPrefix =
      experienceLevel === "4-7 years"
        ? "senior "
        : experienceLevel === "7+ years"
          ? "lead "
          : experienceLevel === "1-2 years"
            ? "junior "
            : "";

    // 1. Clean target roles (plus one level-hinted variant).
    for (const role of cleanRoles.slice(0, 3)) {
      if (queries.length < coreBudget) add(role);
    }
    if (
      levelPrefix &&
      cleanRoles[0] &&
      !/\b(?:junior|senior|lead|staff|trainee|apprentice)\b/i.test(cleanRoles[0]) &&
      queries.length < coreBudget
    ) {
      add(`${levelPrefix}${cleanRoles[0]}`);
    }

    // 2. Skill-based role queries.
    for (const skill of matchedSkills) {
      if (queries.length >= Math.min(coreBudget, 7)) break;
      add(skill.query);
    }

    // 3. Domain-appropriate broad queries (including non-corporate & mixed role types).
    for (const field of profileFields.length > 0 ? profileFields : [primaryField]) {
      for (const q of FIELD_QUERY_BANK[field].general) {
        if (queries.length >= coreBudget) break;
        add(q);
      }
    }
  }

  // 4. When "Also show roles outside my background" is ON, blend 3–4 cross-field
  // transferable-skill queries from fields outside the user's primary field(s).
  if (includeOutsideBackground) {
    const crossFieldMatches = TRANSFERABLE_QUERIES.filter(
      (item) => !primaryFieldSet.has(item.field) && item.pattern.test(skillsAndProfile)
    );
    for (const item of crossFieldMatches) {
      if (queries.length >= MAX_QUERIES) break;
      add(item.query);
    }
    for (const fallback of GENERAL_CROSS_FIELD_QUERIES) {
      if (queries.length >= MAX_QUERIES) break;
      add(fallback);
    }
  }

  // 5. Final safety pad using the user's primary field (never forcing tech onto non-tech users).
  const fieldSafetyPad = spec.includeInternships
    ? [...FIELD_QUERY_BANK[primaryField].entry, ...FIELD_QUERY_BANK[primaryField].general]
    : [...FIELD_QUERY_BANK[primaryField].general, ...FIELD_QUERY_BANK[primaryField].entry];
  for (const fallback of [...fieldSafetyPad, ...GENERAL_CROSS_FIELD_QUERIES]) {
    if (queries.length >= MIN_QUERIES) break;
    add(fallback);
  }

  return queries.slice(0, MAX_QUERIES);
}

export function isAdzunaConfigured(): boolean {
  return Boolean(process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim());
}

function toAdzunaWhereParam(locations: IndiaLocation[], customCity: string): string {
  const cleanCity = sanitizeCustomCity(customCity);
  const specific = locations.filter((loc) => loc !== "All India");

  if (cleanCity && specific.length === 0) {
    return cleanCity;
  }
  if (specific.length === 1 && specific[0] !== "Remote" && !cleanCity) {
    const city = specific[0];
    if (city === "Delhi NCR") return "Delhi";
    return city;
  }
  return "";
}

export async function fetchAdzunaIndiaJobs(params: {
  summary: ProfileSummary;
  locations: IndiaLocation[];
  customCity: string;
  experienceLevel: ExperienceLevel;
  includeOutsideBackground?: boolean;
  excludeIds?: Set<string>;
}): Promise<AdzunaFetchResult> {
  const appId = process.env.ADZUNA_APP_ID?.trim() || "";
  const appKey = process.env.ADZUNA_APP_KEY?.trim() || "";

  if (!appId || !appKey) {
    return {
      jobs: [],
      configured: false,
      rawReturned: 0,
      removedByLocation: 0,
      removedByExperience: 0,
      removedByDuplicates: 0,
      queriesRun: [],
      pagesFetched: 0,
      failedRequests: 0,
      rateLimited: false,
      error: "ADZUNA_APP_ID and ADZUNA_APP_KEY are not set in Settings > Secrets.",
      warning:
        "Adzuna India isn't configured yet — add ADZUNA_APP_ID and ADZUNA_APP_KEY in Settings > Secrets to include Adzuna listings.",
    };
  }

  const cleanCity = sanitizeCustomCity(params.customCity);
  const specific = params.locations.filter((loc) => loc !== "All India");
  const isRemoteOnly = specific.length === 1 && specific[0] === "Remote" && !cleanCity;
  const whereParam = toAdzunaWhereParam(params.locations, cleanCity);

  const queries = buildBroadAdzunaQueries(
    params.summary,
    params.experienceLevel,
    Boolean(params.includeOutsideBackground)
  );
  const excludeIds = params.excludeIds ?? new Set<string>();

  const collectedRaw: RawAdzunaItem[] = [];
  let pagesFetched = 0;
  let failedRequests = 0;
  let rateLimited = false;
  let authFailed = false;
  let lastErrorMessage: string | null = null;

  let burstRetryUsed = false;
  let nextUncachedAllowedAt = 0;
  const waitForRequestSlot = async (): Promise<void> => {
    const now = Date.now();
    const scheduled = Math.max(now, nextUncachedAllowedAt);
    nextUncachedAllowedAt = scheduled + UNCACHED_REQUEST_GAP_MS;
    const waitMs = scheduled - now;
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  };

  // Track queries that still returned a full page of 50 so we fetch page 1 of
  // every query first (maximizing role diversity), then page 2, then page 3.
  let activeQueries = queries.map((baseQuery) =>
    isRemoteOnly && !/\bremote\b/i.test(baseQuery) ? `${baseQuery} remote` : baseQuery
  );

  for (let page = 1; page <= PAGES_PER_QUERY; page++) {
    if (activeQueries.length === 0 || rateLimited || authFailed) break;
    const nextPageQueries: Array<string | null> = new Array(activeQueries.length).fill(null);
    let cursor = 0;

    const runWorker = async () => {
      while (cursor < activeQueries.length) {
        if (rateLimited || authFailed) return;
        const idx = cursor;
        cursor += 1;
        const what = activeQueries[idx];

        const cacheKey = `${what.toLowerCase()}|${whereParam.toLowerCase()}|${page}`;
        const cached = getCachedPage(cacheKey);
        if (cached) {
          pagesFetched++;
          collectedRaw.push(...cached);
          if (cached.length >= RESULTS_PER_PAGE) {
            nextPageQueries[idx] = what;
          }
          continue;
        }

        const url = new URL(`https://api.adzuna.com/v1/api/jobs/in/search/${page}`);
        url.searchParams.set("app_id", appId);
        url.searchParams.set("app_key", appKey);
        url.searchParams.set("results_per_page", String(RESULTS_PER_PAGE));
        url.searchParams.set("what", what);
        if (whereParam) {
          url.searchParams.set("where", whereParam);
        }
        url.searchParams.set("sort_by", "relevance");
        url.searchParams.set("content-type", "application/json");

        await waitForRequestSlot();
        if (rateLimited || authFailed) return;
        let res = await fetchJsonWithRetry(url.toString());

        // Distinguish a short per-second burst 429 from a sustained per-minute quota limit.
        if (!res.ok && res.status === 429 && !burstRetryUsed && !rateLimited) {
          burstRetryUsed = true;
          nextUncachedAllowedAt = Math.max(
            nextUncachedAllowedAt,
            Date.now() + RATE_LIMIT_BURST_RETRY_MS
          );
          await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_BURST_RETRY_MS));
          if (!rateLimited && !authFailed) {
            res = await fetchJsonWithRetry(url.toString());
          }
        }

        if (!res.ok) {
          failedRequests++;
          if (res.status === 401 || res.status === 403) {
            authFailed = true;
            lastErrorMessage = `HTTP ${res.status} (invalid App ID or App Key)`;
          } else if (res.status === 429) {
            rateLimited = true;
            lastErrorMessage = "HTTP 429 (Adzuna rate limit reached)";
          } else {
            lastErrorMessage = res.message;
          }
          continue;
        }

        pagesFetched++;
        const items = Array.isArray((res.data as { results?: unknown })?.results)
          ? ((res.data as { results: RawAdzunaItem[] }).results)
          : [];
        setCachedPage(cacheKey, items);
        collectedRaw.push(...items);

        // Stop paginating this query once Adzuna returns fewer than a full page of 50.
        if (items.length >= RESULTS_PER_PAGE) {
          nextPageQueries[idx] = what;
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(QUERY_CONCURRENCY, activeQueries.length) }, () => runWorker())
    );
    activeQueries = nextPageQueries.filter((q): q is string => q !== null);
  }

  const jobs: AdzunaJob[] = [];
  const seenIds = new Set<string>(excludeIds);
  const seenPairs = new Set<string>();
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByExperience = 0;
  let removedByDuplicates = 0;

  for (const item of collectedRaw) {
    const rawId =
      typeof item?.id === "string" || typeof item?.id === "number" ? String(item.id).trim() : "";
    const companyName =
      typeof item?.company?.display_name === "string" ? item.company.display_name.trim() : "";
    const rawTitle = typeof item?.title === "string" ? item.title.trim() : "";
    const title = rawTitle.replace(/<\/?strong>/gi, "").replace(/\s+/g, " ").trim();
    const redirectUrl = typeof item?.redirect_url === "string" ? item.redirect_url.trim() : "";
    if (!rawId || !companyName || !title || !isSafeExternalUrl(redirectUrl)) continue;

    rawReturned++;

    const id = `az_${rawId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48)}`;
    if (excludeIds.has(id)) continue;
    if (seenIds.has(id)) {
      removedByDuplicates++;
      continue;
    }

    const companyDedupe = normalizeCompanyDedupeKey(companyName);
    const titleDedupe = normalizeTitleDedupeKey(title);
    const pairKey = companyDedupe && titleDedupe ? `${companyDedupe}::${titleDedupe}` : "";
    if (pairKey && seenPairs.has(pairKey)) {
      removedByDuplicates++;
      continue;
    }

    const displayLoc =
      typeof item?.location?.display_name === "string" ? item.location.display_name.trim() : "";
    const rawLoc = !displayLoc
      ? "India"
      : /\bindia$/i.test(displayLoc)
        ? displayLoc
        : `${displayLoc}, India`;
    const areaText = Array.isArray(item?.location?.area)
      ? item.location.area.filter((x): x is string => typeof x === "string").join(", ")
      : "";
    const loc = classifyIndiaLocation(rawLoc, areaText);
    if (!loc.isIndiaEligible || !matchesLocations(loc.tags, params.locations, cleanCity, `${rawLoc} ${areaText}`)) {
      removedByLocation++;
      continue;
    }

    const rawDesc = typeof item?.description === "string" ? item.description.trim() : "";
    const cleanedDesc = rawDesc.replace(/<\/?strong>/gi, "").replace(/\s+/g, " ").trim();
    if (isClearlyTooSenior(title, cleanedDesc, params.experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const postedAt = normalizePostedAt(item.created);
    const contractType = typeof item?.contract_type === "string" ? item.contract_type.trim() : "";
    const contractTime = typeof item?.contract_time === "string" ? item.contract_time.trim() : "";
    const sourceCategoryTag =
      typeof item?.category?.tag === "string" ? item.category.tag.trim() : "";
    const sourceCategoryLabel =
      typeof item?.category?.label === "string" ? item.category.label.trim() : "";
    const workMode = classifyWorkMode(rawLoc, "", `${title}\n${cleanedDesc}`, loc.tags.includes("Remote"));
    const jobType = classifyJobType(title, cleanedDesc, contractType, contractTime);
    const field = mapSourceCategoryToField(sourceCategoryTag, sourceCategoryLabel, title, cleanedDesc);
    const fullText = `${companyName} — ${title}\nLocation: ${loc.displayLabel}\n\n${cleanedDesc}`
      .trim()
      .slice(0, MAX_DESC_CHARS);

    seenIds.add(id);
    if (pairKey) seenPairs.add(pairKey);
    jobs.push({
      id,
      source: "adzuna",
      sourceLabel: "Adzuna India",
      companyName: companyName.slice(0, 120),
      companyWebsite: null,
      title: title.slice(0, 160),
      locationLabel: loc.displayLabel,
      locationTags: loc.tags,
      workMode,
      jobType,
      field,
      sourceCategoryTag,
      sourceCategoryLabel,
      postedAt,
      sourceUrl: redirectUrl,
      applyUrl: redirectUrl,
      text: fullText,
      emails: extractEmailsFromText(cleanedDesc),
      urls: [redirectUrl],
    });
  }

  let error: string | null = null;
  let warning: string | null = null;
  if (authFailed) {
    error = "Adzuna India rejected the App ID or App Key (check Settings > Secrets).";
    warning = error;
  } else if (rateLimited && jobs.length === 0) {
    error = "Adzuna India hit its rate limit (HTTP 429); continued with the other sources.";
    warning = error;
  } else if (rateLimited) {
    error = `Adzuna India hit its rate limit (HTTP 429) after ${pagesFetched} pages; kept the ${jobs.length} unique openings already fetched.`;
  } else if (failedRequests > 0 && pagesFetched === 0) {
    error = `Adzuna India request failed (${lastErrorMessage ?? "unavailable"}); continued with the other sources.`;
    warning = error;
  } else if (failedRequests > 0) {
    error = `${failedRequests} Adzuna request${failedRequests === 1 ? "" : "s"} failed (${lastErrorMessage ?? "error"}); kept results from the remaining pages.`;
  }

  return {
    jobs: jobs.slice(0, MAX_ADZUNA_JOBS),
    configured: true,
    rawReturned,
    removedByLocation,
    removedByExperience,
    removedByDuplicates,
    queriesRun: queries,
    pagesFetched,
    failedRequests,
    rateLimited,
    error,
    warning,
  };
}
