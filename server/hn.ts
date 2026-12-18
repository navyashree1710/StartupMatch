import {
  matchesPostedWithin,
  normalizePostedAt,
  type PostedWithinFilter,
} from "../src/utils/date.ts";
import {
  classifyIndiaLocation,
  matchesLocations,
  sanitizeCustomCity,
} from "../src/utils/location.ts";
import type { IndiaLocation, LocationClassification } from "../src/utils/location.ts";

const HN_ALGOLIA_API = "https://hn.algolia.com/api/v1";
const HN_FETCH_TIMEOUT_MS = 12_000;
const MIN_JOB_POST_LENGTH = 120;
const MAX_POST_TEXT_CHARS = 2_000;

export class HnFetchError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "HnFetchError";
    this.statusCode = statusCode;
  }
}

export interface HnJobPost {
  id: string;
  author: string;
  createdAt: string;
  text: string;
  url: string;
  emails: string[];
  urls: string[];
}

export interface HnHiringThread {
  threadId: string;
  threadTitle: string;
  threadUrl: string;
  posts: HnJobPost[];
}

interface AlgoliaStoryHit {
  objectID?: unknown;
  title?: unknown;
  created_at_i?: unknown;
}

interface AlgoliaCommentHit {
  objectID?: unknown;
  parent_id?: unknown;
  author?: unknown;
  comment_text?: unknown;
  created_at?: unknown;
}

interface AlgoliaSearchResponse<T> {
  hits?: unknown;
  nbPages?: unknown;
  page?: unknown;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function stripTrailingPunctuation(url: string): string {
  return url.replace(/[),.;:!?]+$/, "");
}

export function extractEmailsFromText(text: string): string[] {
  const found = new Set<string>();

  const directRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  for (const match of text.matchAll(directRegex)) {
    const email = match[0].toLowerCase().replace(/\.+$/, "");
    if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
      found.add(email);
    }
  }

  // Also catch common Hacker News obfuscation like "jobs [at] acme [dot] com" or "jobs (at) acme.io".
  const obfuscatedRegex =
    /([a-zA-Z0-9._%+-]+)\s*(?:\[\s*at\s*\]|\(\s*at\s*\))\s*([a-zA-Z0-9.-]+(?:\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\))\s*[a-zA-Z0-9-]+)+|[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  for (const match of text.matchAll(obfuscatedRegex)) {
    const local = match[1].trim();
    const domain = match[2]
      .replace(/\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\))\s*/gi, ".")
      .replace(/\.+$/, "")
      .trim();
    const email = `${local}@${domain}`.toLowerCase();
    if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
      found.add(email);
    }
  }

  return Array.from(found);
}

export function parseHnCommentHtml(html: string): {
  text: string;
  urls: string[];
  emails: string[];
} {
  const urls = new Set<string>();

  // Replace anchor tags with their full decoded href so HN's truncated link text doesn't break URLs.
  const withExpandedLinks = html.replace(
    /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>[\s\S]*?<\/a>/gi,
    (_full, doubleQuoted: string | undefined, singleQuoted: string | undefined) => {
      const rawHref = decodeHtmlEntities((doubleQuoted ?? singleQuoted ?? "").trim());
      if (rawHref.toLowerCase().startsWith("mailto:")) {
        return rawHref.slice(7).split("?")[0].trim();
      }
      if (isSafeHttpUrl(rawHref)) {
        const cleaned = stripTrailingPunctuation(rawHref);
        if (isSafeHttpUrl(cleaned)) {
          urls.add(cleaned);
          return cleaned;
        }
      }
      return "";
    }
  );

  const withoutTags = withExpandedLinks
    .replace(/<p\b[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|pre|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "");

  const decoded = decodeHtmlEntities(withoutTags)
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Pick up any plain-text URLs that weren't inside <a> tags.
  const plainUrlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
  for (const match of decoded.matchAll(plainUrlRegex)) {
    const cleaned = stripTrailingPunctuation(match[0]);
    if (isSafeHttpUrl(cleaned)) {
      urls.add(cleaned);
    }
  }

  const emails = extractEmailsFromText(decoded);
  const text =
    decoded.length > MAX_POST_TEXT_CHARS
      ? `${decoded.slice(0, MAX_POST_TEXT_CHARS).trimEnd()}...`
      : decoded;

  return {
    text,
    urls: Array.from(urls),
    emails,
  };
}

async function fetchAlgoliaJson<T>(pathAndQuery: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HN_FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${HN_ALGOLIA_API}${pathAndQuery}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "StartupMatch-ProfileBuilder",
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new HnFetchError(
        "Hacker News took too long to respond. Please try again in a moment.",
        504
      );
    }
    throw new HnFetchError(
      "We couldn't reach Hacker News right now. Please check your connection and try again.",
      502
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new HnFetchError(
      "Hacker News returned an unexpected error while loading job posts. Please try again.",
      502
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new HnFetchError("Hacker News returned an unreadable response. Please try again.", 502);
  }
}

export async function fetchLatestWhoIsHiringPosts(targetCount = 40): Promise<HnHiringThread> {
  const storyData = await fetchAlgoliaJson<AlgoliaSearchResponse<AlgoliaStoryHit>>(
    "/search_by_date?tags=story,author_whoishiring&query=Who%20is%20hiring&hitsPerPage=15"
  );

  const storyHits = Array.isArray(storyData.hits) ? (storyData.hits as AlgoliaStoryHit[]) : [];
  const hiringStories = storyHits
    .filter((hit) => {
      if (typeof hit?.objectID !== "string" || !/^\d+$/.test(hit.objectID)) return false;
      if (typeof hit?.title !== "string") return false;
      return /^ask hn:\s*who is hiring\b/i.test(hit.title.trim());
    })
    .sort((a, b) => {
      const aTime = typeof a.created_at_i === "number" ? a.created_at_i : 0;
      const bTime = typeof b.created_at_i === "number" ? b.created_at_i : 0;
      return bTime - aTime;
    });

  if (hiringStories.length === 0) {
    throw new HnFetchError(
      'We couldn\'t find the latest "Ask HN: Who is hiring?" thread right now. Please try again later.',
      404
    );
  }

  const latest = hiringStories[0];
  const threadId = latest.objectID as string;
  const threadIdNum = Number.parseInt(threadId, 10);
  const threadTitle = (latest.title as string).trim();
  const threadUrl = `https://news.ycombinator.com/item?id=${threadId}`;

  const posts: HnJobPost[] = [];
  const seenIds = new Set<string>();
  const maxPages = 3;

  for (let page = 0; page < maxPages && posts.length < targetCount; page++) {
    const commentData = await fetchAlgoliaJson<AlgoliaSearchResponse<AlgoliaCommentHit>>(
      `/search_by_date?tags=comment,story_${encodeURIComponent(threadId)}&hitsPerPage=150&page=${page}`
    );

    const hits = Array.isArray(commentData.hits) ? (commentData.hits as AlgoliaCommentHit[]) : [];
    if (hits.length === 0) break;

    for (const hit of hits) {
      if (posts.length >= targetCount) break;
      if (typeof hit?.objectID !== "string" || !/^\d+$/.test(hit.objectID)) continue;
      if (seenIds.has(hit.objectID)) continue;

      // Top-level comments only (direct replies to the "Who is hiring?" story).
      if (hit.parent_id !== threadIdNum) continue;
      if (typeof hit.comment_text !== "string" || !hit.comment_text.trim()) continue;

      const parsed = parseHnCommentHtml(hit.comment_text);
      if (parsed.text.length < MIN_JOB_POST_LENGTH) continue;

      seenIds.add(hit.objectID);
      posts.push({
        id: hit.objectID,
        author: typeof hit.author === "string" && hit.author.trim() ? hit.author.trim() : "unknown",
        createdAt: typeof hit.created_at === "string" ? hit.created_at : "",
        text: parsed.text,
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        emails: parsed.emails,
        urls: parsed.urls,
      });
    }

    const nbPages = typeof commentData.nbPages === "number" ? commentData.nbPages : 1;
    if (page + 1 >= nbPages) break;
  }

  if (posts.length === 0) {
    throw new HnFetchError(
      `No job posts were found yet in "${threadTitle}". Please try again later.`,
      404
    );
  }

  return {
    threadId,
    threadTitle,
    threadUrl,
    posts,
  };
}

export interface HnIndiaJobPost extends HnJobPost {
  location: LocationClassification;
}

export interface HnIndiaHiringThread {
  threadId: string;
  threadTitle: string;
  threadUrl: string;
  rawReturned: number;
  removedByLocation: number;
  removedByAge: number;
  posts: HnIndiaJobPost[];
}

export async function fetchIndiaWhoIsHiringPosts(
  locations: IndiaLocation[] = ["All India"],
  targetCount = 40,
  customCity = "",
  postedWithin: PostedWithinFilter = "Any time"
): Promise<HnIndiaHiringThread> {
  const cleanCity = sanitizeCustomCity(customCity);
  const storyData = await fetchAlgoliaJson<AlgoliaSearchResponse<AlgoliaStoryHit>>(
    "/search_by_date?tags=story,author_whoishiring&query=Who%20is%20hiring&hitsPerPage=15"
  );

  const storyHits = Array.isArray(storyData.hits) ? (storyData.hits as AlgoliaStoryHit[]) : [];
  const hiringStories = storyHits
    .filter((hit) => {
      if (typeof hit?.objectID !== "string" || !/^\d+$/.test(hit.objectID)) return false;
      if (typeof hit?.title !== "string") return false;
      return /^ask hn:\s*who is hiring\b/i.test(hit.title.trim());
    })
    .sort((a, b) => {
      const aTime = typeof a.created_at_i === "number" ? a.created_at_i : 0;
      const bTime = typeof b.created_at_i === "number" ? b.created_at_i : 0;
      return bTime - aTime;
    });

  if (hiringStories.length === 0) {
    throw new HnFetchError(
      'We couldn\'t find the latest "Ask HN: Who is hiring?" thread right now. Please try again later.',
      404
    );
  }

  const latest = hiringStories[0];
  const threadId = latest.objectID as string;
  const threadIdNum = Number.parseInt(threadId, 10);
  const threadTitle = (latest.title as string).trim();
  const threadUrl = `https://news.ycombinator.com/item?id=${threadId}`;

  const explicitIndiaPattern =
    /\b(?:india|bangalore|bengaluru|blr|hyderabad|secunderabad|pune|mumbai|navi\s+mumbai|bombay|delhi|new\s+delhi|gurgaon|gurugram|noida|ncr|chennai|madras|kolkata|ahmedabad|jaipur|kochi|indore|chandigarh|coimbatore|mysuru|mysore|thiruvananthapuram|trivandrum|remote[\s-]*(?:in[\s-]*)?india|india[\s-]*remote)\b/i;

  // Scan top-level comments for posts that explicitly mention India, an Indian city, or remote-India.
  const posts: HnIndiaJobPost[] = [];
  const seenIds = new Set<string>();
  const maxPages = 6;
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByAge = 0;

  for (let page = 0; page < maxPages && posts.length < targetCount; page++) {
    const commentData = await fetchAlgoliaJson<AlgoliaSearchResponse<AlgoliaCommentHit>>(
      `/search_by_date?tags=comment,story_${encodeURIComponent(threadId)}&hitsPerPage=200&page=${page}`
    );

    const hits = Array.isArray(commentData.hits) ? (commentData.hits as AlgoliaCommentHit[]) : [];
    if (hits.length === 0) break;

    for (const hit of hits) {
      if (posts.length >= targetCount) break;
      if (typeof hit?.objectID !== "string" || !/^\d+$/.test(hit.objectID)) continue;
      if (seenIds.has(hit.objectID)) continue;
      if (hit.parent_id !== threadIdNum) continue;
      if (typeof hit.comment_text !== "string" || !hit.comment_text.trim()) continue;

      const parsed = parseHnCommentHtml(hit.comment_text);
      if (parsed.text.length < MIN_JOB_POST_LENGTH) continue;
      seenIds.add(hit.objectID);
      rawReturned++;

      if (!explicitIndiaPattern.test(parsed.text)) {
        removedByLocation++;
        continue;
      }

      const firstLine = parsed.text.split("\n")[0] ?? "";
      const location = classifyIndiaLocation(firstLine, parsed.text);
      if (!location.isIndiaEligible || !matchesLocations(location.tags, locations, cleanCity, parsed.text)) {
        removedByLocation++;
        continue;
      }

      const postedAt = normalizePostedAt(hit.created_at);
      if (!matchesPostedWithin(postedAt, postedWithin)) {
        removedByAge++;
        continue;
      }

      posts.push({
        id: hit.objectID,
        author: typeof hit.author === "string" && hit.author.trim() ? hit.author.trim() : "unknown",
        createdAt: postedAt ?? "",
        text: parsed.text,
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        emails: parsed.emails,
        urls: parsed.urls,
        location,
        });
    }

    const nbPages = typeof commentData.nbPages === "number" ? commentData.nbPages : 1;
    if (page + 1 >= nbPages) break;
  }

  return {
    threadId,
    threadTitle,
    threadUrl,
    rawReturned,
    removedByLocation,
    removedByAge,
    posts,
  };
}
