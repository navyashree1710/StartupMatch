import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { extractResumeText, MAX_RESUME_BYTES, ResumeParseError } from "./server/resume.ts";
import { fetchPublicGithubRepos, GithubFetchError } from "./server/github.ts";
import {
  draftConnectionNote,
  draftOutreachEmail,
  findHiringContactWithGrounding,
  GeminiSummaryError,
  generateProfileSummary,
  rankJobsInBatches,
  searchCompanyJobsWithGrounding,
  searchIndiaJobsWithGrounding,
  shortenOutreachEmail,
} from "./server/gemini.ts";
import type { CandidateJob, RawMatchedCandidate } from "./server/gemini.ts";
import { fetchIndiaAtsJobs } from "./server/ats.ts";
import { fetchAdzunaIndiaJobs, isAdzunaConfigured } from "./server/adzuna.ts";
import {
  deriveCompanyWebsiteFromUrls,
  findCompanyContactOnWebsite,
  getCachedCompanyContact,
  setCachedCompanyContact,
} from "./server/contact.ts";
import { fetchIndiaWhoIsHiringPosts, HnFetchError } from "./server/hn.ts";
import { isKnownLargeCompany } from "./server/indianStartups.ts";
import { getPostedAgeMs, normalizePostedAt } from "./src/utils/date.ts";
import {
  inferExperienceLevelFromText,
  isExperienceLevel,
  scoreExperienceAlignment,
  type ExperienceLevel,
} from "./src/utils/experience.ts";
import { classifyJobType, classifyWorkMode, inferProfileFields, type JobField } from "./src/utils/jobMeta.ts";
import { normalizeSelectedLocations, sanitizeCustomCity } from "./src/utils/location.ts";
import {
  isSafeExternalUrl,
  isValidEmail,
  normalizeCompanyDedupeKey,
  normalizeCompanyKey,
  normalizeLinkedinUrl,
  normalizeTitleDedupeKey,
  normalizeUrlDedupeKey,
  parseGithubUsername,
} from "./src/utils/validation.ts";
import {
  COMPANY_TYPE_FILTERS,
  type BuiltProfile,
  type CompanySearchResponse,
  type CompanyTypeFilter,
  type ConnectionNoteResponse,
  type ContactLookupResponse,
  type ContactPerson,
  type GithubRepo,
  type MatchSearchResult,
  type ProfileSummary,
  type SearchDiagnostics,
  type SearchProgressEvent,
  type SourceDiagnostic,
  type StartupMatchItem,
} from "./src/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 4096,
  },
});

function sanitizeDisplayFileName(rawName: string): string {
  const base = path.basename(rawName || "resume");
  return base.replace(/[\r\n\t\u0000]/g, "").slice(0, 160) || "resume";
}

function handleSingleResumeUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single("resume")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: "Resume file is too large. Please upload a file smaller than 5 MB." });
        return;
      }
      res.status(400).json({ error: "There was a problem reading the uploaded file. Please try again." });
      return;
    }

    res.status(400).json({ error: "Unable to accept the uploaded file. Please upload a PDF or DOCX resume." });
  });
}

function boundedString(value: unknown, maxLen: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

function isCompanyTypeFilter(value: unknown): value is CompanyTypeFilter {
  return typeof value === "string" && (COMPANY_TYPE_FILTERS as readonly string[]).includes(value);
}

function parseProfilePayload(raw: unknown): ProfileSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const overview = boundedString(obj.overview, 2_000);
  if (!overview) return null;

  const topSkills = Array.isArray(obj.topSkills)
    ? obj.topSkills
        .map((s) => boundedString(s, 80))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const projectTypes = Array.isArray(obj.projectTypes)
    ? obj.projectTypes
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => ({
          category: boundedString(p.category, 120),
          summary: boundedString(p.summary, 600),
        }))
        .filter((p) => p.category && p.summary)
        .slice(0, 10)
    : [];

  const startupRoles = Array.isArray(obj.startupRoles)
    ? obj.startupRoles
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .map((r) => ({
          title: boundedString(r.title, 120),
          stageFit: boundedString(r.stageFit, 80),
          reason: boundedString(r.reason, 600),
        }))
        .filter((r) => r.title)
        .slice(0, 8)
    : [];

  const yearsOfExperience = boundedString(obj.yearsOfExperience, 80);
  const experienceNote = boundedString(obj.experienceNote, 160);
  const experienceLevel: ExperienceLevel = isExperienceLevel(obj.experienceLevel)
    ? obj.experienceLevel
    : inferExperienceLevelFromText(yearsOfExperience, experienceNote);

  return {
    candidateName: boundedString(obj.candidateName, 120),
    headline: boundedString(obj.headline, 300),
    overview,
    yearsOfExperience,
    experienceLevel,
    experienceNote,
    topSkills,
    projectTypes,
    startupRoles,
  };
}

function parseRepositoriesPayload(
  raw: unknown
): Pick<GithubRepo, "name" | "description" | "language" | "stars" | "isFork">[] {
  if (!Array.isArray(raw)) return [];
  const repos: Pick<GithubRepo, "name" | "description" | "language" | "stars" | "isFork">[] = [];
  for (const item of raw) {
    if (repos.length >= 20) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = boundedString(obj.name, 120);
    if (!name) continue;
    const description = boundedString(obj.description, 300);
    const language = boundedString(obj.language, 60);
    repos.push({
      name,
      description: description || null,
      language: language || null,
      stars: typeof obj.stars === "number" && Number.isFinite(obj.stars) ? Math.max(0, Math.floor(obj.stars)) : 0,
      isFork: Boolean(obj.isFork),
    });
  }
  return repos;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function scoreCandidateForPool(
  job: CandidateJob,
  profileKeywords: string[],
  experienceLevel: ExperienceLevel
): number {
  const titleLower = job.title.toLowerCase();
  const bodyLower = job.text.slice(0, 1_000).toLowerCase();
  let titleHits = 0;
  let bodyHits = 0;

  for (const rawKw of profileKeywords.slice(0, 24)) {
    for (const part of rawKw.toLowerCase().split(/[^a-z0-9+#.]+/)) {
      if (part.length < 3) continue;
      if (titleLower.includes(part)) titleHits++;
      else if (bodyLower.includes(part)) bodyHits++;
    }
  }

  let score =
    Math.min(titleHits, 6) * 12 +
    Math.min(bodyHits, 10) * 3 +
    scoreExperienceAlignment(job.title, job.text, experienceLevel);

  if (job.postedAt) {
    const ageMs = getPostedAgeMs(job.postedAt);
    if (ageMs !== null) {
      if (ageMs <= 2 * DAY_MS) score += 10;
      else if (ageMs <= 7 * DAY_MS) score += 7;
      else if (ageMs <= 30 * DAY_MS) score += 4;
    }
  }

  return score;
}

function selectBalancedPool(
  dedupedPool: CandidateJob[],
  profileKeywords: string[],
  experienceLevel: ExperienceLevel,
  poolLimit: number,
  isLoadMore: boolean,
  includeOutsideBackground = false,
  primaryFields: JobField[] = []
): CandidateJob[] {
  if (dedupedPool.length <= poolLimit) {
    return dedupedPool;
  }

  const scored = dedupedPool
    .map((job) => ({ job, score: scoreCandidateForPool(job, profileKeywords, experienceLevel) }))
    .sort((a, b) => b.score - a.score);

  const selected: CandidateJob[] = [];
  const selectedIds = new Set<string>();
  const perCompany = new Map<string, number>();

  const takeFrom = (
    items: Array<{ job: CandidateJob; score: number }>,
    quota: number,
    maxPerCompany: number
  ) => {
    let added = 0;
    for (const { job } of items) {
      if (selected.length >= poolLimit || added >= quota) break;
      if (selectedIds.has(job.id)) continue;
      const key = normalizeCompanyKey(job.companyName);
      if (key && (perCompany.get(key) ?? 0) >= maxPerCompany) continue;
      selectedIds.add(job.id);
      if (key) perCompany.set(key, (perCompany.get(key) ?? 0) + 1);
      selected.push(job);
      added++;
    }
  };

  if (includeOutsideBackground && primaryFields.length > 0) {
    const primarySet = new Set<JobField>(primaryFields);
    const crossFieldItems = scored.filter(
      (s) => s.job.field !== null && !primarySet.has(s.job.field)
    );
    takeFrom(crossFieldItems, isLoadMore ? 14 : 22, 2);
  }

  const adzunaItems = scored.filter((s) => s.job.source === "adzuna");
  const atsItems = scored.filter(
    (s) => s.job.source === "greenhouse" || s.job.source === "lever" || s.job.source === "ashby"
  );
  const searchAndHnItems = scored.filter(
    (s) =>
      s.job.source === "google_search" ||
      s.job.source === "company_careers" ||
      s.job.source === "hacker_news"
  );

  // Give Adzuna India and ATS balanced representation so listings across employer types aren't crowded out.
  takeFrom(searchAndHnItems, isLoadMore ? 10 : 15, 3);
  takeFrom(adzunaItems, isLoadMore ? 35 : 50, 3);
  takeFrom(atsItems, isLoadMore ? 25 : 35, 3);
  // Fill remaining slots from the highest-scoring leftovers across all sources.
  takeFrom(scored, poolLimit - selected.length, 6);

  return selected;
}

function toStartupMatchItem(item: RawMatchedCandidate): StartupMatchItem {
  const companyWebsite =
    item.job.companyWebsite ?? deriveCompanyWebsiteFromUrls(item.job.urls);
  let contactEmail = item.postContactEmail;
  let contactSource: StartupMatchItem["contactSource"] = contactEmail ? "post" : null;
  let contactPerson: ContactPerson | null = null;
  let contactPeople: ContactPerson[] = [];
  let contactChecked = Boolean(contactEmail && !companyWebsite);

  const cached = getCachedCompanyContact(normalizeCompanyKey(item.companyName));
  if (cached) {
    if (!contactEmail && cached.contactEmail) {
      contactEmail = cached.contactEmail;
      contactSource = cached.contactSource;
    }
    if (cached.contactPeople.length > 0) {
      contactPeople = cached.contactPeople;
      contactPerson = cached.contactPeople[0];
    } else if (cached.contactPerson) {
      contactPerson = cached.contactPerson;
      contactPeople = [cached.contactPerson];
    }
    if (!contactChecked) {
      contactChecked = true;
    }
  }

  return {
    postId: item.job.id,
    companyName: item.companyName,
    companyType: item.companyType,
    companyWebsite,
    role: item.role,
    location: item.location,
    locationTags: item.job.locationTags,
    workMode: item.workMode,
    jobType: item.jobType,
    field: item.field,
    outsideBackground: item.outsideBackground,
    transferableFitReason: item.transferableFitReason,
    experienceAsked: item.experienceAsked,
    minExperienceYears: item.minExperienceYears,
    maxExperienceYears: item.maxExperienceYears,
    roleLevel: item.roleLevel,
    matchScore: item.fitScore,
    basicRanking: item.basicRanking,
    postedAt: item.postedAt,
    oneLineWhy: item.oneLineWhy,
    whyYouFit: item.whyYouFit,
    gaps: item.gaps,
    contactEmail,
    contactSource,
    contactPerson,
    contactPeople,
    contactChecked,
    applyUrl: item.applyUrl,
    source: item.job.source,
    sourceLabel: item.job.sourceLabel,
    sourceUrl: item.job.sourceUrl,
    postText: item.job.text,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const jsonParser = express.json({ limit: "256kb" });

  // Prevent browsers and proxies from caching session-only resume/profile responses.
  app.use("/api", (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Pragma", "no-cache");
    next();
  });

  app.post("/api/profile/build", handleSingleResumeUpload, async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "Please upload your resume as a PDF or DOCX file." });
        return;
      }

      const rawGithubUrl = typeof req.body?.githubUrl === "string" ? req.body.githubUrl : "";
      const rawLinkedinUrl = typeof req.body?.linkedinUrl === "string" ? req.body.linkedinUrl : "";

      const githubParsed = parseGithubUsername(rawGithubUrl);
      if (githubParsed.error) {
        res.status(400).json({ error: githubParsed.error });
        return;
      }

      // LinkedIn URL is validated for safety and kept only for the email signature — never fetched.
      const linkedinParsed = normalizeLinkedinUrl(rawLinkedinUrl);
      if (linkedinParsed.error) {
        res.status(400).json({ error: linkedinParsed.error });
        return;
      }

      const [resumeText, repositories] = await Promise.all([
        extractResumeText(file.buffer, file.originalname, file.mimetype),
        githubParsed.username
          ? fetchPublicGithubRepos(githubParsed.username)
          : Promise.resolve<GithubRepo[]>([]),
      ]);

      const summary = await generateProfileSummary(
        resumeText,
        githubParsed.username ?? "",
        repositories
      );
      const totalStars = repositories.reduce((sum, repo) => sum + repo.stars, 0);

      const profile: BuiltProfile = {
        githubUsername: githubParsed.username,
        githubUrl: githubParsed.normalizedUrl,
        linkedinUrl: linkedinParsed.url,
        resumeFileName: sanitizeDisplayFileName(file.originalname),
        builtAt: new Date().toISOString(),
        totalPublicRepos: repositories.length,
        totalStars,
        summary,
        repositories,
      };

      res.json(profile);
    } catch (err) {
      if (
        err instanceof ResumeParseError ||
        err instanceof GithubFetchError ||
        err instanceof GeminiSummaryError
      ) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }

      res.status(500).json({
        error: "An unexpected error occurred while building your profile. Please try again.",
      });
    }
  });

  app.post("/api/matches/find", jsonParser, async (req: Request, res: Response) => {
    const wantsStream = req.query.stream === "1";
    let streamStarted = false;

    const writeStreamLine = (payload: unknown) => {
      if (!wantsStream || res.writableEnded) return;
      if (!streamStarted) {
        streamStarted = true;
        res.status(200);
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, max-age=0, no-transform");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();
      }
      res.write(`${JSON.stringify(payload)}\n`);
    };

    const emitProgress = (step: number, totalSteps: number, message: string, percent: number) => {
      const event: SearchProgressEvent = {
        type: "progress",
        step,
        totalSteps,
        message,
        percent: Math.max(0, Math.min(100, Math.round(percent))),
      };
      writeStreamLine(event);
    };

    const sendError = (statusCode: number, message: string) => {
      if (wantsStream && streamStarted) {
        writeStreamLine({ type: "error", error: message, statusCode });
        res.end();
        return;
      }
      res.status(statusCode).json({ error: message });
    };

    try {
      const body = req.body as Record<string, unknown> | undefined;
      const summary = parseProfilePayload(body?.summary);
      if (!summary) {
        sendError(400, "Please build your profile before searching for matches.");
        return;
      }

      const githubUsername = boundedString(body?.githubUsername, 60);
      const profileBuiltAt = boundedString(body?.profileBuiltAt, 60) || new Date().toISOString();
      const repositories = parseRepositoriesPayload(body?.repositories);
      const locations = normalizeSelectedLocations(body?.locations, body?.locationFilter);
      const customCity = sanitizeCustomCity(body?.customCity);
      const experienceLevel: ExperienceLevel = isExperienceLevel(body?.experienceLevel)
        ? body.experienceLevel
        : summary.experienceLevel;
      const companyTypeFilter: CompanyTypeFilter = isCompanyTypeFilter(body?.companyTypeFilter)
        ? body.companyTypeFilter
        : "All";
      const includeOutsideBackground = Boolean(body?.includeOutsideBackground);
      const customBoardsInput = boundedString(body?.customBoards, 500);
      const isLoadMore = Boolean(body?.isLoadMore);

      const excludeIds = new Set<string>();
      if (Array.isArray(body?.excludeIds)) {
        for (const rawId of body.excludeIds.slice(0, 800)) {
          const clean = boundedString(rawId, 120);
          if (clean) excludeIds.add(clean);
        }
      }

      const existingCompanyCounts = new Map<string, number>();
      if (body?.existingCompanyCounts && typeof body.existingCompanyCounts === "object") {
        for (const [key, val] of Object.entries(body.existingCompanyCounts as Record<string, unknown>).slice(0, 250)) {
          const cleanKey = normalizeCompanyKey(key);
          if (cleanKey && typeof val === "number" && Number.isFinite(val) && val > 0) {
            existingCompanyCounts.set(cleanKey, Math.min(10, Math.floor(val)));
          }
        }
      }

      const profileKeywords = [
        ...summary.topSkills,
        ...summary.startupRoles.map((r) => r.title),
        ...summary.projectTypes.map((p) => p.category),
      ];

      emitProgress(
        1,
        4,
        isLoadMore
          ? "Checking more openings from company boards and Adzuna India..."
          : "Scanning public company boards, Adzuna India, Hacker News, and public search...",
        12
      );

      const atsMaxResults = isLoadMore ? 80 : 120;
      const poolLimit = isLoadMore ? 60 : 90; // 6 batches of 15 initially, 4 batches on Load more.

      const [atsSettled, adzunaSettled, groundedSettled, hnSettled] = await Promise.allSettled([
        fetchIndiaAtsJobs({
          locations,
          customCity,
          experienceLevel,
          postedWithin: "Any time",
          customBoardsInput,
          profileKeywords,
          maxResults: atsMaxResults,
          excludeIds,
          companyTypeFilter,
        }),
        fetchAdzunaIndiaJobs({
          summary,
          locations,
          customCity,
          experienceLevel,
          includeOutsideBackground,
          excludeIds,
        }),
        isLoadMore
          ? Promise.resolve({
              jobs: [] as CandidateJob[],
              rawReturned: 0,
              removedByLocation: 0,
              removedByExperience: 0,
              removedByAge: 0,
              error: null,
              warning: null,
              quotaLimited: false,
            })
          : searchIndiaJobsWithGrounding(
              summary,
              locations,
              customCity,
              experienceLevel,
              "Any time",
              companyTypeFilter,
              includeOutsideBackground
            ),
        isLoadMore || companyTypeFilter === "Established companies"
          ? Promise.resolve({
              threadId: "",
              threadTitle: "",
              threadUrl: "",
              rawReturned: 0,
              removedByLocation: 0,
              removedByAge: 0,
              posts: [],
            })
          : fetchIndiaWhoIsHiringPosts(locations, 40, customCity, "Any time"),
      ]);

      const sourceWarnings: string[] = [];
      let atsJobs: CandidateJob[] = [];
      let atsBoardsChecked = 0;
      let atsBoardsFailed = 0;
      let atsTotalEligible = 0;
      let atsRawReturned = 0;
      let atsRemovedLocation = 0;
      let atsRemovedExperience = 0;
      let atsRemovedAge = 0;
      let skippedExperienceIds: string[] = [];
      let unmatchedCustomBoards: string[] = [];
      let atsError: string | null = null;

      if (atsSettled.status === "fulfilled") {
        atsBoardsChecked = atsSettled.value.boardsChecked;
        atsBoardsFailed = atsSettled.value.boardsFailed;
        atsTotalEligible = atsSettled.value.totalEligible;
        atsRawReturned = atsSettled.value.rawReturned;
        atsRemovedLocation = atsSettled.value.removedByLocation;
        atsRemovedExperience = atsSettled.value.removedByExperience;
        atsRemovedAge = atsSettled.value.removedByAge;
        skippedExperienceIds = atsSettled.value.skippedExperienceIds;
        unmatchedCustomBoards = atsSettled.value.unmatchedCustomBoards;
        if (atsBoardsFailed > 0) {
          atsError = `${atsBoardsFailed} ${atsBoardsFailed === 1 ? "board" : "boards"} did not respond; checked ${atsBoardsChecked} others.`;
        }
        atsJobs = atsSettled.value.jobs.map((job) => ({
          id: job.id,
          source: job.ats,
          sourceLabel:
            job.ats === "greenhouse" ? "Greenhouse" : job.ats === "lever" ? "Lever" : "Ashby",
          companyName: job.companyName,
          companyType: job.companyType,
          companyTypeAuthoritative: !job.isCustom,
          companyWebsite: job.companyWebsite,
          title: job.title,
          locationLabel: job.locationLabel,
          locationTags: job.locationTags,
          workMode: job.workMode,
          jobType: job.jobType,
          field: job.field,
          sourceCategory: job.department ?? "",
          postedAt: job.postedAt,
          sourceUrl: job.sourceUrl,
          applyUrl: job.applyUrl,
          text: job.text,
          emails: job.emails,
          urls: job.urls,
        }));
      } else {
        atsError =
          atsSettled.reason instanceof Error && atsSettled.reason.message
            ? atsSettled.reason.message
            : "Could not reach the public company job boards right now.";
        sourceWarnings.push("Could not reach the public company job boards right now.");
      }

      let adzunaJobs: CandidateJob[] = [];
      let adzunaConfigured = isAdzunaConfigured();
      let adzunaRawReturned = 0;
      let adzunaRemovedLocation = 0;
      let adzunaRemovedExperience = 0;
      let adzunaRemovedDuplicates = 0;
      let adzunaQueriesRun: string[] = [];
      let adzunaPagesFetched = 0;
      let adzunaRateLimited = false;
      let adzunaError: string | null = null;

      if (adzunaSettled.status === "fulfilled") {
        const az = adzunaSettled.value;
        adzunaConfigured = az.configured;
        adzunaRawReturned = az.rawReturned;
        adzunaRemovedLocation = az.removedByLocation;
        adzunaRemovedExperience = az.removedByExperience;
        adzunaRemovedDuplicates = az.removedByDuplicates;
        adzunaQueriesRun = az.queriesRun;
        adzunaPagesFetched = az.pagesFetched;
        adzunaRateLimited = az.rateLimited;
        adzunaError = az.error;
        if (!isLoadMore && az.warning) {
          sourceWarnings.push(az.warning);
        }
        adzunaJobs = az.jobs
          .filter((job) => !excludeIds.has(job.id))
          .map((job) => {
            const isLarge = isKnownLargeCompany(job.companyName);
            return {
              id: job.id,
              source: "adzuna",
              sourceLabel: "Adzuna India",
              companyName: job.companyName,
              companyType: isLarge ? "large" : "startup",
              companyTypeAuthoritative: isLarge,
              companyWebsite: null,
              title: job.title,
              locationLabel: job.locationLabel,
              locationTags: job.locationTags,
              workMode: job.workMode,
              jobType: job.jobType,
              field: job.field,
              sourceCategory: job.sourceCategoryLabel || job.sourceCategoryTag,
              postedAt: job.postedAt,
              sourceUrl: job.sourceUrl,
              applyUrl: job.applyUrl,
              text: job.text,
              emails: job.emails,
              urls: job.urls,
            };
          });
      } else {
        adzunaError =
          adzunaSettled.reason instanceof Error && adzunaSettled.reason.message
            ? adzunaSettled.reason.message
            : "Could not reach Adzuna India right now.";
        if (adzunaConfigured && !isLoadMore) {
          sourceWarnings.push("Could not reach Adzuna India right now.");
        }
      }

      let groundedJobs: CandidateJob[] = [];
      let groundedRawReturned = 0;
      let groundedRemovedLocation = 0;
      let groundedRemovedExperience = 0;
      let groundedRemovedAge = 0;
      let groundedError: string | null = null;

      if (groundedSettled.status === "fulfilled") {
        const gs = groundedSettled.value;
        groundedRawReturned = gs.rawReturned;
        groundedRemovedLocation = gs.removedByLocation;
        groundedRemovedExperience = gs.removedByExperience;
        groundedRemovedAge = gs.removedByAge;
        groundedError = gs.error;
        groundedJobs = gs.jobs.filter((job) => !excludeIds.has(job.id));
        if (gs.warning) {
          sourceWarnings.push(gs.warning);
        }
      } else if (!isLoadMore) {
        groundedError =
          groundedSettled.reason instanceof Error && groundedSettled.reason.message
            ? groundedSettled.reason.message
            : "Google Search grounding could not be completed right now.";
        sourceWarnings.push("Google Search grounding could not be completed right now.");
      }

      let hnJobs: CandidateJob[] = [];
      let hnThreadTitle: string | null = null;
      let hnRawReturned = 0;
      let hnRemovedLocation = 0;
      let hnRemovedAge = 0;
      let hnError: string | null = null;

      if (hnSettled.status === "fulfilled") {
        const hn = hnSettled.value;
        hnThreadTitle = hn.threadTitle || null;
        hnRawReturned = hn.rawReturned;
        hnRemovedLocation = hn.removedByLocation;
        hnRemovedAge = hn.removedByAge;
        hnJobs = hn.posts
          .filter((post) => !excludeIds.has(`hn_${post.id}`))
          .map((post) => {
            const firstLine = post.text.split("\n")[0] ?? "";
            const companyName = (firstLine.split("|")[0] ?? "").trim().slice(0, 80) || "Company";
            return {
              id: `hn_${post.id}`,
              source: "hacker_news",
              sourceLabel: "Hacker News",
              companyName,
              companyType: isKnownLargeCompany(companyName) ? "large" : "startup",
              companyTypeAuthoritative: false,
              companyWebsite: deriveCompanyWebsiteFromUrls(post.urls),
              title: "Open role",
              locationLabel: post.location.displayLabel,
              locationTags: post.location.tags,
              workMode: classifyWorkMode(firstLine, "", post.text, post.location.tags.includes("Remote")),
              jobType: classifyJobType(firstLine, post.text),
              field: null,
              postedAt: normalizePostedAt(post.createdAt),
              sourceUrl: post.url,
              applyUrl: null,
              text: post.text,
              emails: post.emails,
              urls: post.urls,
            };
          });
      } else if (!isLoadMore && companyTypeFilter !== "Established companies") {
        hnError =
          hnSettled.reason instanceof Error && hnSettled.reason.message
            ? hnSettled.reason.message
            : 'Could not reach the Hacker News "Who is hiring?" thread right now.';
        sourceWarnings.push('Could not reach the Hacker News "Who is hiring?" thread right now.');
      }

      // Deduplicate in priority order: ATS -> Adzuna -> Google Search -> Hacker News.
      const dedupedPool: CandidateJob[] = [];
      const seenIds = new Set<string>(excludeIds);
      const byUrlKey = new Map<string, CandidateJob>();
      const byPairKey = new Map<string, CandidateJob>();
      let crossSourceDuplicates = 0;

      const mergeDuplicate = (winner: CandidateJob, dup: CandidateJob) => {
        if (!winner.postedAt && dup.postedAt) winner.postedAt = dup.postedAt;
        if (!winner.companyWebsite && dup.companyWebsite) winner.companyWebsite = dup.companyWebsite;
        if (winner.workMode === "Not listed" && dup.workMode !== "Not listed") {
          winner.workMode = dup.workMode;
        }
        if (!winner.field && dup.field) {
          winner.field = dup.field;
        }
        if (winner.jobType === "Full-time" && dup.jobType !== "Full-time") {
          winner.jobType = dup.jobType;
        }
        if (dup.emails.length > 0) {
          winner.emails = Array.from(new Set([...winner.emails, ...dup.emails]));
        }
        if (dup.companyTypeAuthoritative && !winner.companyTypeAuthoritative) {
          winner.companyType = dup.companyType;
          winner.companyTypeAuthoritative = true;
        }
      };

      for (const job of [...atsJobs, ...adzunaJobs, ...groundedJobs, ...hnJobs]) {
        if (excludeIds.has(job.id)) continue;
        if (seenIds.has(job.id)) {
          crossSourceDuplicates++;
          continue;
        }

        const urlKey = normalizeUrlDedupeKey(job.sourceUrl);
        if (urlKey && byUrlKey.has(urlKey)) {
          mergeDuplicate(byUrlKey.get(urlKey)!, job);
          crossSourceDuplicates++;
          continue;
        }

        const companyDedupe = normalizeCompanyDedupeKey(job.companyName);
        const titleDedupe = normalizeTitleDedupeKey(job.title);
        const pairKey =
          companyDedupe && titleDedupe && titleDedupe !== "openrole"
            ? `${companyDedupe}::${titleDedupe}`
            : "";
        if (pairKey && byPairKey.has(pairKey)) {
          mergeDuplicate(byPairKey.get(pairKey)!, job);
          crossSourceDuplicates++;
          continue;
        }

        seenIds.add(job.id);
        if (urlKey) byUrlKey.set(urlKey, job);
        if (pairKey) byPairKey.set(pairKey, job);
        dedupedPool.push(job);
      }

      const primaryFields = includeOutsideBackground
        ? inferProfileFields({
            topSkills: summary.topSkills,
            headline: summary.headline,
            roleTitles: summary.startupRoles.map((r) => r.title),
            projectCategories: summary.projectTypes.map((p) => p.category),
            overview: summary.overview,
          })
        : [];

      const combinedPool = selectBalancedPool(
        dedupedPool,
        profileKeywords,
        experienceLevel,
        poolLimit,
        isLoadMore,
        includeOutsideBackground,
        primaryFields
      );
      const totalBatches = Math.ceil(combinedPool.length / 15);
      emitProgress(
        2,
        4,
        dedupedPool.length > 0
          ? `Found ${dedupedPool.length} India openings (${adzunaJobs.length} Adzuna, ${atsJobs.length} company boards${hnJobs.length > 0 ? `, ${hnJobs.length} HN` : ""}${groundedJobs.length > 0 ? `, ${groundedJobs.length} search` : ""}). Reviewing top ${combinedPool.length}...`
          : "No openings passed the basic India and experience checks.",
        35
      );

      if (totalBatches > 0) {
        emitProgress(3, 4, `Ranking roles (0 of ${totalBatches} batches)...`, 40);
      }

      const ranking = await rankJobsInBatches({
        summary,
        githubUsername,
        repositories,
        jobs: combinedPool,
        locations,
        customCity,
        experienceLevel,
        includeOutsideBackground,
        maxMatches: 90,
        maxPerCompany: 6,
        existingCompanyCounts,
        onBatchProgress: (completed, total, statusNote) => {
          const pct = 40 + Math.round((completed / Math.max(1, total)) * 50);
          const message = statusNote
            ? `Ranking roles (${statusNote})...`
            : `Ranking roles (${completed} of ${total} batches)...`;
          emitProgress(3, 4, message, pct);
        },
      });

      sourceWarnings.push(...ranking.warnings);
      emitProgress(4, 4, "Preparing your match list and cached contacts...", 95);

      const companyFiltered = ranking.matches.filter((item) => {
        if (companyTypeFilter === "Startups") return item.companyType === "startup";
        if (companyTypeFilter === "Established companies") return item.companyType === "large";
        return true;
      });
      const removedByCompanyType = ranking.matches.length - companyFiltered.length;

      const matches: StartupMatchItem[] = companyFiltered.map(toStartupMatchItem);

      const remainingAfterSlice =
        Math.max(0, atsTotalEligible - atsJobs.length - skippedExperienceIds.length) +
        Math.max(0, dedupedPool.length - combinedPool.length);

      const reviewedIds = Array.from(
        new Set([...combinedPool.map((job) => job.id), ...skippedExperienceIds])
      );

      const adzunaDiagnostic: SourceDiagnostic = {
        id: "adzuna",
        label: "Adzuna India",
        status: !adzunaConfigured
          ? "not_configured"
          : adzunaError && adzunaJobs.length === 0
            ? "error"
            : adzunaRateLimited || adzunaError
              ? "partial"
              : adzunaRawReturned === 0 || adzunaJobs.length === 0
                ? "empty"
                : "ok",
        rawReturned: adzunaRawReturned,
        kept: adzunaJobs.length,
        removedByLocation: adzunaRemovedLocation,
        removedByExperience: adzunaRemovedExperience,
        removedByAge: 0,
        removedByDuplicates: adzunaRemovedDuplicates,
        detail: adzunaConfigured
          ? `${adzunaQueriesRun.length} ${adzunaQueriesRun.length === 1 ? "query" : "queries"} · ${adzunaPagesFetched} ${adzunaPagesFetched === 1 ? "page" : "pages"} fetched`
          : undefined,
        queriesRun: adzunaQueriesRun,
        error: adzunaError,
      };

      const atsDiagnostic: SourceDiagnostic = {
        id: "ats",
        label: "Greenhouse / Lever / Ashby",
        status:
          atsError && atsBoardsChecked === 0
            ? "error"
            : atsBoardsFailed > 0
              ? "partial"
              : atsJobs.length === 0
                ? "empty"
                : "ok",
        rawReturned: atsRawReturned,
        kept: atsJobs.length,
        removedByLocation: atsRemovedLocation,
        removedByExperience: atsRemovedExperience,
        removedByAge: atsRemovedAge,
        removedByDuplicates: 0,
        detail: `${atsBoardsChecked} ${atsBoardsChecked === 1 ? "board" : "boards"} checked`,
        error: atsError,
      };

      const hnSkipped = companyTypeFilter === "Established companies" && !isLoadMore;
      const hnDiagnostic: SourceDiagnostic = {
        id: "hacker_news",
        label: "Hacker News",
        status: isLoadMore
          ? "skipped"
          : hnSkipped
            ? "skipped"
            : hnError
              ? "error"
              : hnJobs.length === 0
                ? "empty"
                : "ok",
        rawReturned: hnRawReturned,
        kept: hnJobs.length,
        removedByLocation: hnRemovedLocation,
        removedByExperience: 0,
        removedByAge: hnRemovedAge,
        removedByDuplicates: 0,
        detail: hnThreadTitle ?? (hnSkipped ? "Startups only" : undefined),
        error: hnError ?? (hnSkipped ? "Skipped because company type is set to Established companies." : null),
      };

      const groundedDiagnostic: SourceDiagnostic = {
        id: "google_search",
        label: "Google Search (Naukri, Internshala, career pages)",
        status: isLoadMore
          ? "skipped"
          : groundedError && groundedJobs.length === 0
            ? "error"
            : groundedError
              ? "partial"
              : groundedJobs.length === 0
                ? "empty"
                : "ok",
        rawReturned: groundedRawReturned,
        kept: groundedJobs.length,
        removedByLocation: groundedRemovedLocation,
        removedByExperience: groundedRemovedExperience,
        removedByAge: groundedRemovedAge,
        removedByDuplicates: 0,
        error: groundedError,
      };

      const totalRemovedLocation =
        adzunaRemovedLocation + atsRemovedLocation + hnRemovedLocation + groundedRemovedLocation;
      const totalRemovedExperience =
        adzunaRemovedExperience + atsRemovedExperience + groundedRemovedExperience;
      const totalRemovedAge = atsRemovedAge + hnRemovedAge + groundedRemovedAge;
      const totalRemovedDuplicates =
        adzunaRemovedDuplicates + crossSourceDuplicates + ranking.removedByDuplicates;

      const diagnostics: SearchDiagnostics = {
        sources: [adzunaDiagnostic, atsDiagnostic, hnDiagnostic, groundedDiagnostic],
        removedByLocation: totalRemovedLocation,
        removedByExperience: totalRemovedExperience,
        removedByAge: totalRemovedAge,
        removedByDuplicates: totalRemovedDuplicates,
        removedByCompanyType,
        removedByOther: ranking.removedByOther,
        totalRaw: adzunaRawReturned + atsRawReturned + hnRawReturned + groundedRawReturned,
        totalAfterFilters: dedupedPool.length,
        totalScored: combinedPool.length,
      };

      const result: MatchSearchResult = {
        locations,
        customCity,
        experienceLevel,
        companyTypeFilter,
        includeOutsideBackground,
        postsReviewed: combinedPool.length,
        totalCandidatesAvailable: dedupedPool.length + Math.max(0, atsTotalEligible - atsJobs.length),
        batchesProcessed: ranking.batchesProcessed,
        hasMoreCandidates: remainingAfterSlice > 0,
        reviewedIds,
        matchedAt: new Date().toISOString(),
        profileBuiltAt,
        sourceCounts: {
          ats: atsJobs.length,
          atsBoardsChecked,
          adzuna: adzunaJobs.length,
          adzunaConfigured,
          googleSearch: groundedJobs.length,
          hackerNews: hnJobs.length,
        },
        sourceWarnings: Array.from(new Set(sourceWarnings)),
        unmatchedCustomBoards,
        hnThreadTitle,
        diagnostics,
        matches,
      };

      if (wantsStream) {
        writeStreamLine({ type: "result", data: result });
        res.end();
        return;
      }

      res.json(result);
    } catch (err) {
      if (err instanceof HnFetchError || err instanceof GeminiSummaryError) {
        sendError(err.statusCode, err.message);
        return;
      }

      sendError(500, "An unexpected error occurred while finding job matches. Please try again.");
    }
  });

  app.post("/api/matches/search-company", jsonParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const summary = parseProfilePayload(body?.summary);
      if (!summary) {
        res.status(400).json({ error: "Please build your profile before searching a company." });
        return;
      }

      const rawCompany = boundedString(body?.companyName, 80)
        .replace(/[\r\n\t\u0000<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (rawCompany.length < 2) {
        res.status(400).json({ error: "Please enter a company name (for example, EY or Deloitte)." });
        return;
      }

      const githubUsername = boundedString(body?.githubUsername, 60);
      const repositories = parseRepositoriesPayload(body?.repositories);
      const locations = normalizeSelectedLocations(body?.locations, body?.locationFilter);
      const customCity = sanitizeCustomCity(body?.customCity);
      const experienceLevel: ExperienceLevel = isExperienceLevel(body?.experienceLevel)
        ? body.experienceLevel
        : summary.experienceLevel;

      const grounded = await searchCompanyJobsWithGrounding({
        companyName: rawCompany,
        summary,
        githubUsername,
        repositories,
        locations,
        customCity,
        experienceLevel,
      });

      const payload: CompanySearchResponse = {
        companyName: rawCompany,
        matches: grounded.matches.map(toStartupMatchItem),
        rawFound: grounded.rawFound,
        citationsCount: grounded.citationsCount,
        sourceNote: grounded.sourceNote,
        error: grounded.error,
        quotaLimited: grounded.quotaLimited,
      };

      res.json(payload);
    } catch (err) {
      if (err instanceof GeminiSummaryError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Could not search for that company right now. Please try again." });
    }
  });

  app.post("/api/matches/find-contact", jsonParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const companyName = boundedString(body?.companyName, 160);
      if (!companyName) {
        res.status(400).json({ error: "Company name is required." });
        return;
      }

      const companyKey = normalizeCompanyKey(companyName);
      if (!companyKey) {
        res.status(400).json({ error: "Invalid company name." });
        return;
      }

      const skipEmailSearch = Boolean(body?.skipEmailSearch);
      const cached = getCachedCompanyContact(companyKey);
      if (cached) {
        const payload: ContactLookupResponse = {
          companyKey,
          contactEmail: cached.contactEmail,
          contactSource: cached.contactSource,
          contactPerson: cached.contactPerson,
          contactPeople: cached.contactPeople,
          cached: true,
        };
        res.json(payload);
        return;
      }

      const rawWebsite = boundedString(body?.companyWebsite, 300);
      const safeWebsite = isSafeExternalUrl(rawWebsite) ? rawWebsite : null;
      const location = boundedString(body?.location, 100) || "India";

      let contactEmail: string | null = null;
      let contactSource: ContactLookupResponse["contactSource"] = null;
      let contactPerson: ContactPerson | null = null;
      let contactPeople: ContactPerson[] = [];
      let groundingQuotaLimited = false;

      // Step (b): Company's official public website (careers, contact, about, team pages).
      if (safeWebsite) {
        const websiteResult = await findCompanyContactOnWebsite(safeWebsite);
        if (websiteResult.email) {
          contactEmail = websiteResult.email;
          contactSource = "website";
        }
        if (websiteResult.people.length > 0) {
          contactPeople = websiteResult.people;
          contactPerson = websiteResult.people[0];
        } else if (websiteResult.person) {
          contactPerson = websiteResult.person;
          contactPeople = [websiteResult.person];
        }
      }

      // Step (c): Public search results via Gemini with Google Search grounding (email only;
      // founder/recruiter/hiring lead names are strictly extracted from the company's own public pages).
      if (!contactEmail && !skipEmailSearch) {
        const grounded = await findHiringContactWithGrounding(companyName, safeWebsite, location);
        groundingQuotaLimited = grounded.quotaLimited;
        if (grounded.email) {
          contactEmail = grounded.email;
          contactSource = "web_search";
        }
      }

      // Avoid caching an unverified null email when the caller only needed website team names.
      if (!skipEmailSearch || contactEmail) {
        setCachedCompanyContact(
          companyKey,
          contactEmail,
          contactSource,
          contactPerson,
          !contactEmail && groundingQuotaLimited,
          contactPeople
        );
      }

      const payload: ContactLookupResponse = {
        companyKey,
        contactEmail,
        contactSource,
        contactPerson,
        contactPeople,
        cached: false,
        groundingQuotaLimited,
      };
      res.json(payload);
    } catch {
      res.status(500).json({ error: "Could not complete contact lookup right now." });
    }
  });

  app.post("/api/matches/draft-email", jsonParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const summary = parseProfilePayload(body?.summary);
      if (!summary) {
        res.status(400).json({ error: "Your profile summary is required to draft an email." });
        return;
      }

      const rawContactEmail = boundedString(body?.contactEmail, 200).trim().toLowerCase();
      const rawContactSource = boundedString(body?.contactSource, 20);
      const hasValidSource =
        rawContactSource === "post" ||
        rawContactSource === "website" ||
        rawContactSource === "web_search";
      if (!rawContactEmail || !isValidEmail(rawContactEmail) || !hasValidSource) {
        res.status(400).json({
          error: "A verified hiring email is required before drafting an email.",
        });
        return;
      }

      const companyName = boundedString(body?.companyName, 160);
      const role = boundedString(body?.role, 200);
      const postText = boundedString(body?.postText, 2_500);
      if (!companyName || !role || !postText) {
        res.status(400).json({ error: "Missing job post details needed to draft an email." });
        return;
      }

      const githubUsername = boundedString(body?.githubUsername, 60);
      const rawGithubUrl = boundedString(body?.githubUrl, 200);
      const githubUrl = isSafeExternalUrl(rawGithubUrl, ["github.com"])
        ? rawGithubUrl
        : githubUsername
          ? `https://github.com/${encodeURIComponent(githubUsername)}`
          : "";

      const rawLinkedinUrl = boundedString(body?.linkedinUrl, 300);
      const linkedinUrl = isSafeExternalUrl(rawLinkedinUrl, ["linkedin.com"])
        ? rawLinkedinUrl
        : null;

      const contactPersonName = boundedString(body?.contactPersonName, 80) || null;
      const repositories = parseRepositoriesPayload(body?.repositories);

      const draft = await draftOutreachEmail({
        summary,
        githubUsername,
        githubUrl,
        linkedinUrl,
        repositories,
        companyName,
        role,
        postText,
        contactPersonName,
      });

      res.json(draft);
    } catch (err) {
      if (err instanceof GeminiSummaryError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Could not draft an email right now. Please try again." });
    }
  });

  app.post("/api/matches/connection-note", jsonParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const summary = parseProfilePayload(body?.summary);
      if (!summary) {
        res.status(400).json({ error: "Your profile summary is required to write a connection note." });
        return;
      }

      const companyName = boundedString(body?.companyName, 160)
        .replace(/[\r\n\t\u0000<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const role = boundedString(body?.role, 200)
        .replace(/[\r\n\t\u0000<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!companyName || !role) {
        res.status(400).json({ error: "Company name and role are required to write a connection note." });
        return;
      }

      const githubUsername = boundedString(body?.githubUsername, 60);
      const repositories = parseRepositoriesPayload(body?.repositories);
      const postText = boundedString(body?.postText, 1_500);

      const result: ConnectionNoteResponse = await draftConnectionNote({
        summary,
        githubUsername,
        repositories,
        companyName,
        role,
        postText,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof GeminiSummaryError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: "Could not write a connection note right now. Please try again.",
      });
    }
  });

  app.post("/api/matches/shorten-email", jsonParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const subject = boundedString(body?.subject, 240);
      const emailBody = boundedString(body?.body, 3_000);
      const companyName = boundedString(body?.companyName, 160);
      const role = boundedString(body?.role, 200);
      if (!emailBody || !companyName || !role) {
        res.status(400).json({ error: "Email draft text is required to shorten it." });
        return;
      }

      const referencedProject = boundedString(body?.referencedProject, 80) || undefined;
      const referencedDetail = boundedString(body?.referencedDetail, 100) || undefined;

      const shortened = await shortenOutreachEmail({
        subject,
        body: emailBody,
        companyName,
        role,
        referencedProject,
        referencedDetail,
      });

      res.json(shortened);
    } catch (err) {
      if (err instanceof GeminiSummaryError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Could not shorten the email right now. Please try again." });
    }
  });

  if (IS_PROD) {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (req: Request, res: Response) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API endpoint not found." });
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`StartupMatch listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start StartupMatch server:", err);
  process.exit(1);
});
