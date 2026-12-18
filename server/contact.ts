import dns from "node:dns/promises";
import net from "node:net";
import type { ContactPerson, ContactSourceType } from "../src/types.ts";
import { isValidEmail } from "../src/utils/validation.ts";

const WEBSITE_FETCH_TIMEOUT_MS = 3_000;
const MAX_RESPONSE_BYTES = 240_000;
const MAX_REDIRECTS = 2;

const SKIP_WEBSITE_HOSTS = new Set([
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "linkedin.com",
  "wellfound.com",
  "angel.co",
  "instahyre.com",
  "ycombinator.com",
  "workatastartup.com",
  "news.ycombinator.com",
  "github.com",
  "gitlab.com",
  "twitter.com",
  "x.com",
  "youtube.com",
  "youtu.be",
  "google.com",
  "docs.google.com",
  "forms.gle",
  "notion.so",
  "notion.site",
  "typeform.com",
  "airtable.com",
  "medium.com",
  "substack.com",
  "figma.com",
  "loom.com",
  "naukri.com",
  "indeed.com",
  "indeed.co.in",
  "glassdoor.com",
  "glassdoor.co.in",
  "adzuna.in",
  "adzuna.com",
  "jsearch.p.rapidapi.com",
  "timesjobs.com",
  "monsterindia.com",
  "apna.co",
  "rippling.com",
  "workable.com",
  "breezy.hr",
  "smartrecruiters.com",
  "myworkdayjobs.com",
  "internshala.com",
  "unstop.com",
  "foundit.in",
  "shine.com",
  "ambitionbox.com",
  "cutshort.io",
  "hirist.tech",
]);

const IGNORED_EMAIL_LOCAL_PATTERN =
  /^(?:noreply|no-reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounce|unsubscribe|privacy|dpo|gdpr|legal|compliance|security|infosec|abuse|dmca|press|media|pr|grievance|nodal|complaints?|customercare|customer-care|customer\.care|support|help|helpdesk|care|service|billing|invoices?|accounts?|finance|sales|marketing|partnerships?|info-?security|webmaster|admin|root|test|user|name|yourname|email|example)(?:$|[._+-])/i;

const IGNORED_EMAIL_DOMAIN_PATTERN =
  /(?:example\.com|example\.org|test\.com|sentry\.io|wixpress\.com|wix\.com|schema\.org|w3\.org|cloudflare\.com|amazonaws\.com|googleusercontent\.com|gstatic\.com|googleapis\.com|gravatar\.com|facebook\.com|twitter\.com|linkedin\.com|github\.com|yourdomain|domain\.com|company\.com|email\.com|apple\.com|google\.com|microsoft\.com|\.(?:png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|map))$/i;

const PREFERRED_EMAIL_LOCAL_PATTERN =
  /^(?:careers?|jobs?|hiring|talent|recruit(?:ing|ers?|ment)?|people|hr|join|work|founders?|cofounders?|team|engineering|eng|hello|hi|contact)$/i;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const version = net.isIP(normalized);
  if (version === 4) {
    return isPrivateIpv4(normalized);
  }
  if (version === 6) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (/^fe[89ab]/.test(normalized)) return true; // link-local
    if (normalized.startsWith("ff")) return true; // multicast
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

function isHostSkipped(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  for (const blocked of SKIP_WEBSITE_HOSTS) {
    if (host === blocked || host.endsWith(`.${blocked}`)) {
      return true;
    }
  }
  return false;
}

export function isAggregatorOrSkippedHost(hostname: string): boolean {
  return isHostSkipped(hostname);
}

export function getRegistrableDomain(hostname: string): string {
  const parts = hostname.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (["co.in", "org.in", "net.in", "co.uk", "com.au", "co.jp"].includes(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export function isValidCompanyHiringEmail(
  rawEmail: string,
  expectedDomains?: string[]
): boolean {
  const email = rawEmail.trim().toLowerCase().replace(/\.+$/, "");
  if (!isValidEmail(email)) return false;
  const [local, domain] = email.split("@");
  if (!local || !domain) return false;
  if (IGNORED_EMAIL_LOCAL_PATTERN.test(local)) return false;
  if (IGNORED_EMAIL_DOMAIN_PATTERN.test(domain)) return false;
  if (isHostSkipped(domain)) return false;
  if (expectedDomains && expectedDomains.length > 0) {
    const emailDomain = getRegistrableDomain(domain);
    return expectedDomains.some((d) => getRegistrableDomain(d) === emailDomain);
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || isHostSkipped(host)) {
    return null;
  }

  if (net.isIP(host) !== 0) {
    return null; // Never fetch bare IP literals for company websites.
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) {
      return null;
    }
    for (const record of records) {
      if (isPrivateIp(record.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

async function readBoundedText(response: Response): Promise<string> {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("text/html") && !contentType.includes("text/plain") && !contentType.includes("application/xhtml")) {
    return "";
  }

  const reader = response.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < MAX_RESPONSE_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = MAX_RESPONSE_BYTES - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (value.byteLength > remaining) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function fetchPublicPageHtml(startUrl: string): Promise<{ html: string; finalUrl: string }> {
  let currentUrl = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    if (!safeUrl) return { html: "", finalUrl: "" };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEBSITE_FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9",
          "User-Agent": "StartupMatch-ContactLookup/1.0",
        },
        signal: controller.signal,
      });
    } catch {
      return { html: "", finalUrl: "" };
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { html: "", finalUrl: "" };
      try {
        currentUrl = new URL(location, safeUrl).toString();
      } catch {
        return { html: "", finalUrl: "" };
      }
      continue;
    }

    if (!response.ok) {
      return { html: "", finalUrl: "" };
    }

    return { html: await readBoundedText(response), finalUrl: safeUrl.toString() };
  }

  return { html: "", finalUrl: "" };
}

function extractVerifiedHiringEmail(html: string, baseHostname: string): string | null {
  if (!html) return null;

  // Strip scripts/styles so bundled library emails or asset hashes aren't misread.
  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/mailto:/gi, " ");

  const targetDomain = getRegistrableDomain(baseHostname);
  const candidates = new Set<string>();
  const regex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

  for (const match of cleaned.matchAll(regex)) {
    const email = match[0].toLowerCase().replace(/\.+$/, "");
    if (!isValidEmail(email)) continue;
    const [local, domain] = email.split("@");
    if (!local || !domain) continue;
    if (IGNORED_EMAIL_LOCAL_PATTERN.test(local)) continue;
    if (IGNORED_EMAIL_DOMAIN_PATTERN.test(domain)) continue;
    if (getRegistrableDomain(domain) !== targetDomain) continue;
    candidates.add(email);
  }

  if (candidates.size === 0) return null;

  const list = Array.from(candidates);
  const preferred = list.find((email) => PREFERRED_EMAIL_LOCAL_PATTERN.test(email.split("@")[0] ?? ""));
  return preferred ?? list[0];
}

export function deriveCompanyWebsiteFromUrls(urls: string[]): string | null {
  for (const raw of urls) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      if (isHostSkipped(parsed.hostname)) continue;
      if (net.isIP(parsed.hostname) !== 0) continue;
      return `${parsed.protocol}//${parsed.hostname}`;
    } catch {
      // Ignore invalid URL.
    }
  }
  return null;
}

const NON_PERSON_WORDS = new Set([
  "about", "contact", "careers", "career", "privacy", "terms", "policy", "cookie",
  "learn", "more", "read", "view", "meet", "team", "our", "the", "join", "apply",
  "company", "product", "products", "solutions", "platform", "engineering", "software",
  "design", "india", "bengaluru", "bangalore", "mumbai", "delhi", "hyderabad", "pune",
  "chennai", "home", "blog", "news", "support", "help", "open", "roles", "jobs", "sign",
  "login", "copyright", "reserved", "rights", "inc", "ltd", "pvt", "private", "limited",
  "llc", "corp", "global", "group", "technologies", "technology", "tech", "systems",
  "services", "labs", "ventures", "partners", "capital", "fund", "office", "studio",
  "security", "leadership", "management", "executive", "board", "directors", "advisors",
  "founders", "founder", "cofounder", "hiring", "talent", "people", "recruiting",
  "recruitment", "customer", "customers", "enterprise", "business", "pricing",
  "resources", "documentation", "docs", "developers", "developer", "press", "media",
  "events", "culture", "values", "mission", "vision", "story", "history", "why", "how",
  "what", "who", "when", "where", "get", "started", "book", "demo", "request", "free",
  "trial", "download", "subscribe", "follow", "share", "search", "menu", "close",
  "next", "previous", "back", "top", "all", "see", "explore", "discover", "build",
  "scale", "grow", "trust", "ready", "talk", "sales", "senior", "junior", "staff",
  "principal", "lead", "head", "manager", "director", "chief", "officer", "president",
  "vice", "data", "cloud", "artificial", "intelligence", "machine", "learning", "latest",
  "featured", "popular", "recent", "new", "best", "full", "stack", "remote", "hybrid",
  "onsite", "operations", "marketing", "finance", "legal", "human", "acquisition",
  "department", "overview", "your", "their", "this", "that", "with", "from", "for",
  "and", "work", "life", "world", "future", "modern", "simple", "smart", "digital",
  "analytics", "payments", "health", "education", "commerce", "retail", "bank",
  "banking", "wealth", "credit", "money", "pay", "ai", "ml", "api", "saas", "b2b",
  "email", "phone", "address", "skip", "main", "content", "footer", "header",
  "navigation", "investor", "investors", "relations", "community", "faq", "helpdesk",
  "case", "studies", "testimonials", "award", "awards", "partner", "program",
  "become", "hello", "welcome", "thank", "you", "here", "today", "now", "let",
  "lets", "say", "hi", "dear", "ceo", "cto", "coo", "cfo", "cpo", "vp", "svp", "evp",
  "founder's", "note", "letter", "message", "quote", "watch", "video", "play", "click",
  "submit", "send", "save", "cancel", "edit", "delete", "update", "create", "start",
  "recruiter", "recruiters", "campus", "university", "specialist", "coordinator",
  "associate", "analyst", "engineer", "engineers", "designer", "designers",
  "intern", "interns", "trainee", "graduate", "fresher", "technical", "staffing",
]);

const ROLE_PRIORITY: Array<{ pattern: RegExp; canonical?: string; priority: number }> = [
  { pattern: /\b(?:head\s+of\s+(?:talent|recruiting|recruitment|people|hiring)|vp\s+(?:of\s+)?(?:people|talent)|director\s+of\s+(?:talent|recruiting|people)|talent\s+acquisition\s+lead|recruiting\s+lead|hiring\s+lead|hiring\s+manager|people\s+(?:operations\s+)?lead)\b/i, priority: 10 },
  { pattern: /\b(?:(?:senior\s+|lead\s+|technical\s+|campus\s+|university\s+)?recruiter|talent\s+acquisition(?:\s+(?:partner|specialist|manager|associate))?)\b/i, priority: 9 },
  { pattern: /\b(?:vp\s+(?:of\s+)?engineering|head\s+of\s+engineering|director\s+of\s+engineering|engineering\s+manager)\b/i, priority: 9 },
  { pattern: /\b(?:co[\s-]?founder\s*(?:&|and|,|\/)\s*(?:cto|ceo|coo|cpo|chief\s+\w+\s+officer))\b/i, priority: 8 },
  { pattern: /\b(?:founder\s*(?:&|and|,|\/)\s*(?:cto|ceo|coo|cpo))\b/i, priority: 8 },
  { pattern: /\bco[\s-]?founder\b/i, priority: 7 },
  { pattern: /\bfounder\b/i, priority: 6 },
  { pattern: /\b(?:cto|chief\s+technology\s+officer)\b/i, priority: 6 },
  { pattern: /\b(?:ceo|chief\s+executive\s+officer)\b/i, priority: 5 },
];

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : " ";
    });
}

function isLikelyPersonName(raw: string): boolean {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (cleaned.length < 5 || cleaned.length > 42) return false;
  if (/[0-9@#$%^*()_=+[\]{}|\\/<>~`!?:;,"]/.test(cleaned)) return false;

  const words = cleaned.split(" ");
  if (words.length < 2 || words.length > 3) return false;

  let fullWords = 0;
  for (const word of words) {
    // Allow single initial like "K." or normal capitalized word like "Aarav", "O'Connor", "Al-Mansoor".
    if (/^[A-Z]\.$/.test(word)) continue;
    if (!/^[A-Z][a-z'’-]{1,18}$/.test(word)) return false;
    const lower = word.toLowerCase();
    if (NON_PERSON_WORDS.has(lower)) return false;
    fullWords++;
  }
  return fullWords >= 2;
}

function scoreLeadershipRole(rawRole: string): { role: string; priority: number } | null {
  const cleaned = decodeBasicEntities(rawRole).replace(/\s+/g, " ").trim().slice(0, 64);
  if (!cleaned || cleaned.length > 56) return null;
  // Reject full sentences or taglines pretending to be a role.
  if (/[.!?]/.test(cleaned) || cleaned.split(" ").length > 7) return null;

  for (const entry of ROLE_PRIORITY) {
    if (entry.pattern.test(cleaned)) {
      return { role: cleaned, priority: entry.priority };
    }
  }
  return null;
}

interface ScoredPerson extends ContactPerson {
  priority: number;
}

function extractPersonsFromJsonLd(html: string, pageUrl: string): ScoredPerson[] {
  const found: ScoredPerson[] = [];
  const scriptRegex = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

  const visit = (node: unknown, inheritedRole?: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node.slice(0, 30)) visit(item, inheritedRole);
      return;
    }
    const obj = node as Record<string, unknown>;
    const rawName = typeof obj.name === "string" ? obj.name.trim() : "";
    const rawJobTitle = typeof obj.jobTitle === "string" ? obj.jobTitle.trim() : inheritedRole ?? "";
    const nodeType = typeof obj["@type"] === "string" ? obj["@type"].toLowerCase() : "";

    if (rawName && (nodeType === "person" || inheritedRole) && isLikelyPersonName(rawName)) {
      const scored = scoreLeadershipRole(rawJobTitle || (inheritedRole ?? ""));
      if (scored) {
        found.push({
          name: rawName.replace(/\s+/g, " "),
          role: scored.role,
          sourceUrl: pageUrl,
          priority: scored.priority + 3, // Structured schema.org markup is highest confidence.
        });
      }
    }

    if (obj.founder) visit(obj.founder, "Founder");
    if (obj.founders) visit(obj.founders, "Founder");
    if (obj.employee) visit(obj.employee);
    if (obj.member) visit(obj.member);
    if (obj.author && nodeType === "aboutpage") visit(obj.author);
    if (obj["@graph"]) visit(obj["@graph"]);
  };

  for (const match of html.matchAll(scriptRegex)) {
    const rawJson = match[1]?.trim();
    if (!rawJson || rawJson.length > 60_000) continue;
    try {
      visit(JSON.parse(rawJson));
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  return found;
}

function extractPersonsFromHtmlText(html: string, pageUrl: string): ScoredPerson[] {
  const found: ScoredPerson[] = [];
  const stripped = decodeBasicEntities(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, "\n")
      .replace(/<style\b[\s\S]*?<\/style>/gi, "\n")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, "\n")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "\n")
      .replace(/<nav\b[\s\S]*?<\/nav>/gi, "\n")
      .replace(/<footer\b[\s\S]*?<\/footer>/gi, "\n")
      .replace(/<(?:br|hr)\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6]|span|strong|b|figcaption|dt|dd|td|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  );

  const lines = stripped
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 3 && line.length <= 90)
    .slice(0, 600);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Pattern A: "Name — Role" or "Name, Role" on a single short line.
    const inlineMatch = /^([A-Z][a-zA-Z'’.-]+(?:\s+[A-Z][a-zA-Z'’.-]+){1,2})\s*(?:[,–—|·:-])\s*(.{3,52})$/.exec(line);
    if (inlineMatch) {
      const candidateName = inlineMatch[1].trim();
      const candidateRole = inlineMatch[2].trim();
      if (isLikelyPersonName(candidateName)) {
        const scored = scoreLeadershipRole(candidateRole);
        if (scored) {
          found.push({
            name: candidateName,
            role: scored.role,
            sourceUrl: pageUrl,
            priority: scored.priority,
          });
          continue;
        }
      }
    }

    // Pattern B: Adjacent lines "Name" followed immediately by "Role" (common on /team & /about cards).
    if (i + 1 < lines.length && isLikelyPersonName(line)) {
      const nextScored = scoreLeadershipRole(lines[i + 1]);
      if (nextScored) {
        found.push({
          name: line,
          role: nextScored.role,
          sourceUrl: pageUrl,
          priority: nextScored.priority + 1,
        });
      }
    }
  }

  return found;
}

const MAX_PUBLIC_TEAM_PEOPLE = 4;

function extractScoredTeamPeople(html: string, pageUrl: string): ScoredPerson[] {
  if (!html || !isSafeExternalUrlPath(pageUrl)) return [];
  return [
    ...extractPersonsFromJsonLd(html, pageUrl),
    ...extractPersonsFromHtmlText(html, pageUrl),
  ];
}

export function extractPublicTeamPeople(
  html: string,
  pageUrl: string,
  maxPeople = MAX_PUBLIC_TEAM_PEOPLE
): ContactPerson[] {
  const candidates = extractScoredTeamPeople(html, pageUrl);
  if (candidates.length === 0) return [];
  const byName = new Map<string, ScoredPerson>();
  for (const person of candidates) {
    const key = person.name.toLowerCase();
    const existing = byName.get(key);
    if (!existing || person.priority > existing.priority) {
      byName.set(key, person);
    }
  }
  return Array.from(byName.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, maxPeople)
    .map(({ name, role, sourceUrl }) => ({ name, role, sourceUrl }));
}

export function extractFounderOrHiringLead(html: string, pageUrl: string): ContactPerson | null {
  const people = extractPublicTeamPeople(html, pageUrl, 1);
  return people[0] ?? null;
}

function isSafeExternalUrlPath(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return !isHostSkipped(parsed.hostname);
  } catch {
    return false;
  }
}

export interface WebsiteContactResult {
  email: string | null;
  person: ContactPerson | null;
  people: ContactPerson[];
}

export async function findCompanyContactOnWebsite(websiteUrl: string): Promise<WebsiteContactResult> {
  let origin: string;
  let hostname: string;
  try {
    const parsed = new URL(websiteUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { email: null, person: null, people: [] };
    }
    if (isHostSkipped(parsed.hostname)) {
      return { email: null, person: null, people: [] };
    }
    origin = `${parsed.protocol}//${parsed.hostname}`;
    hostname = parsed.hostname;
  } catch {
    return { email: null, person: null, people: [] };
  }

  const waves = [
    ["/careers", "/contact", "/about", "/team"],
    ["/contact-us", "/about-us", "/leadership", "/"],
  ];

  let foundEmail: string | null = null;
  const peopleByName = new Map<string, ScoredPerson>();

  for (const wave of waves) {
    const fetched = await Promise.all(
      wave.map(async (pagePath) => {
        const url = `${origin}${pagePath}`;
        const { html, finalUrl } = await fetchPublicPageHtml(url);
        return { url: finalUrl || url, pagePath, html };
      })
    );

    for (const { url, pagePath, html } of fetched) {
      if (!html) continue;
      if (!foundEmail) {
        const email = extractVerifiedHiringEmail(html, hostname);
        if (email) foundEmail = email;
      }
      if (
        pagePath === "/about" ||
        pagePath === "/team" ||
        pagePath === "/leadership" ||
        pagePath === "/about-us" ||
        pagePath === "/careers"
      ) {
        for (const person of extractScoredTeamPeople(html, url)) {
          const key = person.name.toLowerCase();
          const existing = peopleByName.get(key);
          if (!existing || person.priority > existing.priority) {
            peopleByName.set(key, person);
          }
        }
      }
    }

    if (foundEmail && peopleByName.size > 0) {
      break;
    }
  }

  const people: ContactPerson[] = Array.from(peopleByName.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, MAX_PUBLIC_TEAM_PEOPLE)
    .map(({ name, role, sourceUrl }) => ({ name, role, sourceUrl }));

  return { email: foundEmail, person: people[0] ?? null, people };
}

export async function findContactEmailOnWebsite(websiteUrl: string): Promise<string | null> {
  const result = await findCompanyContactOnWebsite(websiteUrl);
  return result.email;
}

export interface CachedContactResult {
  contactEmail: string | null;
  contactSource: ContactSourceType | null;
  contactPerson: ContactPerson | null;
  contactPeople: ContactPerson[];
  expiresAt: number;
}

const CONTACT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CONTACT_CACHE_SHORT_TTL_MS = 5 * 60 * 1000;
const MAX_CONTACT_CACHE_ENTRIES = 600;

const companyContactCache = new Map<string, CachedContactResult>();

export function getCachedCompanyContact(
  companyKey: string
): {
  contactEmail: string | null;
  contactSource: ContactSourceType | null;
  contactPerson: ContactPerson | null;
  contactPeople: ContactPerson[];
} | null {
  if (!companyKey) return null;
  const entry = companyContactCache.get(companyKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    companyContactCache.delete(companyKey);
    return null;
  }
  return {
    contactEmail: entry.contactEmail,
    contactSource: entry.contactSource,
    contactPerson: entry.contactPerson,
    contactPeople: entry.contactPeople,
  };
}

export function setCachedCompanyContact(
  companyKey: string,
  contactEmail: string | null,
  contactSource: ContactSourceType | null,
  contactPerson: ContactPerson | null = null,
  shortTtl = false,
  contactPeople?: ContactPerson[]
): void {
  if (!companyKey) return;
  if (companyContactCache.size >= MAX_CONTACT_CACHE_ENTRIES && !companyContactCache.has(companyKey)) {
    const oldestKey = companyContactCache.keys().next().value;
    if (oldestKey) companyContactCache.delete(oldestKey);
  }
  const normalizedPeople =
    contactPeople && contactPeople.length > 0
      ? contactPeople.slice(0, MAX_PUBLIC_TEAM_PEOPLE)
      : contactPerson
        ? [contactPerson]
        : [];
  companyContactCache.set(companyKey, {
    contactEmail,
    contactSource,
    contactPerson: contactPerson ?? normalizedPeople[0] ?? null,
    contactPeople: normalizedPeople,
    expiresAt: Date.now() + (shortTtl ? CONTACT_CACHE_SHORT_TTL_MS : CONTACT_CACHE_TTL_MS),
  });
}
