import type { BuiltProfile } from "../types.ts";

const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

const RESERVED_GITHUB_PATHS = new Set([
  "about",
  "account",
  "collections",
  "contact",
  "customer-stories",
  "enterprise",
  "events",
  "explore",
  "features",
  "issues",
  "join",
  "login",
  "logout",
  "marketplace",
  "new",
  "notifications",
  "organizations",
  "orgs",
  "pricing",
  "pulls",
  "readme",
  "search",
  "security",
  "sessions",
  "settings",
  "signup",
  "site",
  "sponsors",
  "team",
  "topics",
  "trending",
  "users",
]);

export function parseGithubUsername(rawInput: string): {
  username: string | null;
  normalizedUrl: string | null;
  error: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      username: null,
      normalizedUrl: null,
      error: null,
    };
  }

  let candidate = trimmed;
  if (/^(?:www\.)?github\.com\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      username: null,
      normalizedUrl: null,
      error: "That doesn't look like a valid GitHub link. Use the format https://github.com/username.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      username: null,
      normalizedUrl: null,
      error: "GitHub link must start with https:// or http://.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    return {
      username: null,
      normalizedUrl: null,
      error: "Please enter a link hosted on github.com (for example, https://github.com/username).",
    };
  }

  const segments = parsed.pathname
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    return {
      username: null,
      normalizedUrl: null,
      error: "Please include a username in the GitHub link (for example, https://github.com/username).",
    };
  }

  let username: string;
  try {
    username = decodeURIComponent(segments[0]);
  } catch {
    return {
      username: null,
      normalizedUrl: null,
      error: "The GitHub username in that link couldn't be read. Please double-check it.",
    };
  }

  if (!GITHUB_USERNAME_REGEX.test(username) || RESERVED_GITHUB_PATHS.has(username.toLowerCase())) {
    return {
      username: null,
      normalizedUrl: null,
      error: "That doesn't look like a valid GitHub profile username. Use https://github.com/username.",
    };
  }

  return {
    username,
    normalizedUrl: `https://github.com/${encodeURIComponent(username)}`,
    error: null,
  };
}

export function normalizeLinkedinUrl(rawInput: string): {
  url: string | null;
  error: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { url: null, error: null };
  }

  let candidate = trimmed;
  if (/^(?:[a-z]{2,3}\.|www\.)?linkedin\.com\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      url: null,
      error: "That doesn't look like a valid LinkedIn link. Use the format https://linkedin.com/in/your-name.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      url: null,
      error: "LinkedIn link must start with https:// or http://.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isLinkedinHost = host === "linkedin.com" || host.endsWith(".linkedin.com");
  if (!isLinkedinHost) {
    return {
      url: null,
      error: "Please enter a valid linkedin.com profile link (or leave this field blank).",
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === "/") {
    return {
      url: null,
      error: "Please include the path to your LinkedIn profile (for example, https://linkedin.com/in/your-name).",
    };
  }

  return {
    url: `https://${host}${cleanPath}`,
    error: null,
  };
}

export function isSafeExternalUrl(rawUrl: string | null | undefined, allowedHosts?: string[]): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (!allowedHosts || allowedHosts.length === 0) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function isValidEmail(rawEmail: string | null | undefined): boolean {
  if (!rawEmail) return false;
  const trimmed = rawEmail.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed);
}

export function formatDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname.replace(/\/+$/, "");
    const combined = path && path !== "/" ? `${host}${path}` : host;
    return combined.length > 48 ? `${combined.slice(0, 45)}...` : combined;
  } catch {
    return rawUrl;
  }
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function normalizeCompanyKey(companyName: string): string {
  return companyName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
}

const COMPANY_LEGAL_SUFFIX_PATTERN =
  /\b(?:private|pvt|limited|ltd|incorporated|inc|llc|llp|corp|corporation|co|company|india|technologies|technology|tech|software|solutions|labs|services|systems|studios|global|group|holdings)\b/gi;

export function normalizeCompanyDedupeKey(companyName: string): string {
  const cleaned = companyName
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(COMPANY_LEGAL_SUFFIX_PATTERN, " ")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 60);
  return cleaned || normalizeCompanyKey(companyName);
}

export function normalizeTitleDedupeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\((?:remote|hybrid|onsite|on-site|india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|ncr|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad)[^)]*\)/gi, " ")
    .replace(/\bsr\.?\b/g, "senior")
    .replace(/\bjr\.?\b/g, "junior")
    .replace(/\bsoftware\s+development\s+engineer\b/g, "sde")
    .replace(/\bsde[\s-]*iii\b/g, "sde3")
    .replace(/\bsde[\s-]*ii\b/g, "sde2")
    .replace(/\bsde[\s-]*i\b/g, "sde1")
    .replace(/\bsde[\s-]*([1234])\b/g, "sde$1")
    .replace(/\bswe[\s-]*iii\b/g, "swe3")
    .replace(/\bswe[\s-]*ii\b/g, "swe2")
    .replace(/\bswe[\s-]*i\b/g, "swe1")
    .replace(/\bfull[\s-]*stack\b/g, "fullstack")
    .replace(/\bback[\s-]*end\b/g, "backend")
    .replace(/\bfront[\s-]*end\b/g, "frontend")
    .replace(/\s*[-–|@]\s*(?:india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi\s*ncr|delhi|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad|remote|hybrid).*$/i, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 90);
}

export function normalizeUrlDedupeKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return "";
  }
}

export function formatProfileAsText(profile: BuiltProfile): string {
  const displayName =
    profile.summary.candidateName.trim() ||
    (profile.githubUsername ? `@${profile.githubUsername}` : "Your profile");
  const lines: string[] = [
    displayName,
    profile.summary.headline,
    "",
    `Experience: ${profile.summary.yearsOfExperience}${profile.summary.experienceNote ? ` (${profile.summary.experienceNote})` : ""}`,
  ];

  if (profile.githubUrl) {
    lines.push(`GitHub: ${profile.githubUrl}`);
  }

  if (profile.linkedinUrl) {
    lines.push(`LinkedIn: ${profile.linkedinUrl}`);
  }

  lines.push(
    "",
    "Overview",
    profile.summary.overview,
    "",
    "Top skills",
    profile.summary.topSkills.join(", "),
    "",
    "Types of projects built",
    ...profile.summary.projectTypes.map((item) => `- ${item.category}: ${item.summary}`),
    "",
    "Roles that fit",
    ...profile.summary.startupRoles.map(
      (role) => `- ${role.title} (${role.stageFit}): ${role.reason}`
    )
  );

  return lines.join("\n");
}
