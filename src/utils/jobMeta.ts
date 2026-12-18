import { extractRequiredYearRanges, isInternshipOnlyTitle } from "./experience.ts";

export const WORK_MODES = ["Remote", "Hybrid", "On-site", "Not listed"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const ROLE_LEVELS = [
  "Intern",
  "Entry / Junior",
  "Mid-level",
  "Senior",
  "Lead / Staff",
  "Not specified",
] as const;
export type RoleLevel = (typeof ROLE_LEVELS)[number];

export const EXPERIENCE_ASKED_BUCKETS = [
  "Fresher / 0 yrs",
  "0–2 yrs",
  "2–5 yrs",
  "5+ yrs",
  "Not listed",
] as const;
export type ExperienceAskedBucket = (typeof EXPERIENCE_ASKED_BUCKETS)[number];

export const SORT_OPTIONS = [
  "Best match",
  "Newest",
  "Least experience required",
  "Company A-Z",
] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const JOB_TYPES = [
  "Full-time",
  "Part-time",
  "Internship",
  "Contract",
  "Freelance",
  "Apprenticeship/Trainee",
] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_FIELDS = [
  "Technology",
  "Engineering",
  "Design & Creative",
  "Marketing & Content",
  "Sales",
  "Operations",
  "Healthcare",
  "Education",
  "Finance",
  "Hospitality",
  "Retail",
  "Manufacturing",
  "Non-profit & Social Impact",
  "Government & Public Sector",
  "Research",
  "Skilled Trades",
] as const;
export type JobField = (typeof JOB_FIELDS)[number];

const HYBRID_PATTERN =
  /\b(?:hybrid|flexible\s+office|few\s+days\s+(?:in|a\s+week\s+in)\s+(?:the\s+)?office|2\s*[-–]\s*3\s*days\s*(?:in|from)\s*office|3\s*days\s*(?:in|from)\s*office)\b/i;

const REMOTE_PATTERN =
  /\b(?:remote|work\s+from\s+home|wfh|distributed\s+(?:team|company|workforce)|100%\s*remote|fully\s*remote|remote[\s-]first)\b/i;

const ONSITE_PATTERN =
  /\b(?:on[\s-]?site|in[\s-]?office|in[\s-]?person|office[\s-]?based|work\s+from\s+office|wfo)\b/i;

export function isWorkMode(value: unknown): value is WorkMode {
  return typeof value === "string" && (WORK_MODES as readonly string[]).includes(value);
}

export function isRoleLevel(value: unknown): value is RoleLevel {
  return typeof value === "string" && (ROLE_LEVELS as readonly string[]).includes(value);
}

export function isJobType(value: unknown): value is JobType {
  return typeof value === "string" && (JOB_TYPES as readonly string[]).includes(value);
}

export function isJobField(value: unknown): value is JobField {
  return typeof value === "string" && (JOB_FIELDS as readonly string[]).includes(value);
}

const INTERN_TYPE_PATTERN = /\b(?:intern|internship|summer\s+analyst|co[\s-]?op)\b/i;
const TRAINEE_TYPE_PATTERN =
  /\b(?:apprentice|apprenticeship|trainee|graduate\s+engineer\s+trainee|management\s+trainee|articleship|industrial\s+training)\b/i;
const GET_ACRONYM_PATTERN = /\bG\.?E\.?T\.?\b/;
const FREELANCE_TYPE_PATTERN =
  /\b(?:freelance|freelancer|gig\s+(?:worker|role|job)|independent\s+contractor|project[\s-]?based)\b/i;
const CONTRACT_TITLE_PATTERN =
  /(?:\b(?:fixed[\s-]?term|contract[\s-]?to[\s-]?hire|\bc2h\b|temporary|\btemp\b|on\s+contract|third[\s-]?party\s+payroll|contractual|contract\s+(?:role|position|basis|job|hire|staff))\b|(?:[(\[|—–-]\s*contract\s*[)\]]?$)|\bcontract\b\s*$)/i;
const CONTRACT_BODY_PATTERN =
  /\b(?:fixed[\s-]?term|contract[\s-]?to[\s-]?hire|\bc2h\b|on\s+contract|contract\s+(?:basis|role|position|hire|employment)|contractual\s+(?:role|basis|position)|\d+\s*(?:\+|plus)?\s*months?\s+contract|third[\s-]?party\s+payroll)\b/i;
const PART_TIME_PATTERN =
  /\b(?:part[\s_-]?time|half[\s-]?day|weekend\s+(?:only|shift|role)|hourly\s+(?:role|basis|pay))\b/i;

export function classifyJobType(
  title: string,
  text = "",
  contractType = "",
  contractTime = ""
): JobType {
  const cleanTitle = (title || "").trim();
  const ct = (contractType || "").trim().toLowerCase();
  const ctime = (contractTime || "").trim().toLowerCase();
  const header = `${cleanTitle} ${ct} ${ctime} ${(text || "").slice(0, 350)}`;
  const body = (text || "").slice(0, 1_400);

  if (
    TRAINEE_TYPE_PATTERN.test(cleanTitle) ||
    GET_ACRONYM_PATTERN.test(cleanTitle) ||
    TRAINEE_TYPE_PATTERN.test(ct) ||
    TRAINEE_TYPE_PATTERN.test(ctime)
  ) {
    return "Apprenticeship/Trainee";
  }
  if (
    INTERN_TYPE_PATTERN.test(cleanTitle) ||
    INTERN_TYPE_PATTERN.test(ct) ||
    INTERN_TYPE_PATTERN.test(ctime) ||
    isInternshipOnlyTitle(cleanTitle)
  ) {
    return "Internship";
  }
  if (FREELANCE_TYPE_PATTERN.test(header)) {
    return "Freelance";
  }
  if (
    ct === "contract" ||
    ct.includes("temporary") ||
    CONTRACT_TITLE_PATTERN.test(cleanTitle) ||
    CONTRACT_TITLE_PATTERN.test(ct) ||
    CONTRACT_TITLE_PATTERN.test(ctime) ||
    CONTRACT_BODY_PATTERN.test(body)
  ) {
    return "Contract";
  }
  if (
    ctime === "part_time" ||
    ctime.includes("part") ||
    ct === "part_time" ||
    ct.includes("part_time") ||
    PART_TIME_PATTERN.test(header)
  ) {
    return "Part-time";
  }
  return "Full-time";
}

const SOFTWARE_TECH_HINT =
  /\b(?:software|developer|frontend|front[\s-]?end|backend|back[\s-]?end|full[\s-]?stack|fullstack|web\s+dev|mobile\s+app|android|ios|react|node\.?js|python|java\b|javascript|typescript|golang|devops|sre|cloud|cybersecurity|infosec|data\s+(?:engineer|scientist|analyst)|machine\s+learning|artificial\s+intelligence|\bai\b|\bml\b|\bsde\b|\bswe\b|qa\s+engineer|sdet|test\s+automation|database|dba|sysadmin|it\s+support|network\s+engineer|blockchain|erp|sap\b|salesforce)\b/i;

const PHYSICAL_ENGINEERING_HINT =
  /\b(?:mechanical|electrical|electronics|civil|structural|chemical|aerospace|automotive|mechatronics|robotics|hardware|vlsi|embedded|firmware|pcb|cad|autocad|solidworks|piping|hvac\s+engineer|instrumentation|metallurgy|industrial\s+engineer|geotechnical|power\s+systems|telecom|rf\s+engineer|renewable\s+energy|solar\s+engineer)\b/i;

const FIELD_PATTERNS: Array<{ field: JobField; pattern: RegExp }> = [
  {
    field: "Healthcare",
    pattern:
      /\b(?:nurse|nursing|staff\s+nurse|doctor|physician|mbbs|md\b|dentist|dental|pharmacist|pharmacy|physiotherapist|physiotherapy|therapist|clinical|hospital|medical|healthcare|health\s+care|radiolog|patholog|lab\s+technician|phlebotom|paramedic|optometrist|nutritionist|dietitian|ayurveda|biomedical|psychologist|counselor|counsellor|patient\s+care|pharma|regulatory\s+affairs|pharmacovigilance)\b/i,
  },
  {
    field: "Education",
    pattern:
      /\b(?:teacher|teaching|tutor|faculty|professor|lecturer|instructor|educator|curriculum|school|principal|headmaster|academic|pedagogy|montessori|kindergarten|edtech|trainer|training\s+specialist|coaching|librarian|counselor|special\s+education|ielts|spoken\s+english|b\.?ed\b|admission\s+counselor)\b/i,
  },
  {
    field: "Hospitality",
    pattern:
      /\b(?:hotel|hospitality|chef|cook|culinary|kitchen|bakery|baker|barista|waiter|waitress|steward|server\b|bartender|housekeeping|front\s+desk|front\s+office|concierge|receptionist|resort|catering|f&b|food\s+and\s+beverage|restaurant|banquet|travel\s+consultant|tour\s+operator|airline|cabin\s+crew|guest\s+relations|event\s+coordinator|event\s+manager)\b/i,
  },
  {
    field: "Retail",
    pattern:
      /\b(?:retail|store\s+manager|assistant\s+store|cashier|sales\s+associate|merchandising|merchandiser|visual\s+merchandiser|showroom|boutique|supermarket|inventory\s+clerk|pos\b|checkout|floor\s+manager|fashion\s+advisor|store\s+keeper|retail\s+sales|pharmacy\s+assistant|counter\s+sales)\b/i,
  },
  {
    field: "Manufacturing",
    pattern:
      /\b(?:manufacturing|production\s+(?:engineer|manager|supervisor|operator|executive|planner)|factory|plant\s+(?:head|operator|manager|engineer)|assembly\s+line|cnc|lathe|molding|injection\s+molding|textile|garment|apparel\s+production|quality\s+control|\bqc\b|shop\s+floor|foundry|packaging\s+operator|fmcg\s+plant|machine\s+operator|lean\s+manufacturing|six\s+sigma|kaizen|tooling|sheet\s+metal)\b/i,
  },
  {
    field: "Skilled Trades",
    pattern:
      /\b(?:electrician|plumber|plumbing|carpenter|carpentry|welder|welding|mechanic|automotive\s+technician|fitter|machinist|hvac\s+technician|ac\s+technician|refrigeration|mason|masonry|painter|tiler|lineman|wireman|rigger|crane\s+operator|forklift|driver|chauffeur|delivery\s+partner|technician|field\s+service|maintenance\s+technician|handyman|blacksmith|boiler\s+operator|iti\b|wireman|construction\s+worker|site\s+supervisor|scaffold)\b/i,
  },
  {
    field: "Non-profit & Social Impact",
    pattern:
      /\b(?:non[\s-]?profit|nonprofit|\bngo\b|charity|charitable|voluntary|volunteer|social\s+(?:worker|work|impact|sector|development)|community\s+(?:organizer|mobilizer|outreach|development|manager)|fundraising|fundraiser|grant\s+writer|grants?\s+manager|philanthropy|foundation|\bcsr\b|corporate\s+social|humanitarian|advocacy|livelihood|microfinance|rural\s+development|sustainability|climate\s+action|program\s+officer|field\s+coordinator|monitoring\s+and\s+evaluation|m&e)\b/i,
  },
  {
    field: "Government & Public Sector",
    pattern:
      /\b(?:government|public\s+sector|\bpsu\b|municipal|civil\s+service|ministry|panchayat|district\s+collector|civic|public\s+policy|policy\s+analyst|urban\s+planner|governance|e[\s-]?governance|state\s+mission|national\s+health\s+mission|\bnhm\b|smart\s+city|public\s+administration|defence|defense|\bisro\b|\bdrdo\b|\bbhel\b|\bntpc\b|\bongc\b|\biocl\b|railways|metro\s+rail|regulator|regulatory\s+body|judiciary|court\s+clerk|fellowship\s+government)\b/i,
  },
  {
    field: "Research",
    pattern:
      /\b(?:researcher|research\s+(?:scientist|associate|fellow|assistant|analyst|intern|engineer|scholar)|postdoc|phd|scientist|laboratory|biotech|biotechnology|microbiology|chemistry|chemist|biochemist|physics|physicist|genetics|genomics|economist|think\s+tank|r&d|clinical\s+research|epidemiolog|statistician|ux\s+researcher|market\s+research|quantitative\s+research|bioinformatics|environmental\s+scientist|agronomist)\b/i,
  },
  {
    field: "Design & Creative",
    pattern:
      /\b(?:designer|ui\/ux|ui\s+designer|ux\s+designer|product\s+design|graphic\s+design|visual\s+design|motion\s+design|animator|animation|3d\s+artist|illustrator|illustration|video\s+editor|video\s+editing|photographer|photography|videographer|art\s+director|creative\s+director|brand\s+design|figma|photoshop|after\s+effects|premiere\s+pro|interior\s+design|fashion\s+design|architect\b|architecture|industrial\s+design|sound\s+design|audio\s+editor|multimedia)\b/i,
  },
  {
    field: "Marketing & Content",
    pattern:
      /\b(?:marketing|digital\s+marketing|performance\s+marketing|growth\s+marketing|social\s+media|seo\b|sem\b|content\s+(?:writer|writing|strategist|creator|manager|editor|marketing)|copywriter|copywriting|technical\s+writer|journalist|editor\b|editorial|public\s+relations|\bpr\b|communications|brand\s+manager|campaign\s+manager|email\s+marketing|influencer|media\s+buyer|advertising|podcast|proofreader|translator)\b/i,
  },
  {
    field: "Finance",
    pattern:
      /\b(?:finance|financial|accountant|accounting|chartered\s+accountant|\bca\b|\bcfa\b|\bcpa\b|auditor|audit|taxation|tax\s+(?:analyst|consultant|associate)|gst\b|tally|bookkeeper|bookkeeping|payroll|accounts\s+(?:payable|receivable|executive)|investment\s+banking|equity\s+research|wealth\s+management|credit\s+analyst|underwriter|actuary|treasury|risk\s+analyst|banking|loan\s+officer|insurance|billing\s+executive|fp&a|cost\s+accountant|company\s+secretary|\bcs\b|compliance\s+officer|broker|mutual\s+fund)\b/i,
  },
  {
    field: "Sales",
    pattern:
      /\b(?:sales|business\s+development|\bbde\b|\bbda\b|\bbdr\b|\bsdr\b|account\s+executive|account\s+manager|inside\s+sales|field\s+sales|telesales|telecaller|relationship\s+manager|territory\s+manager|area\s+sales|regional\s+sales|key\s+account|presales|pre[\s-]?sales|partnerships|channel\s+sales|revenue\s+operations|deal\s+desk|real\s+estate\s+agent|client\s+acquisition|lead\s+generation)\b/i,
  },
  {
    field: "Engineering",
    pattern: PHYSICAL_ENGINEERING_HINT,
  },
  {
    field: "Technology",
    pattern: SOFTWARE_TECH_HINT,
  },
  {
    field: "Operations",
    pattern:
      /\b(?:operations|ops\b|supply\s+chain|logistics|procurement|purchasing|buyer|warehouse|dispatch|fleet\s+manager|project\s+(?:manager|coordinator)|program\s+(?:manager|coordinator)|scrum\s+master|product\s+manager|office\s+(?:manager|administrator|assistant)|admin(?:istration|istrative)?|executive\s+assistant|data\s+entry|back\s+office|human\s+resources|\bhr\b|recruiter|talent\s+acquisition|people\s+ops|customer\s+(?:support|service|success|care)|call\s+center|\bbpo\b|helpdesk|facilities\s+manager|catalog\s+executive|vendor\s+management|legal|lawyer|advocate|paralegal|business\s+analyst|consultant)\b/i,
  },
];

const ADZUNA_TAG_MAP: Record<string, JobField | null> = {
  "it-jobs": "Technology",
  "engineering-jobs": "Engineering",
  "creative-design-jobs": "Design & Creative",
  "pr-advertising-marketing-jobs": "Marketing & Content",
  "sales-jobs": "Sales",
  "logistics-warehouse-jobs": "Operations",
  "hr-jobs": "Operations",
  "admin-jobs": "Operations",
  "customer-services-jobs": "Operations",
  "healthcare-nursing-jobs": "Healthcare",
  "teaching-jobs": "Education",
  "accounting-finance-jobs": "Finance",
  "hospitality-catering-jobs": "Hospitality",
  "travel-jobs": "Hospitality",
  "retail-jobs": "Retail",
  "manufacturing-jobs": "Manufacturing",
  "charity-voluntary-jobs": "Non-profit & Social Impact",
  "social-work-jobs": "Non-profit & Social Impact",
  "public-sector-jobs": "Government & Public Sector",
  "scientific-qa-jobs": "Research",
  "trade-construction-jobs": "Skilled Trades",
  "maintenance-jobs": "Skilled Trades",
  "energy-oil-gas-jobs": "Engineering",
  "graduate-jobs": null,
  "other-general-jobs": null,
  "part-time-jobs": null,
  "unknown": null,
  "consultancy-jobs": null,
  "legal-jobs": null,
  "property-jobs": null,
  "domestic-help-cleaning-jobs": null,
};

/**
 * Maps a structured source category (Adzuna `category.tag`/`label` or ATS department/team)
 * into one of the 16 canonical `JobField` values. Returns `null` when the source category is
 * missing or generic so Gemini can classify the role from its title and description.
 */
export function mapSourceCategoryToField(
  categoryTag = "",
  categoryLabel = "",
  title = "",
  text = ""
): JobField | null {
  const tag = (categoryTag || "").trim().toLowerCase();
  const label = (categoryLabel || "").trim().toLowerCase();
  const titleAndSnippet = `${title} ${(text || "").slice(0, 300)}`;

  if (tag && tag in ADZUNA_TAG_MAP) {
    const mapped = ADZUNA_TAG_MAP[tag];
    if (mapped === "Engineering" && SOFTWARE_TECH_HINT.test(title) && !PHYSICAL_ENGINEERING_HINT.test(title)) {
      return "Technology";
    }
    if (mapped === "Research" && /\b(?:qa\s+engineer|sdet|test\s+automation|software\s+test)\b/i.test(title)) {
      return "Technology";
    }
    if (mapped === "Operations" && /\b(?:nurse|doctor|medical|clinical|hospital)\b/i.test(title)) {
      return "Healthcare";
    }
    return mapped;
  }

  if (!label || /^(?:other|general|all|unknown|misc|graduate|part[\s-]?time|internships?)$/i.test(label)) {
    return null;
  }

  // ATS department / team names.
  if (/\b(?:non[\s-]?profit|nonprofit|ngo|social\s+impact|charity|csr|philanthropy|foundation)\b/i.test(label)) {
    return "Non-profit & Social Impact";
  }
  if (/\b(?:government|public\s+sector|civic|public\s+policy|psu)\b/i.test(label)) {
    return "Government & Public Sector";
  }
  if (/\b(?:health|medical|clinical|nursing|pharmacy|pharma|patient)\b/i.test(label)) {
    return "Healthcare";
  }
  if (/\b(?:education|teaching|academic|curriculum|learning|training|faculty|school)\b/i.test(label)) {
    return "Education";
  }
  if (/\b(?:hospitality|hotel|culinary|food|catering|travel|guest|restaurant)\b/i.test(label)) {
    return "Hospitality";
  }
  if (/\b(?:retail|store|merchandising|showroom)\b/i.test(label)) {
    return "Retail";
  }
  if (/\b(?:manufacturing|production|factory|plant|assembly|shop\s+floor)\b/i.test(label)) {
    return "Manufacturing";
  }
  if (/\b(?:trades|maintenance|construction|field\s+service|workshop|fleet)\b/i.test(label)) {
    return "Skilled Trades";
  }
  if (/\b(?:research|science|scientific|r&d|labs?|biotech|labs)\b/i.test(label)) {
    return "Research";
  }
  if (/\b(?:design|creative|brand\s+studio|ux|ui|art|video|animation|architecture)\b/i.test(label)) {
    return "Design & Creative";
  }
  if (/\b(?:marketing|growth|content|editorial|communications|comms|pr\b|advertising|social\s+media)\b/i.test(label)) {
    return "Marketing & Content";
  }
  if (/\b(?:sales|revenue|business\s+development|partnerships|gtm|go[\s-]to[\s-]market|commercial|account\s+management)\b/i.test(label)) {
    return "Sales";
  }
  if (/\b(?:finance|accounting|tax|audit|treasury|risk|credit|underwriting|payroll|fp&a|banking)\b/i.test(label)) {
    return "Finance";
  }
  if (/\b(?:hardware|mechanical|electrical|civil|robotics|embedded|silicon|semiconductor|industrial|energy)\b/i.test(label)) {
    return "Engineering";
  }
  if (/\b(?:engineering|software|technology|tech|platform|infra|infrastructure|data|ai\b|ml\b|security|infosec|it\b|devops|cloud|product)\b/i.test(label)) {
    if (PHYSICAL_ENGINEERING_HINT.test(titleAndSnippet) && !SOFTWARE_TECH_HINT.test(title)) {
      return "Engineering";
    }
    return "Technology";
  }
  if (/\b(?:operations|ops\b|supply\s+chain|logistics|procurement|warehouse|people|hr\b|human\s+resources|talent|recruiting|support|customer\s+success|workplace|facilities|admin|legal|trust\s*&\s*safety|project\s+management)\b/i.test(label)) {
    return "Operations";
  }

  return null;
}

/**
 * Keyword-based classifier across all 16 fields used when a source gives no category
 * and Gemini's response omits or fails to return a valid field.
 */
export function inferJobFieldFallback(title: string, text = ""): JobField {
  const cleanTitle = (title || "").trim();
  const cleanBody = (text || "").slice(0, 1_000);

  let bestField: JobField = "Operations";
  let bestScore = 0;

  for (const entry of FIELD_PATTERNS) {
    let score = 0;
    const titleMatches = cleanTitle.match(new RegExp(entry.pattern.source, "gi"));
    if (titleMatches) score += titleMatches.length * 4;
    const bodyMatches = cleanBody.match(new RegExp(entry.pattern.source, "gi"));
    if (bodyMatches) score += Math.min(bodyMatches.length, 4);
    if (score > bestScore) {
      bestScore = score;
      bestField = entry.field;
    }
  }

  return bestField;
}

/**
 * Infers 0–3 primary fields from a user's parsed profile so search queries reflect
 * their actual domain instead of defaulting to corporate or tech-only roles.
 */
export function inferProfileFields(input: {
  topSkills: string[];
  headline: string;
  roleTitles: string[];
  projectCategories: string[];
  overview?: string;
}): JobField[] {
  const headlineAndRoles = [input.headline, ...input.roleTitles].join(" ");
  const skillsAndProjects = [
    ...input.topSkills,
    ...input.projectCategories,
    (input.overview || "").slice(0, 400),
  ].join(" ");

  const scored: Array<{ field: JobField; score: number }> = [];
  for (const entry of FIELD_PATTERNS) {
    const rx = new RegExp(entry.pattern.source, "gi");
    const primaryHits = headlineAndRoles.match(rx)?.length ?? 0;
    const secondaryHits = skillsAndProjects.match(rx)?.length ?? 0;
    const score = primaryHits * 3 + Math.min(secondaryHits, 6);
    if (score > 0) {
      scored.push({ field: entry.field, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((item) => item.field);
}

export function classifyWorkMode(
  rawLocation: string,
  workplaceType = "",
  extraText = "",
  isRemoteHint = false
): WorkMode {
  const wp = (workplaceType || "").trim().toLowerCase();
  if (wp.includes("hybrid")) return "Hybrid";
  if (wp.includes("remote")) return "Remote";
  if (wp === "onsite" || wp === "on-site" || wp === "on_site" || wp.includes("in-office") || wp.includes("in person")) {
    return "On-site";
  }

  const header = `${rawLocation || ""} ${extraText.slice(0, 600)}`;
  if (HYBRID_PATTERN.test(header)) return "Hybrid";
  if (isRemoteHint || REMOTE_PATTERN.test(rawLocation || "")) return "Remote";
  if (ONSITE_PATTERN.test(rawLocation || "")) return "On-site";

  const body = extraText.slice(0, 1_800);
  if (HYBRID_PATTERN.test(body)) return "Hybrid";
  if (REMOTE_PATTERN.test(body) && !ONSITE_PATTERN.test(body)) return "Remote";
  if (ONSITE_PATTERN.test(body)) return "On-site";

  return "Not listed";
}

export interface ParsedExperienceAsked {
  label: string;
  minYears: number | null;
  maxYears: number | null;
}

const FRESHER_EXPLICIT_PATTERN =
  /\b(?:fresher|fresh\s+graduate|new\s+grad(?:uate)?|campus\s+hire|0\s*(?:years?|yrs?)\s*(?:experience)?|no\s+prior\s+experience)\b/i;

/**
 * Extracts a realistic required experience range from a job title + description.
 * Returns "Not listed" if missing or unrealistic (e.g. > 20 yrs, inverted range,
 * overly wide span > 12 yrs, or an internship asking for 3+ years).
 */
export function extractExperienceAsked(title: string, text: string): ParsedExperienceAsked {
  const cleanTitle = (title || "").trim();
  const cleanText = (text || "").trim();
  const isIntern = isInternshipOnlyTitle(cleanTitle);

  const ranges = extractRequiredYearRanges(`${cleanTitle}\n${cleanText.slice(0, 2_500)}`);
  const valid = ranges.filter((r) => {
    if (!Number.isFinite(r.min) || r.min < 0 || r.min > 20) return false;
    if (r.max !== null) {
      if (!Number.isFinite(r.max) || r.max < r.min || r.max > 25) return false;
      if (r.max - r.min > 12) return false;
    }
    if (isIntern && r.min >= 3) return false;
    return true;
  });

  if (valid.length > 0) {
    // Prefer the most specific bounded range with the lowest sensible floor.
    valid.sort((a, b) => {
      const aBounded = a.max !== null ? 0 : 1;
      const bBounded = b.max !== null ? 0 : 1;
      if (aBounded !== bBounded) return aBounded - bBounded;
      return a.min - b.min;
    });
    const best = valid[0];
    if (best.max !== null) {
      if (best.min === 0 && best.max === 0) {
        return { label: "Fresher", minYears: 0, maxYears: 0 };
      }
      if (best.min === best.max) {
        return {
          label: `${best.min} ${best.min === 1 ? "year" : "years"}`,
          minYears: best.min,
          maxYears: best.max,
        };
      }
      return {
        label: `${best.min}–${best.max} years`,
        minYears: best.min,
        maxYears: best.max,
      };
    }
    if (best.min === 0) {
      return { label: "Fresher", minYears: 0, maxYears: 0 };
    }
    return { label: `${best.min}+ years`, minYears: best.min, maxYears: null };
  }

  if (isIntern) {
    return { label: "0–1 years", minYears: 0, maxYears: 1 };
  }
  if (FRESHER_EXPLICIT_PATTERN.test(cleanTitle)) {
    return { label: "Fresher", minYears: 0, maxYears: 0 };
  }

  return { label: "Not listed", minYears: null, maxYears: null };
}

export function getExperienceAskedBucket(
  minYears: number | null,
  maxYears: number | null,
  label: string
): ExperienceAskedBucket {
  if (label === "Fresher" || (minYears === 0 && maxYears === 0)) {
    return "Fresher / 0 yrs";
  }
  if (minYears === null) {
    return "Not listed";
  }
  if (minYears <= 1 && (maxYears === null || maxYears <= 2)) {
    return "0–2 yrs";
  }
  if (minYears < 5 && (maxYears === null ? minYears <= 4 : maxYears <= 5 || minYears <= 3)) {
    return "2–5 yrs";
  }
  return "5+ yrs";
}

export function classifyRoleLevel(title: string, minYears: number | null): RoleLevel {
  const t = (title || "").trim();
  if (isInternshipOnlyTitle(t)) return "Intern";
  if (/\b(?:staff|principal|distinguished|fellow|architect|engineering\s+manager|head\s+of|director|vp|vice\s+president|cto|tech\s+lead|team\s+lead|lead\b|sde[\s-]*(?:4|iv)\b|l[678]\b|ic[56]\b)/i.test(t)) {
    return "Lead / Staff";
  }
  if (/\b(?:senior|sr\.?|sde[\s-]*(?:3|iii)\b|swe[\s-]*(?:3|iii)\b|engineer[\s-]*(?:3|iii)\b|mts[\s-]*(?:3|iii)\b|l5\b|ic4\b)\b/i.test(t)) {
    return "Senior";
  }
  if (/\b(?:mid[\s-]?level|sde[\s-]*(?:2|ii)\b|swe[\s-]*(?:2|ii)\b|engineer[\s-]*(?:2|ii)\b|mts[\s-]*(?:2|ii)\b|developer[\s-]*(?:2|ii)\b|l4\b|ic3\b)\b/i.test(t)) {
    return "Mid-level";
  }
  if (/\b(?:fresher|new\s+grad|campus|university\s+grad|graduate|trainee|entry[\s-]?level|junior|jr\.?|associate|sde[\s-]*(?:1|i)\b|swe[\s-]*(?:1|i)\b|engineer[\s-]*(?:1|i)\b|l[123]\b)\b/i.test(t)) {
    return "Entry / Junior";
  }

  if (minYears !== null) {
    if (minYears <= 1) return "Entry / Junior";
    if (minYears <= 4) return "Mid-level";
    if (minYears <= 7) return "Senior";
    return "Lead / Staff";
  }

  return "Not specified";
}

export const BANNED_EMAIL_FILLER_PHRASES: readonly string[] = [
  "i hope this email finds you well",
  "hope this finds you well",
  "hope this email finds you well",
  "hope you're doing well",
  "hope you are doing well",
  "passionate",
  "results-driven",
  "results driven",
  "fast-paced",
  "fast paced",
  "rockstar",
  "ninja",
  "synergy",
  "i am writing to express",
  "hit the ground running",
  "self-starter",
  "go-getter",
  "team player",
  "dynamic environment",
  "think outside the box",
  "keen interest",
];

export interface EmailChecklistItem {
  id: "project" | "detail" | "ask" | "short";
  label: string;
  passed: boolean;
  note?: string;
}

export interface EmailChecklistResult {
  wordCount: number;
  fillerFound: string[];
  items: EmailChecklistItem[];
}

function hasMeaningfulTokenOverlap(haystackLower: string, phrase: string): boolean {
  const clean = phrase.trim().toLowerCase();
  if (!clean) return false;
  if (clean.length >= 4 && haystackLower.includes(clean)) return true;
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "your", "team", "role",
    "work", "using", "built", "build", "project", "application", "system", "tools",
    "platform", "service", "engineer", "engineering", "developer", "about", "into",
  ]);
  const tokens = clean.split(/[^a-z0-9+#.]+/).filter((t) => t.length >= 4 && !stop.has(t));
  if (tokens.length === 0) return false;
  return tokens.some((token) => haystackLower.includes(token));
}

export function evaluateEmailDraftChecklist(params: {
  subject: string;
  body: string;
  companyName: string;
  referencedProject?: string;
  referencedDetail?: string;
  repoNames: string[];
  projectSummaries: string[];
}): EmailChecklistResult {
  const trimmedBody = params.body.trim();
  const wordCount = trimmedBody ? trimmedBody.split(/\s+/).length : 0;
  const bodyLower = trimmedBody.toLowerCase();
  const combinedLower = `${params.subject} ${trimmedBody}`.toLowerCase();

  const fillerFound = BANNED_EMAIL_FILLER_PHRASES.filter((phrase) => bodyLower.includes(phrase));

  const projectMatched =
    Boolean(params.referencedProject && hasMeaningfulTokenOverlap(bodyLower, params.referencedProject)) ||
    params.repoNames.some((name) => name.trim().length >= 3 && bodyLower.includes(name.trim().toLowerCase())) ||
    params.projectSummaries.some((summary) => hasMeaningfulTokenOverlap(bodyLower, summary));

  const companyLower = params.companyName.trim().toLowerCase();
  const detailMatched =
    Boolean(params.referencedDetail && hasMeaningfulTokenOverlap(bodyLower, params.referencedDetail)) ||
    (companyLower.length >= 3 && combinedLower.includes(companyLower) && trimmedBody.length >= 140);

  const hasChatAsk = /\b(?:15[\s-]?min(?:ute)?s?|quick\s+(?:chat|call)|brief\s+(?:chat|call)|short\s+(?:chat|call))\b/i.test(
    trimmedBody
  );
  const questionMarks = (trimmedBody.match(/\?/g) ?? []).length;
  const oneClearAsk = hasChatAsk && questionMarks >= 1 && questionMarks <= 2;

  const isShort = wordCount > 0 && wordCount < 120;
  const isClean = fillerFound.length === 0;

  return {
    wordCount,
    fillerFound,
    items: [
      {
        id: "project",
        label: "Real project",
        passed: projectMatched,
        note: projectMatched ? undefined : "Mention a specific repo or project you built",
      },
      {
        id: "detail",
        label: "Specific company detail",
        passed: detailMatched,
        note: detailMatched ? undefined : `Tie in something concrete about ${params.companyName}`,
      },
      {
        id: "ask",
        label: "One clear ask",
        passed: oneClearAsk,
        note: oneClearAsk ? undefined : "End with one easy ask for a 15-minute chat",
      },
      {
        id: "short",
        label: "Short",
        passed: isShort && isClean,
        note: !isShort
          ? "Keep under 120 words"
          : !isClean
            ? `Remove filler: "${fillerFound[0]}"`
            : undefined,
      },
    ],
  };
}
