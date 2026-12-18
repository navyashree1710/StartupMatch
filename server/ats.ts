import {
  ALL_COMPANY_BOARDS,
  isValidBoardSlug,
  parseCustomBoardInput,
  type AtsProvider,
  type StartupBoardConfig,
} from "./indianStartups.ts";
import { parseHnCommentHtml } from "./hn.ts";
import {
  getPostedAgeMs,
  matchesPostedWithin,
  normalizePostedAt,
  type PostedWithinFilter,
} from "../src/utils/date.ts";
import {
  isOutsideExperienceRange,
  scoreExperienceAlignment,
  type ExperienceLevel,
} from "../src/utils/experience.ts";
import {
  classifyJobType,
  classifyWorkMode,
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
import type { CompanyType, CompanyTypeFilter } from "../src/types.ts";
import { isSafeExternalUrl } from "../src/utils/validation.ts";

const ATS_FETCH_TIMEOUT_MS = 6_000;
const GREENHOUSE_DETAIL_TIMEOUT_MS = 4_000;
const MAX_GREENHOUSE_DETAIL_FETCHES = 48;
const GREENHOUSE_DETAIL_CONCURRENCY = 16;
const MAX_ATS_JOBS_PER_COMPANY = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface NormalizedAtsJob {
  id: string;
  ats: AtsProvider;
  companyName: string;
  companyType: CompanyType;
  companyWebsite: string | null;
  isCustom: boolean;
  title: string;
  locationLabel: string;
  locationTags: IndiaLocation[];
  workMode: WorkMode;
  jobType: JobType;
  field: JobField | null;
  postedAt: string | null;
  department: string | null;
  applyUrl: string;
  sourceUrl: string;
  text: string;
  emails: string[];
  urls: string[];
  needsGreenhouseDetail?: { slug: string; jobId: number };
}

interface ParsedBoardResult {
  jobs: NormalizedAtsJob[];
  rawReturned: number;
  removedByLocation: number;
  removedByExperience: number;
  removedByAge: number;
}

export interface AtsFetchSummary {
  jobs: NormalizedAtsJob[];
  boardsChecked: number;
  boardsFailed: number;
  rawReturned: number;
  removedByLocation: number;
  removedByExperience: number;
  removedByAge: number;
  totalEligible: number;
  skippedExperienceIds: string[];
  unmatchedCustomBoards: string[];
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = ATS_FETCH_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "StartupMatch-JobBoardFetcher",
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getAtsEndpoint(ats: AtsProvider, slug: string): string {
  const encoded = encodeURIComponent(slug);
  if (ats === "greenhouse") {
    return `https://boards-api.greenhouse.io/v1/boards/${encoded}/jobs`;
  }
  if (ats === "lever") {
    return `https://api.lever.co/v0/postings/${encoded}?mode=json`;
  }
  return `https://api.ashbyhq.com/posting-api/job-board/${encoded}`;
}

interface RawGreenhouseJob {
  id?: unknown;
  title?: unknown;
  absolute_url?: unknown;
  first_published?: unknown;
  updated_at?: unknown;
  location?: { name?: unknown } | null;
  departments?: Array<{ name?: unknown }>;
  content?: unknown;
}

interface RawLeverJob {
  id?: unknown;
  text?: unknown;
  hostedUrl?: unknown;
  applyUrl?: unknown;
  workplaceType?: unknown;
  createdAt?: unknown;
  categories?: {
    location?: unknown;
    team?: unknown;
    department?: unknown;
    commitment?: unknown;
    allLocations?: unknown;
  } | null;
  descriptionPlain?: unknown;
  additionalPlain?: unknown;
  lists?: Array<{ text?: unknown; content?: unknown }>;
}

interface RawAshbyJob {
  id?: unknown;
  title?: unknown;
  location?: unknown;
  secondaryLocations?: Array<{ location?: unknown }>;
  isRemote?: unknown;
  workplaceType?: unknown;
  employmentType?: unknown;
  publishedAt?: unknown;
  department?: unknown;
  departmentName?: unknown;
  team?: unknown;
  teamName?: unknown;
  jobUrl?: unknown;
  applyUrl?: unknown;
  descriptionPlain?: unknown;
  descriptionHtml?: unknown;
}

function parseGreenhousePayload(
  board: StartupBoardConfig,
  payload: unknown,
  locations: IndiaLocation[],
  customCity: string,
  experienceLevel: ExperienceLevel,
  postedWithin: PostedWithinFilter,
  isCustom: boolean
): ParsedBoardResult | null {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { jobs?: unknown }).jobs)) {
    return null;
  }

  const rawJobs = (payload as { jobs: RawGreenhouseJob[] }).jobs;
  const results: NormalizedAtsJob[] = [];
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByExperience = 0;
  let removedByAge = 0;

  for (const job of rawJobs) {
    if (typeof job?.id !== "number" || !Number.isFinite(job.id)) continue;
    const title = typeof job.title === "string" ? job.title.trim() : "";
    const absUrl = typeof job.absolute_url === "string" ? job.absolute_url.trim() : "";
    if (!title || !isSafeExternalUrl(absUrl)) continue;
    rawReturned++;

    const locName = typeof job.location?.name === "string" ? job.location.name.trim() : "";
    const loc = classifyIndiaLocation(locName);
    if (!loc.isIndiaEligible || !matchesLocations(loc.tags, locations, customCity, locName)) {
      removedByLocation++;
      continue;
    }

    if (isOutsideExperienceRange(title, "", experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const postedAt =
      normalizePostedAt(job.first_published) ?? normalizePostedAt(job.updated_at);
    if (!matchesPostedWithin(postedAt, postedWithin)) {
      removedByAge++;
      continue;
    }

    const department =
      Array.isArray(job.departments) && typeof job.departments[0]?.name === "string"
        ? job.departments[0].name.trim()
        : null;

    results.push({
      id: `gh_${board.slug}_${job.id}`,
      ats: "greenhouse",
      companyName: board.name,
      companyType: board.companyType,
      companyWebsite: board.website ?? null,
      isCustom,
      title,
      locationLabel: loc.displayLabel,
      locationTags: loc.tags,
      workMode: classifyWorkMode(locName, "", title, loc.tags.includes("Remote")),
      jobType: classifyJobType(title),
      field: mapSourceCategoryToField("", department ?? "", title),
      postedAt,
      department,
      applyUrl: absUrl,
      sourceUrl: absUrl,
      text: `${board.name} — ${title}\nLocation: ${loc.displayLabel}${department ? `\nDepartment: ${department}` : ""}`,
      emails: [],
      urls: [absUrl],
      needsGreenhouseDetail: { slug: board.slug, jobId: job.id },
    });
  }

  return { jobs: results, rawReturned, removedByLocation, removedByExperience, removedByAge };
}

function parseLeverPayload(
  board: StartupBoardConfig,
  payload: unknown,
  locations: IndiaLocation[],
  customCity: string,
  experienceLevel: ExperienceLevel,
  postedWithin: PostedWithinFilter,
  isCustom: boolean
): ParsedBoardResult | null {
  if (!Array.isArray(payload)) return null;

  const rawJobs = payload as RawLeverJob[];
  const results: NormalizedAtsJob[] = [];
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByExperience = 0;
  let removedByAge = 0;

  for (const job of rawJobs) {
    const id = typeof job?.id === "string" ? job.id.trim() : "";
    const title = typeof job?.text === "string" ? job.text.trim() : "";
    const hostedUrl = typeof job?.hostedUrl === "string" ? job.hostedUrl.trim() : "";
    const applyUrlRaw = typeof job?.applyUrl === "string" ? job.applyUrl.trim() : hostedUrl;
    if (!id || !title || !isSafeExternalUrl(hostedUrl)) continue;
    rawReturned++;

    const locParts: string[] = [];
    if (typeof job.categories?.location === "string" && job.categories.location.trim()) {
      locParts.push(job.categories.location.trim());
    }
    if (Array.isArray(job.categories?.allLocations)) {
      for (const extra of job.categories.allLocations) {
        if (typeof extra === "string" && extra.trim() && !locParts.includes(extra.trim())) {
          locParts.push(extra.trim());
        }
      }
    }
    const rawLoc = locParts.join(" / ");
    const workplace = typeof job.workplaceType === "string" ? job.workplaceType.trim() : "";
    const isRemoteHint = workplace.toLowerCase() === "remote";
    const loc = classifyIndiaLocation(rawLoc, workplace, isRemoteHint);
    if (!loc.isIndiaEligible || !matchesLocations(loc.tags, locations, customCity, rawLoc)) {
      removedByLocation++;
      continue;
    }

    if (isOutsideExperienceRange(title, "", experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const postedAt = normalizePostedAt(job.createdAt);
    if (!matchesPostedWithin(postedAt, postedWithin)) {
      removedByAge++;
      continue;
    }

    const sections: string[] = [
      `${board.name} — ${title}`,
      `Location: ${loc.displayLabel}`,
    ];
    if (typeof job.descriptionPlain === "string" && job.descriptionPlain.trim()) {
      sections.push(job.descriptionPlain.trim());
    }
    if (Array.isArray(job.lists)) {
      for (const list of job.lists.slice(0, 3)) {
        const heading = typeof list.text === "string" ? list.text.trim() : "";
        const bodyHtml = typeof list.content === "string" ? list.content : "";
        if (bodyHtml) {
          const parsedBody = parseHnCommentHtml(bodyHtml);
          sections.push(`${heading ? `${heading}:\n` : ""}${parsedBody.text}`);
        }
      }
    }
    if (typeof job.additionalPlain === "string" && job.additionalPlain.trim()) {
      sections.push(job.additionalPlain.trim());
    }

    const fullText = sections.join("\n\n");
    if (isOutsideExperienceRange(title, fullText, experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const parsedMeta = parseHnCommentHtml(fullText);
    const applyUrl = isSafeExternalUrl(applyUrlRaw) ? applyUrlRaw : hostedUrl;
    const department =
      typeof job.categories?.department === "string" && job.categories.department.trim()
        ? job.categories.department.trim()
        : typeof job.categories?.team === "string" && job.categories.team.trim()
          ? job.categories.team.trim()
          : null;
    const commitment = typeof job.categories?.commitment === "string" ? job.categories.commitment.trim() : "";

    results.push({
      id: `lv_${board.slug}_${id.slice(0, 40)}`,
      ats: "lever",
      companyName: board.name,
      companyType: board.companyType,
      companyWebsite: board.website ?? null,
      isCustom,
      title,
      locationLabel: loc.displayLabel,
      locationTags: loc.tags,
      workMode: classifyWorkMode(rawLoc, workplace, parsedMeta.text, isRemoteHint),
      jobType: classifyJobType(title, parsedMeta.text, commitment, commitment),
      field: mapSourceCategoryToField("", department ?? "", title, parsedMeta.text),
      postedAt,
      department,
      applyUrl,
      sourceUrl: hostedUrl,
      text: parsedMeta.text,
      emails: parsedMeta.emails,
      urls: Array.from(new Set([applyUrl, hostedUrl, ...parsedMeta.urls])),
    });
  }

  return { jobs: results, rawReturned, removedByLocation, removedByExperience, removedByAge };
}

function parseAshbyPayload(
  board: StartupBoardConfig,
  payload: unknown,
  locations: IndiaLocation[],
  customCity: string,
  experienceLevel: ExperienceLevel,
  postedWithin: PostedWithinFilter,
  isCustom: boolean
): ParsedBoardResult | null {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { jobs?: unknown }).jobs)) {
    return null;
  }

  const rawJobs = (payload as { jobs: RawAshbyJob[] }).jobs;
  const results: NormalizedAtsJob[] = [];
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByExperience = 0;
  let removedByAge = 0;

  for (const job of rawJobs) {
    const id = typeof job?.id === "string" ? job.id.trim() : "";
    const title = typeof job?.title === "string" ? job.title.trim() : "";
    const jobUrl = typeof job?.jobUrl === "string" ? job.jobUrl.trim() : "";
    const applyUrlRaw = typeof job?.applyUrl === "string" ? job.applyUrl.trim() : jobUrl;
    if (!id || !title || !isSafeExternalUrl(jobUrl)) continue;
    rawReturned++;

    const locParts: string[] = [];
    if (typeof job.location === "string" && job.location.trim()) {
      locParts.push(job.location.trim());
    }
    if (Array.isArray(job.secondaryLocations)) {
      for (const sec of job.secondaryLocations) {
        if (typeof sec?.location === "string" && sec.location.trim()) {
          locParts.push(sec.location.trim());
        }
      }
    }
    const rawLoc = locParts.join(" / ");
    const workplace = typeof job.workplaceType === "string" ? job.workplaceType.trim() : "";
    const isRemoteHint = Boolean(job.isRemote) || workplace.toLowerCase() === "remote";
    const loc = classifyIndiaLocation(rawLoc, workplace, isRemoteHint);
    if (!loc.isIndiaEligible || !matchesLocations(loc.tags, locations, customCity, rawLoc)) {
      removedByLocation++;
      continue;
    }

    if (isOutsideExperienceRange(title, "", experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const postedAt = normalizePostedAt(job.publishedAt);
    if (!matchesPostedWithin(postedAt, postedWithin)) {
      removedByAge++;
      continue;
    }

    const rawDesc =
      typeof job.descriptionPlain === "string" && job.descriptionPlain.trim()
        ? job.descriptionPlain.trim()
        : typeof job.descriptionHtml === "string"
          ? parseHnCommentHtml(job.descriptionHtml).text
          : "";

    const fullText = `${board.name} — ${title}\nLocation: ${loc.displayLabel}\n\n${rawDesc}`.trim();
    if (isOutsideExperienceRange(title, fullText, experienceLevel)) {
      removedByExperience++;
      continue;
    }

    const parsedMeta = parseHnCommentHtml(fullText);
    const applyUrl = isSafeExternalUrl(applyUrlRaw) ? applyUrlRaw : jobUrl;
    const department =
      typeof job.department === "string" && job.department.trim()
        ? job.department.trim()
        : typeof job.departmentName === "string" && job.departmentName.trim()
          ? job.departmentName.trim()
          : typeof job.team === "string" && job.team.trim()
            ? job.team.trim()
            : typeof job.teamName === "string" && job.teamName.trim()
              ? job.teamName.trim()
              : null;
    const employmentType = typeof job.employmentType === "string" ? job.employmentType.trim() : "";

    results.push({
      id: `ab_${board.slug}_${id.slice(0, 40)}`,
      ats: "ashby",
      companyName: board.name,
      companyType: board.companyType,
      companyWebsite: board.website ?? null,
      isCustom,
      title,
      locationLabel: loc.displayLabel,
      locationTags: loc.tags,
      workMode: classifyWorkMode(rawLoc, workplace, parsedMeta.text, isRemoteHint),
      jobType: classifyJobType(title, parsedMeta.text, employmentType, employmentType),
      field: mapSourceCategoryToField("", department ?? "", title, parsedMeta.text),
      postedAt,
      department,
      applyUrl,
      sourceUrl: jobUrl,
      text: parsedMeta.text,
      emails: parsedMeta.emails,
      urls: Array.from(new Set([applyUrl, jobUrl, ...parsedMeta.urls])),
    });
  }

  return { jobs: results, rawReturned, removedByLocation, removedByExperience, removedByAge };
}

async function fetchSingleBoard(
  board: StartupBoardConfig,
  locations: IndiaLocation[],
  customCity: string,
  experienceLevel: ExperienceLevel,
  postedWithin: PostedWithinFilter,
  isCustom: boolean
): Promise<ParsedBoardResult | null> {
  if (!isValidBoardSlug(board.slug)) return null;
  const payload = await fetchJsonWithTimeout(getAtsEndpoint(board.ats, board.slug));
  if (!payload) return null;

  if (board.ats === "greenhouse") {
    return parseGreenhousePayload(
      board,
      payload,
      locations,
      customCity,
      experienceLevel,
      postedWithin,
      isCustom
    );
  }
  if (board.ats === "lever") {
    return parseLeverPayload(
      board,
      payload,
      locations,
      customCity,
      experienceLevel,
      postedWithin,
      isCustom
    );
  }
  return parseAshbyPayload(
    board,
    payload,
    locations,
    customCity,
    experienceLevel,
    postedWithin,
    isCustom
  );
}

interface CompiledToken {
  token: string;
  regex: RegExp | null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileRelevanceTokens(keywords: string[]): CompiledToken[] {
  const stopWords = new Set([
    "and", "the", "for", "with", "from", "into", "that", "this", "web", "app", "apps",
    "role", "roles", "team", "work", "using", "build", "building", "tools", "tool",
  ]);
  const tokens = new Set<string>();
  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    for (const part of lower.split(/[^a-z0-9+#.]+/)) {
      if (part.length >= 2 && !stopWords.has(part)) {
        tokens.add(part);
      }
    }
    if (/(?:full[\s-]?stack|fullstack|back[\s-]?end|front[\s-]?end|software\s+engineer)/i.test(lower)) {
      tokens.add("sde");
      tokens.add("swe");
    }
  }
  return Array.from(tokens)
    .slice(0, 28)
    .map((token) => ({
      token,
      regex:
        /^[a-z0-9]+$/.test(token) && token.length <= 4
          ? new RegExp(`\\b${escapeRegex(token)}\\b`, "i")
          : null,
    }));
}

function matchesToken(text: string, compiled: CompiledToken): boolean {
  return compiled.regex ? compiled.regex.test(text) : text.includes(compiled.token);
}

function scoreJob(
  job: NormalizedAtsJob,
  tokens: CompiledToken[],
  experienceLevel: ExperienceLevel
): number {
  const titleLower = job.title.toLowerCase();
  const deptLower = (job.department ?? "").toLowerCase();
  const bodyLower = job.text.slice(0, 1_000).toLowerCase();

  let titleHits = 0;
  let bodyHits = 0;

  for (const compiled of tokens) {
    if (matchesToken(titleLower, compiled)) {
      titleHits++;
    } else if (matchesToken(deptLower, compiled)) {
      bodyHits += 2;
    } else if (matchesToken(bodyLower, compiled)) {
      bodyHits++;
    }
  }

  let score = titleHits * 12 + Math.min(bodyHits, 10) * 3;
  const isRoleRelevant = titleHits > 0 || bodyHits >= 3;

  if (isRoleRelevant) {
    score += scoreExperienceAlignment(job.title, job.text, experienceLevel);
  }
  if (job.isCustom) {
    score += isRoleRelevant ? 10 : 2;
  }
  if (job.needsGreenhouseDetail && titleHits > 0) {
    score += 4;
  }

  if (isRoleRelevant && job.postedAt) {
    const ageMs = getPostedAgeMs(job.postedAt);
    if (ageMs !== null) {
      if (ageMs <= 2 * DAY_MS) score += 10;
      else if (ageMs <= 7 * DAY_MS) score += 7;
      else if (ageMs <= 30 * DAY_MS) score += 4;
    }
  }

  return score;
}

function selectWithPerCompanyCaps(
  items: Array<{ job: NormalizedAtsJob; score: number }>,
  limit: number,
  caps: number[],
  selectedIds: Set<string>,
  perCompanyCount: Map<string, number>,
  out: NormalizedAtsJob[]
): void {
  for (const cap of caps) {
    for (const { job } of items) {
      if (out.length >= limit) return;
      if (selectedIds.has(job.id)) continue;
      const count = perCompanyCount.get(job.companyName) ?? 0;
      if (count >= cap) continue;
      perCompanyCount.set(job.companyName, count + 1);
      selectedIds.add(job.id);
      out.push(job);
    }
  }
}

async function enrichGreenhouseJobDetails(jobs: NormalizedAtsJob[]): Promise<void> {
  const toFetch = jobs
    .filter((job) => job.needsGreenhouseDetail)
    .slice(0, MAX_GREENHOUSE_DETAIL_FETCHES);

  for (let i = 0; i < toFetch.length; i += GREENHOUSE_DETAIL_CONCURRENCY) {
    const chunk = toFetch.slice(i, i + GREENHOUSE_DETAIL_CONCURRENCY);
    await Promise.all(
      chunk.map(async (job) => {
        const detail = job.needsGreenhouseDetail;
        if (!detail || !isValidBoardSlug(detail.slug)) return;
        const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(detail.slug)}/jobs/${detail.jobId}`;
        const data = await fetchJsonWithTimeout<RawGreenhouseJob>(url, GREENHOUSE_DETAIL_TIMEOUT_MS);
        delete job.needsGreenhouseDetail;
        if (!data || typeof data.content !== "string") return;

        // Greenhouse double-encodes HTML entities inside `content`.
        const once = parseHnCommentHtml(data.content);
        const twice =
          once.text.includes("<p") || once.text.includes("<div") || once.text.includes("<li")
            ? parseHnCommentHtml(once.text)
            : once;

        const fullText = `${job.companyName} — ${job.title}\nLocation: ${job.locationLabel}\n\n${twice.text}`.trim();
        job.text = fullText.slice(0, 1_800);
        job.emails = Array.from(new Set([...once.emails, ...twice.emails]));
        job.urls = Array.from(new Set([job.applyUrl, ...once.urls, ...twice.urls]));
        job.workMode = classifyWorkMode(job.locationLabel, "", twice.text, job.locationTags.includes("Remote"));
        job.jobType = classifyJobType(job.title, twice.text);
        if (!job.field) {
          job.field = mapSourceCategoryToField("", job.department ?? "", job.title, twice.text);
        }
        if (!job.postedAt) {
          job.postedAt = normalizePostedAt(data.first_published) ?? normalizePostedAt(data.updated_at);
        }
      })
    );
  }
}

export async function fetchIndiaAtsJobs(params: {
  locations: IndiaLocation[];
  customCity?: string;
  experienceLevel: ExperienceLevel;
  postedWithin?: PostedWithinFilter;
  customBoardsInput: string;
  profileKeywords: string[];
  maxResults?: number;
  excludeIds?: Set<string>;
  companyTypeFilter?: CompanyTypeFilter;
}): Promise<AtsFetchSummary> {
  const maxResults = params.maxResults ?? 100;
  const excludeIds = params.excludeIds ?? new Set<string>();
  const companyTypeFilter = params.companyTypeFilter ?? "All";
  const customCity = sanitizeCustomCity(params.customCity);
  const postedWithin: PostedWithinFilter = params.postedWithin ?? "Any time";
  const tokens = compileRelevanceTokens(params.profileKeywords);

  const starterBoards = ALL_COMPANY_BOARDS.filter((board) => {
    if (companyTypeFilter === "Startups") return board.companyType === "startup";
    if (companyTypeFilter === "Established companies") return board.companyType === "large";
    return true;
  });

  const starterKeys = new Set(
    ALL_COMPANY_BOARDS.map((b) => `${b.ats}:${b.slug.toLowerCase()}`)
  );
  const starterNames = new Set(
    ALL_COMPANY_BOARDS.map((b) => b.name.toLowerCase().replace(/[^a-z0-9]/g, ""))
  );

  const customEntries = parseCustomBoardInput(params.customBoardsInput);
  const unmatchedCustomBoards: string[] = [];

  const starterPromise = Promise.all(
    starterBoards.map(async (board) => ({
      board,
      parsed: await fetchSingleBoard(
        board,
        params.locations,
        customCity,
        params.experienceLevel,
        postedWithin,
        false
      ),
    }))
  );

  const customPromise = Promise.all(
    customEntries.map(async (entry) => {
      const compactName = entry.displayName.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (
        (entry.ats &&
          entry.candidateSlugs.some((s) => starterKeys.has(`${entry.ats}:${s.toLowerCase()}`))) ||
        (!entry.ats && starterNames.has(compactName))
      ) {
        return null;
      }

      const providers: AtsProvider[] = entry.ats ? [entry.ats] : ["ashby", "lever", "greenhouse"];
      const probes: StartupBoardConfig[] = [];
      for (const ats of providers) {
        for (const slug of entry.candidateSlugs) {
          probes.push({ name: entry.displayName, ats, slug, companyType: "startup" });
        }
      }

      const settled = await Promise.all(
        probes.map(async (board) => ({
          board,
          parsed: await fetchSingleBoard(
            board,
            params.locations,
            customCity,
            params.experienceLevel,
            postedWithin,
            true
          ),
        }))
      );

      const hit = settled.find((item) => item.parsed !== null);
      if (!hit) {
        unmatchedCustomBoards.push(entry.raw);
        return null;
      }

      return { board: hit.board, parsed: hit.parsed };
    })
  );

  const [starterResults, customResults] = await Promise.all([starterPromise, customPromise]);

  let boardsChecked = 0;
  let boardsFailed = 0;
  let rawReturned = 0;
  let removedByLocation = 0;
  let removedByExperience = 0;
  let removedByAge = 0;
  const scored: Array<{ job: NormalizedAtsJob; score: number }> = [];

  for (const row of starterResults) {
    if (row.parsed === null) {
      boardsFailed++;
    }
  }

  for (const row of [...customResults, ...starterResults]) {
    if (!row || row.parsed === null) continue;
    boardsChecked++;
    rawReturned += row.parsed.rawReturned;
    removedByLocation += row.parsed.removedByLocation;
    removedByExperience += row.parsed.removedByExperience;
    removedByAge += row.parsed.removedByAge;
    for (const job of row.parsed.jobs) {
      if (excludeIds.has(job.id)) continue;
      scored.push({
        job,
        score: scoreJob(job, tokens, params.experienceLevel),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const targetShortlist = maxResults + 20;
  const selected: NormalizedAtsJob[] = [];
  const selectedIds = new Set<string>();
  const perCompanyCount = new Map<string, number>();

  if (companyTypeFilter === "All") {
    const startupItems = scored.filter((item) => item.job.companyType === "startup" && item.score >= 12);
    const largeItems = scored.filter((item) => item.job.companyType === "large" && item.score >= 12);
    const halfQuota = Math.floor(targetShortlist * 0.45);
    selectWithPerCompanyCaps(startupItems, halfQuota, [2, 3, MAX_ATS_JOBS_PER_COMPANY], selectedIds, perCompanyCount, selected);
    selectWithPerCompanyCaps(largeItems, selected.length + halfQuota, [2, 3, MAX_ATS_JOBS_PER_COMPANY], selectedIds, perCompanyCount, selected);
  }

  selectWithPerCompanyCaps(
    scored,
    targetShortlist,
    [2, 3, MAX_ATS_JOBS_PER_COMPANY],
    selectedIds,
    perCompanyCount,
    selected
  );

  await enrichGreenhouseJobDetails(selected);

  const skippedExperienceIds: string[] = [];
  const filtered: NormalizedAtsJob[] = [];
  for (const job of selected) {
    if (isOutsideExperienceRange(job.title, job.text, params.experienceLevel)) {
      skippedExperienceIds.push(job.id);
      continue;
    }
    filtered.push(job);
    if (filtered.length >= maxResults) break;
  }

  return {
    jobs: filtered,
    boardsChecked,
    boardsFailed,
    rawReturned,
    removedByLocation,
    removedByExperience: removedByExperience + skippedExperienceIds.length,
    removedByAge,
    totalEligible: scored.length,
    skippedExperienceIds,
    unmatchedCustomBoards,
  };
}
