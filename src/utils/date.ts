export const POSTED_WITHIN_OPTIONS = [
  "Any time",
  "24 hours",
  "7 days",
  "30 days",
] as const;

export type PostedWithinFilter = (typeof POSTED_WITHIN_OPTIONS)[number];

export function isPostedWithinFilter(value: unknown): value is PostedWithinFilter {
  return typeof value === "string" && (POSTED_WITHIN_OPTIONS as readonly string[]).includes(value);
}

const MIN_VALID_TIMESTAMP_MS = Date.UTC(2020, 0, 1);
const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Normalizes a source-provided timestamp (ISO string, epoch ms, or epoch s) into an ISO string.
 * Returns null if the value is missing, unparseable, or implausible — never guesses a date.
 */
export function normalizePostedAt(value: unknown, nowMs = Date.now()): string | null {
  if (value === null || value === undefined) return null;

  let ms = Number.NaN;

  if (typeof value === "number" && Number.isFinite(value)) {
    ms = value > 1_000_000_000 && value < 100_000_000_000 ? value * 1000 : value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{10,13}$/.test(trimmed)) {
      const parsedNum = Number(trimmed);
      ms = trimmed.length <= 10 ? parsedNum * 1000 : parsedNum;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      ms = Date.parse(`${trimmed}T00:00:00.000Z`);
    } else {
      ms = Date.parse(trimmed);
    }
  } else if (value instanceof Date) {
    ms = value.getTime();
  }

  if (!Number.isFinite(ms)) return null;
  if (ms < MIN_VALID_TIMESTAMP_MS) return null;
  if (ms > nowMs + MAX_FUTURE_SKEW_MS) return null;

  return new Date(Math.min(ms, nowMs)).toISOString();
}

export function getPostedAgeMs(postedAt: string | null | undefined, nowMs = Date.now()): number | null {
  if (!postedAt) return null;
  const ms = Date.parse(postedAt);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, nowMs - ms);
}

export function isNewJob(postedAt: string | null | undefined, nowMs = Date.now()): boolean {
  const ageMs = getPostedAgeMs(postedAt, nowMs);
  return ageMs !== null && ageMs < 48 * 60 * 60 * 1000;
}

export function isOlderThanDays(
  postedAt: string | null | undefined,
  days = 30,
  nowMs = Date.now()
): boolean {
  const ageMs = getPostedAgeMs(postedAt, nowMs);
  if (ageMs === null) return false;
  return ageMs > days * DAY_MS;
}

export function formatPostedDate(postedAt: string | null | undefined, nowMs = Date.now()): string {
  const ageMs = getPostedAgeMs(postedAt, nowMs);
  if (ageMs === null) return "Date not listed";

  const days = Math.floor(ageMs / DAY_MS);
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted 1 day ago";
  return `Posted ${days} days ago`;
}

export function formatExactDate(postedAt: string | null | undefined): string | undefined {
  if (!postedAt) return undefined;
  const ms = Date.parse(postedAt);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function matchesPostedWithin(
  postedAt: string | null | undefined,
  filter: PostedWithinFilter,
  nowMs = Date.now()
): boolean {
  if (filter === "Any time") return true;
  const ageMs = getPostedAgeMs(postedAt, nowMs);
  if (ageMs === null) return false;

  if (filter === "24 hours") return ageMs <= DAY_MS;
  if (filter === "7 days") return ageMs <= 7 * DAY_MS;
  return ageMs <= 30 * DAY_MS;
}

export function postedWithinToMaxDays(filter: PostedWithinFilter): number | null {
  if (filter === "24 hours") return 1;
  if (filter === "7 days") return 7;
  if (filter === "30 days") return 30;
  return null;
}

export function getFitTier(fitScore: number): number {
  if (fitScore >= 88) return 6;
  if (fitScore >= 75) return 5;
  if (fitScore >= 62) return 4;
  if (fitScore >= 48) return 3;
  if (fitScore >= 34) return 2;
  return 1;
}

export function compareByFitTierThenNewest(
  a: { fitScore: number; postedAt: string | null },
  b: { fitScore: number; postedAt: string | null }
): number {
  const tierDiff = getFitTier(b.fitScore) - getFitTier(a.fitScore);
  if (tierDiff !== 0) return tierDiff;

  const aMs = a.postedAt ? Date.parse(a.postedAt) : Number.NaN;
  const bMs = b.postedAt ? Date.parse(b.postedAt) : Number.NaN;
  const aValid = Number.isFinite(aMs);
  const bValid = Number.isFinite(bMs);

  if (aValid && bValid && aMs !== bMs) {
    return bMs - aMs;
  }
  if (aValid !== bValid) {
    return aValid ? -1 : 1;
  }

  return b.fitScore - a.fitScore;
}
