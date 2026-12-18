import type { ExperienceLevel } from "./utils/experience.ts";
import type { JobField, JobType, RoleLevel, WorkMode } from "./utils/jobMeta.ts";
import type { IndiaLocation } from "./utils/location.ts";

export interface GithubRepo {
  name: string;
  description: string | null;
  language: string | null;
  stars: number;
  url: string;
  isFork: boolean;
  updatedAt: string;
}

export interface ProjectTypeItem {
  category: string;
  summary: string;
}

export interface StartupRoleFit {
  title: string;
  stageFit: string;
  reason: string;
}

export interface ProfileSummary {
  candidateName: string;
  headline: string;
  overview: string;
  yearsOfExperience: string;
  experienceLevel: ExperienceLevel;
  experienceNote: string;
  topSkills: string[];
  projectTypes: ProjectTypeItem[];
  startupRoles: StartupRoleFit[];
}

export interface BuiltProfile {
  githubUsername: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  resumeFileName: string;
  builtAt: string;
  totalPublicRepos: number;
  totalStars: number;
  summary: ProfileSummary;
  repositories: GithubRepo[];
}

export interface ApiErrorResponse {
  error: string;
}

export type CompanyType = "startup" | "large";
export const COMPANY_TYPE_FILTERS = ["Startups", "Established companies", "All"] as const;
export type CompanyTypeFilter = (typeof COMPANY_TYPE_FILTERS)[number];

export type JobSourceType =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "adzuna"
  | "google_search"
  | "company_careers"
  | "hacker_news";

export type ContactSourceType = "post" | "website" | "web_search";

export interface ContactPerson {
  name: string;
  role: string;
  sourceUrl: string;
}

export interface SourceCounts {
  ats: number;
  atsBoardsChecked: number;
  adzuna: number;
  adzunaConfigured: boolean;
  googleSearch: number;
  hackerNews: number;
}

export interface StartupMatchItem {
  postId: string;
  companyName: string;
  companyType: CompanyType;
  companyWebsite: string | null;
  role: string;
  location: string;
  locationTags: IndiaLocation[];
  workMode: WorkMode;
  jobType: JobType;
  field: JobField;
  outsideBackground: boolean;
  transferableFitReason: string | null;
  experienceAsked: string;
  minExperienceYears: number | null;
  maxExperienceYears: number | null;
  roleLevel: RoleLevel;
  matchScore: number;
  basicRanking?: boolean;
  postedAt: string | null;
  oneLineWhy: string;
  whyYouFit: string;
  gaps: string;
  contactEmail: string | null;
  contactSource: ContactSourceType | null;
  contactPerson: ContactPerson | null;
  contactPeople: ContactPerson[];
  contactChecked: boolean;
  applyUrl: string | null;
  source: JobSourceType;
  sourceLabel: string;
  sourceUrl: string;
  postText: string;
}

export const STRONG_MATCH_SCORE_THRESHOLD = 75;

export type SourceDiagnosticId = "adzuna" | "ats" | "hacker_news" | "google_search";
export type SourceDiagnosticStatus =
  | "ok"
  | "empty"
  | "partial"
  | "error"
  | "not_configured"
  | "skipped";

export interface SourceDiagnostic {
  id: SourceDiagnosticId;
  label: string;
  status: SourceDiagnosticStatus;
  rawReturned: number;
  kept: number;
  removedByLocation: number;
  removedByExperience: number;
  removedByAge: number;
  removedByDuplicates: number;
  detail?: string;
  queriesRun?: string[];
  error?: string | null;
}

export interface SearchDiagnostics {
  sources: SourceDiagnostic[];
  removedByLocation: number;
  removedByExperience: number;
  removedByAge: number;
  removedByDuplicates: number;
  removedByCompanyType: number;
  removedByOther: number;
  totalRaw: number;
  totalAfterFilters: number;
  totalScored: number;
}

export interface MatchSearchResult {
  locations: IndiaLocation[];
  customCity: string;
  experienceLevel: ExperienceLevel;
  companyTypeFilter: CompanyTypeFilter;
  includeOutsideBackground: boolean;
  postsReviewed: number;
  totalCandidatesAvailable: number;
  batchesProcessed: number;
  hasMoreCandidates: boolean;
  reviewedIds: string[];
  matchedAt: string;
  profileBuiltAt: string;
  sourceCounts: SourceCounts;
  sourceWarnings: string[];
  unmatchedCustomBoards: string[];
  hnThreadTitle: string | null;
  diagnostics: SearchDiagnostics;
  matches: StartupMatchItem[];
}

export interface CompanySearchResponse {
  companyName: string;
  matches: StartupMatchItem[];
  rawFound: number;
  citationsCount: number;
  sourceNote: string | null;
  error: string | null;
  quotaLimited?: boolean;
}

export interface ContactLookupResponse {
  companyKey: string;
  contactEmail: string | null;
  contactSource: ContactSourceType | null;
  contactPerson: ContactPerson | null;
  contactPeople?: ContactPerson[];
  cached: boolean;
  groundingQuotaLimited?: boolean;
}

export interface EmailDraft {
  subject: string;
  body: string;
  referencedProject?: string;
  referencedDetail?: string;
}

export interface ConnectionNoteResponse {
  note: string;
}

export interface SearchProgressEvent {
  type: "progress";
  step: number;
  totalSteps: number;
  message: string;
  percent: number;
}
