const LINKEDIN_PEOPLE_SEARCH_BASE = "https://www.linkedin.com/search/results/people/?keywords=";

const UNKNOWN_COMPANY_NAMES = new Set([
  "company",
  "unknown",
  "unknown company",
  "confidential",
  "confidential company",
  "anonymous",
  "undisclosed",
  "not listed",
  "not specified",
  "none",
  "n/a",
  "na",
  "tbd",
  "stealth",
  "stealth startup",
  "hiring",
  "client",
]);

const GENERIC_ROLE_TITLES = new Set([
  "",
  "open role",
  "open position",
  "intern",
  "internship",
  "trainee",
  "fresher",
  "role",
  "position",
  "job",
]);

export interface LinkedInPeopleLink {
  id: "recruiters" | "engineers" | "hiring_managers";
  label: string;
  keywords: string;
  url: string;
}

export function sanitizeCompanyForSearch(raw: string): string {
  return raw
    .replace(/[\r\n\t\u0000"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function isKnownCompanyName(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const cleaned = sanitizeCompanyForSearch(raw);
  if (cleaned.length < 2) return false;
  if (UNKNOWN_COMPANY_NAMES.has(cleaned.toLowerCase())) return false;
  return /[a-zA-Z0-9]/.test(cleaned);
}

function extractRoleOrSkillKeyword(role: string, primarySkill?: string): string {
  const segments = role.split(/\s+[|–—]\s+|\s+-\s+/);
  for (const segment of segments) {
    const cleanedRole = segment
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b(?:20\d{2}|summer|winter|spring|fall|autumn)\b/gi, " ")
      .replace(/\b(?:intern(?:ship)?s?|trainee|fresher|entry[\s-]?level|new\s+grad|graduate|remote|hybrid|onsite|on[\s-]?site|india)\b/gi, " ")
      .replace(/\b(?:bengaluru|bangalore|hyderabad|pune|mumbai|delhi|ncr|noida|gurugram|gurgaon|chennai|kolkata|ahmedabad|indore|gandhinagar|nashik|jaipur|kochi)\b/gi, " ")
      .replace(/[^a-zA-Z0-9+#.\s-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .slice(0, 4)
      .join(" ");

    if (!GENERIC_ROLE_TITLES.has(cleanedRole.toLowerCase()) && cleanedRole.length >= 2) {
      return cleanedRole;
    }
  }

  const cleanedSkill = (primarySkill ?? "")
    .replace(/[\r\n\t\u0000"]+/g, " ")
    .replace(/[^a-zA-Z0-9+#.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

  if (cleanedSkill.length >= 2) {
    return cleanedSkill;
  }

  return "software engineer";
}

function buildSearchUrl(keywords: string): string {
  return `${LINKEDIN_PEOPLE_SEARCH_BASE}${encodeURIComponent(keywords)}`;
}

/**
 * Builds direct LinkedIn people-search URLs for the user to open themselves.
 * Never fetches, reads, or scrapes any LinkedIn page.
 */
export function buildLinkedInPeopleSearchLinks(
  companyName: string,
  role: string,
  primarySkill?: string
): LinkedInPeopleLink[] {
  const company = sanitizeCompanyForSearch(companyName);
  if (!isKnownCompanyName(company)) return [];

  const roleOrSkill = extractRoleOrSkillKeyword(role, primarySkill);

  const recruiterKeywords = `${company} recruiter OR "talent acquisition"`;
  const engineerKeywords = `${company} ${roleOrSkill}`;
  const managerKeywords = `${company} "engineering manager" OR "hiring manager"`;

  return [
    {
      id: "recruiters",
      label: `Recruiters at ${company}`,
      keywords: recruiterKeywords,
      url: buildSearchUrl(recruiterKeywords),
    },
    {
      id: "engineers",
      label: `Engineers at ${company}`,
      keywords: engineerKeywords,
      url: buildSearchUrl(engineerKeywords),
    },
    {
      id: "hiring_managers",
      label: `Hiring managers at ${company}`,
      keywords: managerKeywords,
      url: buildSearchUrl(managerKeywords),
    },
  ];
}
