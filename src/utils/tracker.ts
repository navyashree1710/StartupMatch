export const TRACKER_STATUSES = [
  "Saved",
  "Applied",
  "Interview",
  "Offer",
  "Rejected",
  "Not interested",
] as const;

export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export const TRACKER_GROUP_ORDER: readonly TrackerStatus[] = [
  "Applied",
  "Interview",
  "Offer",
  "Saved",
  "Rejected",
  "Not interested",
];

const HIDDEN_STATUS_SET = new Set<TrackerStatus>([
  "Applied",
  "Interview",
  "Offer",
  "Rejected",
  "Not interested",
]);

/**
 * Limits mirrored verbatim in firebase-blueprint.json and firestore.rules.
 */
export const TRACKER_LIMITS = {
  userId: 128,
  email: 254,
  jobKey: 400,
  company: 160,
  title: 200,
  location: 160,
  applyLink: 2048,
  sourceUrl: 2048,
  source: 100,
  date: 10,
  notes: 2000,
} as const;

export interface TrackedJob {
  id: string;
  userId: string;
  jobKey: string;
  company: string;
  title: string;
  location: string;
  applyLink: string;
  sourceUrl: string;
  source: string;
  status: TrackerStatus;
  date: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export function isTrackerStatus(value: unknown): value is TrackerStatus {
  return typeof value === "string" && (TRACKER_STATUSES as readonly string[]).includes(value);
}

export function isHiddenTrackerStatus(status: TrackerStatus | null | undefined): boolean {
  if (!status) return false;
  return HIDDEN_STATUS_SET.has(status);
}

export function sanitizeTrackerString(value: string | null | undefined, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export function sanitizeTrackerUrl(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > TRACKER_LIMITS.applyLink) return "";
  if (!/^https?:\/\/.+$/i.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return trimmed;
  } catch {
    return "";
  }
}

function normalizeTrackerPart(value: string): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Normalized key made of company + title + location (lowercase, trimmed),
 * so the same job discovered from different sources is recognized as one.
 */
export function buildJobTrackerKey(company: string, title: string, location: string): string {
  const c = normalizeTrackerPart(company).slice(0, 120);
  const t = normalizeTrackerPart(title).slice(0, 160);
  const l = normalizeTrackerPart(location).slice(0, 110);
  const key = `${c}|${t}|${l}`;
  return key.slice(0, TRACKER_LIMITS.jobKey) || "unknown";
}

// Compact synchronous SHA-256 (UTF-8) for deterministic Firestore document IDs.
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Deterministic Firestore document ID matching `^job_[0-9a-f]{48}$`.
 */
export function buildJobTrackerDocId(jobKey: string): string {
  return `job_${sha256Hex(jobKey).slice(0, 48)}`;
}

export function getTodayDateInputValue(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function daysSinceDate(dateStr: string, now = new Date()): number | null {
  if (!isValidDateString(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((todayUtc - targetUtc) / (24 * 60 * 60 * 1000));
}

export function needsFollowUp(
  item: Pick<TrackedJob, "status" | "date">,
  now = new Date()
): boolean {
  if (item.status !== "Applied") return false;
  const days = daysSinceDate(item.date, now);
  return days !== null && days >= 7;
}

export function formatTrackerDate(dateStr: string): string {
  if (!isValidDateString(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const TRACKER_STATUS_BADGE_CLASSES: Record<TrackerStatus, string> = {
  Saved: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
  Applied: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
  Interview: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
  Offer: "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]",
  Rejected: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
  "Not interested": "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]",
};
