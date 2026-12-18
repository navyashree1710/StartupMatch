export const EXPERIENCE_LEVELS = [
  "Fresher",
  "0-1 years",
  "1-2 years",
  "2-4 years",
  "4-7 years",
  "7+ years",
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export interface ExperienceLevelSpec {
  level: ExperienceLevel;
  minYears: number;
  maxYears: number | null;
  flexMin: number;
  flexMax: number | null;
  includeInternships: boolean;
  rangeSummary: string;
  flexSummary: string;
  searchDescriptor: string;
}

export const EXPERIENCE_LEVEL_SPECS: Record<ExperienceLevel, ExperienceLevelSpec> = {
  Fresher: {
    level: "Fresher",
    minYears: 0,
    maxYears: 0,
    flexMin: 0,
    flexMax: 1,
    includeInternships: true,
    rangeSummary: "Fresher (0 years)",
    flexSummary: "0–1 years (including internships)",
    searchDescriptor: "fresher, new grad, campus hire, trainee, intern, or 0–1 year entry-level",
  },
  "0-1 years": {
    level: "0-1 years",
    minYears: 0,
    maxYears: 1,
    flexMin: 0,
    flexMax: 2,
    includeInternships: true,
    rangeSummary: "0–1 years",
    flexSummary: "0–2 years (including internships)",
    searchDescriptor: "entry-level (0–1 years, flexible up to 2 years), new grad, SDE-1, junior, or intern",
  },
  "1-2 years": {
    level: "1-2 years",
    minYears: 1,
    maxYears: 2,
    flexMin: 0,
    flexMax: 3,
    includeInternships: false,
    rangeSummary: "1–2 years",
    flexSummary: "0–3 years",
    searchDescriptor: "junior to early-mid (1–2 years, flexible 0–3 years), SDE-1, associate, or full-time software/product roles",
  },
  "2-4 years": {
    level: "2-4 years",
    minYears: 2,
    maxYears: 4,
    flexMin: 1,
    flexMax: 5,
    includeInternships: false,
    rangeSummary: "2–4 years",
    flexSummary: "1–5 years",
    searchDescriptor: "mid-level (2–4 years, flexible 1–5 years), SDE-2, or IC2/IC3 roles",
  },
  "4-7 years": {
    level: "4-7 years",
    minYears: 4,
    maxYears: 7,
    flexMin: 3,
    flexMax: 8,
    includeInternships: false,
    rangeSummary: "4–7 years",
    flexSummary: "3–8 years",
    searchDescriptor: "senior (4–7 years, flexible 3–8 years), SDE-3, senior engineer, or tech lead roles",
  },
  "7+ years": {
    level: "7+ years",
    minYears: 7,
    maxYears: null,
    flexMin: 6,
    flexMax: null,
    includeInternships: false,
    rangeSummary: "7+ years",
    flexSummary: "6+ years",
    searchDescriptor: "senior, staff, principal, architect, lead, or engineering manager (7+ years, flexible 6+ years)",
  },
};

export function isExperienceLevel(value: unknown): value is ExperienceLevel {
  return typeof value === "string" && (EXPERIENCE_LEVELS as readonly string[]).includes(value);
}

export function getExperienceSpec(level: ExperienceLevel): ExperienceLevelSpec {
  return EXPERIENCE_LEVEL_SPECS[level];
}

export function inferExperienceLevelFromText(
  yearsText: string,
  noteText = ""
): ExperienceLevel {
  const combined = `${yearsText} ${noteText}`.trim().toLowerCase();
  if (!combined) return "0-1 years";

  if (/\b(?:fresher|no\s+(?:full[\s-]?time|professional|prior)\s+experience|student|undergrad|graduating)\b/i.test(combined)) {
    if (/\b(?:[1-9]\d*)\s*(?:\+|to|-|–)?\s*\d*\s*(?:years?|yrs?)\s+(?:of\s+)?(?:full[\s-]?time|professional)\b/i.test(combined)) {
      // Fall through to numeric parsing if full-time years are also stated.
    } else if (/0\s*(?:years?|yrs?)|less\s+than\s+(?:1|a)\s+year|<\s*1|months?\s+only|internships?\s+only|no\s+experience|fresher/i.test(combined)) {
      return /\b(?:6|7|8|9|10|11)\s*months?\b/i.test(combined) ? "0-1 years" : "Fresher";
    }
  }

  const rangeMatch = /(\d+(?:\.\d+)?)\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/i.exec(yearsText);
  let numericYears: number | null = null;
  if (rangeMatch) {
    const low = Number.parseFloat(rangeMatch[1]);
    const high = Number.parseFloat(rangeMatch[2]);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      numericYears = (low + high) / 2;
    }
  } else {
    const singleMatch = /(<\s*)?(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/i.exec(yearsText);
    if (singleMatch) {
      const val = Number.parseFloat(singleMatch[2]);
      if (Number.isFinite(val)) {
        numericYears = singleMatch[1] ? Math.max(0, val - 0.5) : val;
      }
    } else {
      const monthsMatch = /(\d+)\s*\+?\s*months?/i.exec(combined);
      if (monthsMatch) {
        const months = Number.parseInt(monthsMatch[1], 10);
        if (Number.isFinite(months)) {
          numericYears = months / 12;
        }
      }
    }
  }

  if (numericYears === null) {
    if (/\b(?:staff|principal|director|vp|head\s+of|architect|decade)\b/i.test(combined)) return "7+ years";
    if (/\b(?:senior|lead)\b/i.test(combined)) return "4-7 years";
    if (/\b(?:mid[\s-]?level)\b/i.test(combined)) return "2-4 years";
    if (/\b(?:early[\s-]?career|new\s+grad|graduate|entry[\s-]?level)\b/i.test(combined)) return "0-1 years";
    if (/\b(?:intern|fresher)\b/i.test(combined)) return "Fresher";
    return "0-1 years";
  }

  if (numericYears < 0.25) return "Fresher";
  if (numericYears <= 1) return "0-1 years";
  if (numericYears <= 2) return "1-2 years";
  if (numericYears <= 4) return "2-4 years";
  if (numericYears <= 7) return "4-7 years";
  return "7+ years";
}

const INTERN_ONLY_TITLE_PATTERN =
  /\b(?:intern|internship|co[\s-]?op|apprentice|apprenticeship|summer\s+analyst|student\s+worker)\b/i;

const ENTRY_TITLE_PATTERN =
  /\b(?:fresher|new\s+grad|campus|university\s+grad(?:uate)?|graduate\s+(?:engineer|developer|trainee)|trainee|entry[\s-]?level|junior|jr\.?|sde[\s-]*(?:1|i)\b|swe[\s-]*(?:1|i)\b|engineer[\s-]*(?:1|i)\b|l[123]\b)\b/i;

const MID_TITLE_PATTERN =
  /\b(?:mid[\s-]?level|sde[\s-]*(?:2|ii)\b|swe[\s-]*(?:2|ii)\b|mts[\s-]*(?:2|ii)\b|engineer[\s-]*(?:2|ii)\b|developer[\s-]*(?:2|ii)\b|l4\b|ic3\b)\b/i;

const SENIOR_TITLE_PATTERN =
  /\b(?:senior|sr\.?|sde[\s-]*(?:3|iii)\b|swe[\s-]*(?:3|iii)\b|mts[\s-]*(?:3|iii)\b|engineer[\s-]*(?:3|iii)\b|tech\s+lead|team\s+lead|engineering\s+lead|lead\s+(?:software|backend|frontend|full[\s-]?stack|platform|data|ml|ai|devops|cloud|site\s+reliability|sre|qa|test|engineer|developer|architect|scientist|designer|product)|l5\b|ic4\b|e5\b)\b/i;

const STAFF_PLUS_TITLE_PATTERN =
  /\b(?:staff|principal|distinguished|fellow|chief\s+architect|enterprise\s+architect|solutions\s+architect|architect|engineering\s+manager|senior\s+manager|director|vp|vice\s+president|svp|evp|head\s+of|chief|cxo|cto|ceo|cpo|cfo|president|sde[\s-]*(?:4|iv)\b|swe[\s-]*(?:4|iv)\b|engineer[\s-]*(?:4|5|iv|v)\b|l[678]\b|ic[56]\b|e[67]\b)\b/i;

const EXEC_TITLE_PATTERN =
  /\b(?:vp|vice\s+president|svp|evp|director|head\s+of|chief|cxo|cto|ceo|cpo|cfo|president|distinguished|fellow)\b/i;

const EARLY_DESC_SIGNAL_PATTERN =
  /\b(?:0\s*[-–]\s*[12]\s*years?|fresher|new\s+grad|graduate\s+(?:engineer\s+)?trainee|trainee|entry[\s-]?level|junior|intern|internship|campus)\b/i;

export function isInternshipOnlyTitle(title: string): boolean {
  if (!INTERN_ONLY_TITLE_PATTERN.test(title)) return false;
  // Don't mistakenly drop "Internal Tools Engineer" or "International".
  return !/\b(?:internal|international|internet)\b/i.test(title) || /\bintern\b|\binternship\b/i.test(title);
}

export interface YearRange {
  min: number;
  max: number | null;
}

export function extractRequiredYearRanges(text: string): YearRange[] {
  if (!text) return [];
  const sample = text.slice(0, 2_500);
  const ranges: YearRange[] = [];

  const rangeRegex =
    /\b(\d{1,2})\s*(?:\+|plus)?\s*(?:[-–]|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:relevant\s+|professional\s+|industry\s+|work\s+|hands[\s-]?on\s+|practical\s+|commercial\s+|software\s+|engineering\s+|product\s+|design\s+|data\s+|total\s+)?experience\b/gi;
  for (const match of sample.matchAll(rangeRegex)) {
    const low = Number.parseInt(match[1], 10);
    const high = Number.parseInt(match[2], 10);
    if (low >= 0 && low <= 25 && high >= low && high <= 30) {
      ranges.push({ min: low, max: high });
    }
  }

  const minOnlyRegex =
    /\b(?:minimum\s+(?:of\s+)?|at\s+least\s+)?(\d{1,2})\s*(?:\+|plus)\s*(?:years?|yrs?)\s+(?:of\s+)?(?:relevant\s+|professional\s+|industry\s+|work\s+|hands[\s-]?on\s+|practical\s+|commercial\s+|software\s+|engineering\s+|product\s+|design\s+|data\s+|total\s+)?experience\b/gi;
  for (const match of sample.matchAll(minOnlyRegex)) {
    const low = Number.parseInt(match[1], 10);
    if (low >= 0 && low <= 25) {
      ranges.push({ min: low, max: null });
    }
  }

  const experiencePrefixRegex =
    /\bexperience\s*[:–-]\s*(\d{1,2})\s*(?:(?:[-–]|to)\s*(\d{1,2})|\+|plus)?\s*(?:years?|yrs?)\b/gi;
  for (const match of sample.matchAll(experiencePrefixRegex)) {
    const low = Number.parseInt(match[1], 10);
    const high = match[2] ? Number.parseInt(match[2], 10) : null;
    if (low >= 0 && low <= 25) {
      ranges.push({ min: low, max: high && high >= low ? high : null });
    }
  }

  return ranges;
}

/**
 * Returns the minimum required-years threshold at which a role is hard-excluded
 * (strictly 3+ years more than the upper bound of the user's selected bracket).
 * Returns null for 7+ years (no hard upper cutoff).
 */
export function getHardExperienceCutoffYears(level: ExperienceLevel): number | null {
  const spec = EXPERIENCE_LEVEL_SPECS[level];
  return spec.maxYears !== null ? spec.maxYears + 3 : null;
}

/**
 * Hard cutoff ONLY when a job clearly requires 3+ years more than the user has
 * (or carries an unmistakably senior/staff/executive title far above their bracket).
 * Jobs that do not state experience, or that are slightly above/below the user's
 * bracket, are kept and ordered via ranking preferences instead.
 */
export function isClearlyTooSenior(
  title: string,
  description: string,
  level: ExperienceLevel
): boolean {
  const spec = EXPERIENCE_LEVEL_SPECS[level];
  const cutoffYears = getHardExperienceCutoffYears(level);

  // Never hard-drop a title explicitly labeled intern/fresher/trainee for early-career users
  // even if the company footer mentions "3+ years" elsewhere.
  if (spec.includeInternships && (isInternshipOnlyTitle(title) || EARLY_DESC_SIGNAL_PATTERN.test(title))) {
    return false;
  }

  if (level === "Fresher" || level === "0-1 years" || level === "1-2 years") {
    if (SENIOR_TITLE_PATTERN.test(title) || STAFF_PLUS_TITLE_PATTERN.test(title)) {
      return true;
    }
  } else if (level === "2-4 years") {
    if (STAFF_PLUS_TITLE_PATTERN.test(title) || EXEC_TITLE_PATTERN.test(title)) {
      return true;
    }
  } else if (level === "4-7 years") {
    if (EXEC_TITLE_PATTERN.test(title)) {
      return true;
    }
  }

  if (cutoffYears === null || !description) return false;
  const ranges = extractRequiredYearRanges(description);
  if (ranges.length === 0) return false;

  // Keep if ANY extracted range sits below the cutoff (handles multi-role posts).
  return ranges.every((r) => r.min >= cutoffYears);
}

/**
 * Backwards-compatible alias for the loosened experience cutoff check.
 */
export function isOutsideExperienceRange(
  title: string,
  description: string,
  level: ExperienceLevel
): boolean {
  return isClearlyTooSenior(title, description, level);
}

/**
 * Ranking preference bonus/penalty comparing a job's title and stated years
 * against the user's selected experience bracket.
 */
export function scoreExperienceAlignment(
  title: string,
  description: string,
  level: ExperienceLevel
): number {
  const spec = EXPERIENCE_LEVEL_SPECS[level];
  const isIntern = isInternshipOnlyTitle(title);
  let score = 0;

  if (level === "Fresher") {
    if (isIntern || /\b(?:fresher|graduate\s+(?:engineer\s+)?trainee|trainee|campus|new\s+grad)\b/i.test(title)) {
      score += 24;
    } else if (ENTRY_TITLE_PATTERN.test(title)) {
      score += 18;
    } else if (EARLY_DESC_SIGNAL_PATTERN.test(description)) {
      score += 10;
    } else if (MID_TITLE_PATTERN.test(title)) {
      score -= 10;
    }
  } else if (level === "0-1 years") {
    if (isIntern || ENTRY_TITLE_PATTERN.test(title)) {
      score += 20;
    } else if (EARLY_DESC_SIGNAL_PATTERN.test(description)) {
      score += 10;
    } else if (MID_TITLE_PATTERN.test(title)) {
      score -= 8;
    }
  } else if (level === "1-2 years") {
    if (ENTRY_TITLE_PATTERN.test(title)) score += 14;
    else if (MID_TITLE_PATTERN.test(title)) score += 10;
    else if (isIntern) score -= 18;
  } else if (level === "2-4 years") {
    if (MID_TITLE_PATTERN.test(title)) score += 16;
    else if (isIntern) score -= 28;
    else if (ENTRY_TITLE_PATTERN.test(title)) score -= 8;
    else if (SENIOR_TITLE_PATTERN.test(title)) score -= 6;
    else score += 4;
  } else if (level === "4-7 years") {
    if (SENIOR_TITLE_PATTERN.test(title)) score += 18;
    else if (STAFF_PLUS_TITLE_PATTERN.test(title)) score += 8;
    else if (isIntern) score -= 32;
    else if (ENTRY_TITLE_PATTERN.test(title)) score -= 14;
  } else if (level === "7+ years") {
    if (STAFF_PLUS_TITLE_PATTERN.test(title)) score += 18;
    else if (SENIOR_TITLE_PATTERN.test(title)) score += 14;
    else if (isIntern) score -= 35;
    else if (ENTRY_TITLE_PATTERN.test(title)) score -= 18;
  }

  const ranges = extractRequiredYearRanges(description);
  if (ranges.length > 0) {
    const exactOverlap = ranges.some((r) => {
      const above = spec.maxYears !== null && r.min > spec.maxYears;
      const below = r.max !== null && r.max < spec.minYears;
      return !above && !below;
    });
    if (exactOverlap) {
      score += 10;
    } else if (spec.maxYears !== null && ranges.every((r) => r.min > spec.maxYears!)) {
      // Slightly above the user's bracket (1-2 years over) — keep it, just rank below exact fits.
      score -= 8;
    } else if (spec.minYears >= 2 && ranges.every((r) => r.max !== null && r.max < spec.minYears)) {
      score -= 6;
    }
  }

  return score;
}
