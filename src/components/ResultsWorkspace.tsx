import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  User,
  X,
} from "lucide-react";
import type {
  BuiltProfile,
  CompanySearchResponse,
  CompanyTypeFilter,
  EmailDraft,
  MatchSearchResult,
  SearchProgressEvent,
  StartupMatchItem,
} from "../types.ts";
import {
  compareByFitTierThenNewest,
  isOlderThanDays,
  matchesPostedWithin,
  POSTED_WITHIN_OPTIONS,
} from "../utils/date.ts";
import type { ExperienceLevel } from "../utils/experience.ts";
import {
  EXPERIENCE_ASKED_BUCKETS,
  getExperienceAskedBucket,
  JOB_FIELDS,
  JOB_TYPES,
  ROLE_LEVELS,
  SORT_OPTIONS,
  WORK_MODES,
  type SortOption,
} from "../utils/jobMeta.ts";
import {
  formatLocationsSummary,
  INDIA_LOCATIONS,
  matchesCustomCity,
  type IndiaLocation,
} from "../utils/location.ts";
import {
  buildJobTrackerKey,
  isHiddenTrackerStatus,
  type TrackedJob,
  type TrackerStatus,
} from "../utils/tracker.ts";
import {
  FilterSidebar,
  type FacetCounts,
  type ResultsFilterState,
} from "./FilterSidebar.tsx";
import { CompanySearchBox } from "./CompanySearchBox.tsx";
import type { IntakeStep } from "./IntakeFlow.tsx";
import { MatchRow } from "./MatchRow.tsx";
import { ProfileDrawer } from "./ProfileDrawer.tsx";
import { SearchDetailsPanel } from "./SearchDetailsPanel.tsx";

const EMPTY_FILTERS: ResultsFilterState = {
  jobTypes: [],
  fields: [],
  workModes: [],
  experienceBuckets: [],
  roleLevels: [],
  postedWithin: "Any time",
  companyTypes: [],
  locations: [],
  locationQuery: "",
  sources: [],
};

function isEarlyCareerLevel(level: ExperienceLevel): boolean {
  return level === "Fresher" || level === "0-1 years";
}

function getDefaultFilters(experienceLevel: ExperienceLevel): ResultsFilterState {
  if (isEarlyCareerLevel(experienceLevel)) {
    return {
      ...EMPTY_FILTERS,
      jobTypes: ["Internship", "Full-time"],
    };
  }
  return EMPTY_FILTERS;
}

function isDefaultEarlyCareerJobTypes(filters: ResultsFilterState): boolean {
  return (
    filters.jobTypes.length === 2 &&
    filters.jobTypes.includes("Internship") &&
    filters.jobTypes.includes("Full-time")
  );
}

function countActiveFilters(filters: ResultsFilterState): number {
  return (
    filters.jobTypes.length +
    filters.fields.length +
    filters.workModes.length +
    filters.experienceBuckets.length +
    filters.roleLevels.length +
    filters.companyTypes.length +
    filters.locations.length +
    filters.sources.length +
    (filters.postedWithin !== "Any time" ? 1 : 0) +
    (filters.locationQuery.trim() ? 1 : 0)
  );
}

const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  Fresher: "Fresher",
  "0-1 years": "0–1 years",
  "1-2 years": "1–2 years",
  "2-4 years": "2–4 years",
  "4-7 years": "4–7 years",
  "7+ years": "7+ years",
};

const INDIA_LOCATION_ORDER = new Map<string, number>(
  INDIA_LOCATIONS.map((loc, index) => [loc, index])
);

function getMatchLocationLabels(match: StartupMatchItem): string[] {
  const tags = match.locationTags.filter((tag) => tag !== "All India");
  if (tags.length > 0) return tags;
  const fallback = match.location.trim();
  return fallback ? [fallback] : [];
}

function matchesLocationQuery(match: StartupMatchItem, rawQuery: string): boolean {
  const query = rawQuery.trim();
  if (!query) return true;
  const lower = query.toLowerCase();
  if (match.location.toLowerCase().includes(lower)) return true;
  if (match.locationTags.some((tag) => tag.toLowerCase().includes(lower))) return true;
  return matchesCustomCity(match.location, query);
}

type FacetKey =
  | "jobType"
  | "field"
  | "workMode"
  | "experienceBucket"
  | "roleLevel"
  | "postedWithin"
  | "companyType"
  | "location"
  | "source";

function matchesFilters(
  match: StartupMatchItem,
  filters: ResultsFilterState,
  omit?: FacetKey
): boolean {
  if (omit !== "jobType" && filters.jobTypes.length > 0) {
    if (!filters.jobTypes.includes(match.jobType)) return false;
  }
  if (omit !== "field" && filters.fields.length > 0) {
    if (!filters.fields.includes(match.field)) return false;
  }
  if (omit !== "postedWithin" && !matchesPostedWithin(match.postedAt, filters.postedWithin)) {
    return false;
  }
  if (omit !== "workMode" && filters.workModes.length > 0) {
    if (!filters.workModes.includes(match.workMode)) return false;
  }
  if (omit !== "companyType" && filters.companyTypes.length > 0) {
    if (!filters.companyTypes.includes(match.companyType)) return false;
  }
  if (omit !== "experienceBucket" && filters.experienceBuckets.length > 0) {
    const bucket = getExperienceAskedBucket(
      match.minExperienceYears,
      match.maxExperienceYears,
      match.experienceAsked
    );
    if (!filters.experienceBuckets.includes(bucket)) return false;
  }
  if (omit !== "roleLevel" && filters.roleLevels.length > 0) {
    if (!filters.roleLevels.includes(match.roleLevel)) return false;
  }
  if (omit !== "location" && filters.locations.length > 0) {
    const labels = getMatchLocationLabels(match);
    if (!labels.some((label) => filters.locations.includes(label))) return false;
  }
  if (omit !== "source" && filters.sources.length > 0) {
    if (!filters.sources.includes(match.sourceLabel)) return false;
  }
  if (!matchesLocationQuery(match, filters.locationQuery)) {
    return false;
  }
  return true;
}

function computeFacetCounts(
  matches: StartupMatchItem[],
  activeFilters: ResultsFilterState
): FacetCounts {
  const jobType: Record<string, number> = Object.fromEntries(JOB_TYPES.map((t) => [t, 0]));
  const field: Record<string, number> = Object.fromEntries(JOB_FIELDS.map((f) => [f, 0]));
  const workMode: Record<string, number> = Object.fromEntries(WORK_MODES.map((m) => [m, 0]));
  const experienceBucket: Record<string, number> = Object.fromEntries(
    EXPERIENCE_ASKED_BUCKETS.map((b) => [b, 0])
  );
  const roleLevel: Record<string, number> = Object.fromEntries(ROLE_LEVELS.map((r) => [r, 0]));
  const postedWithin: Record<(typeof POSTED_WITHIN_OPTIONS)[number], number> = {
    "Any time": 0,
    "24 hours": 0,
    "7 days": 0,
    "30 days": 0,
  };
  const companyType = { startup: 0, large: 0 };
  const location: Record<string, number> = {};
  const source: Record<string, number> = {};

  for (const match of matches) {
    if (matchesFilters(match, activeFilters, "jobType")) {
      jobType[match.jobType] = (jobType[match.jobType] ?? 0) + 1;
    }
    if (matchesFilters(match, activeFilters, "field")) {
      field[match.field] = (field[match.field] ?? 0) + 1;
    }
    if (matchesFilters(match, activeFilters, "workMode")) {
      workMode[match.workMode] = (workMode[match.workMode] ?? 0) + 1;
    }
    if (matchesFilters(match, activeFilters, "experienceBucket")) {
      const bucket = getExperienceAskedBucket(
        match.minExperienceYears,
        match.maxExperienceYears,
        match.experienceAsked
      );
      experienceBucket[bucket] = (experienceBucket[bucket] ?? 0) + 1;
    }
    if (matchesFilters(match, activeFilters, "roleLevel")) {
      roleLevel[match.roleLevel] = (roleLevel[match.roleLevel] ?? 0) + 1;
    }
    if (matchesFilters(match, activeFilters, "postedWithin")) {
      for (const option of POSTED_WITHIN_OPTIONS) {
        if (matchesPostedWithin(match.postedAt, option)) {
          postedWithin[option] += 1;
        }
      }
    }
    if (matchesFilters(match, activeFilters, "companyType")) {
      companyType[match.companyType] += 1;
    }
    if (matchesFilters(match, activeFilters, "location")) {
      const uniqueLabels = new Set(getMatchLocationLabels(match));
      for (const label of uniqueLabels) {
        location[label] = (location[label] ?? 0) + 1;
      }
    }
    if (matchesFilters(match, activeFilters, "source")) {
      source[match.sourceLabel] = (source[match.sourceLabel] ?? 0) + 1;
    }
  }

  return {
    jobType,
    field,
    workMode,
    experienceBucket,
    roleLevel,
    postedWithin,
    companyType,
    location,
    source,
  };
}

interface ResultsWorkspaceProps {
  profile: BuiltProfile;
  result: MatchSearchResult;
  experienceLevel: ExperienceLevel;
  selectedLocations: IndiaLocation[];
  customCity: string;
  companyTypeFilter: CompanyTypeFilter;
  customBoards: string;
  onCustomBoardsChange: (value: string) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onEditSearch: (step: IntakeStep) => void;
  isRefreshing: boolean;
  searchProgress: SearchProgressEvent | null;
  isLoadingMore: boolean;
  searchError: string | null;
  contactProgress: { done: number; total: number };
  draftsByPostId: Record<string, EmailDraft>;
  busyDraft: { postId: string; mode: "draft" | "shorten" } | null;
  draftErrorsByPostId: Record<string, string>;
  onDraftEmail: (match: StartupMatchItem) => void;
  onDraftChange: (postId: string, next: EmailDraft) => void;
  onShortenDraft: (match: StartupMatchItem) => void;
  notesByPostId: Record<string, string>;
  busyNotePostId: string | null;
  noteErrorsByPostId: Record<string, string>;
  onWriteConnectionNote: (match: StartupMatchItem) => void;
  onConnectionNoteChange: (postId: string, next: string) => void;
  includeOutsideBackground: boolean;
  onToggleOutsideBackground: (checked: boolean) => void;
  companySearchResult: CompanySearchResponse | null;
  isSearchingCompany: boolean;
  companySearchError: string | null;
  onSearchCompany: (companyName: string) => void;
  onClearCompanySearch: () => void;
  isSignedIn: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  trackedByKey: Map<string, TrackedJob>;
  savingTrackerKeys: Set<string>;
  onSelectTrackerStatus: (match: StartupMatchItem, status: TrackerStatus | null) => void;
  onRequestSignIn: () => void;
  onOpenApplications: () => void;
  trackerToast: string | null;
  onDismissTrackerToast: () => void;
}

export function ResultsWorkspace({
  profile,
  result,
  experienceLevel,
  selectedLocations,
  customCity,
  companyTypeFilter,
  customBoards,
  onCustomBoardsChange,
  onRefresh,
  onLoadMore,
  onEditSearch,
  isRefreshing,
  searchProgress,
  isLoadingMore,
  searchError,
  contactProgress,
  draftsByPostId,
  busyDraft,
  draftErrorsByPostId,
  onDraftEmail,
  onDraftChange,
  onShortenDraft,
  notesByPostId,
  busyNotePostId,
  noteErrorsByPostId,
  onWriteConnectionNote,
  onConnectionNoteChange,
  includeOutsideBackground,
  onToggleOutsideBackground,
  companySearchResult,
  isSearchingCompany,
  companySearchError,
  onSearchCompany,
  onClearCompanySearch,
  isSignedIn,
  authBusy,
  onSignIn,
  trackedByKey,
  savingTrackerKeys,
  onSelectTrackerStatus,
  onRequestSignIn,
  onOpenApplications,
  trackerToast,
  onDismissTrackerToast,
}: ResultsWorkspaceProps) {
  const [filters, setFilters] = useState<ResultsFilterState>(() =>
    getDefaultFilters(experienceLevel)
  );
  const [draftFilters, setDraftFilters] = useState<ResultsFilterState>(() =>
    getDefaultFilters(experienceLevel)
  );
  const [includeOlderJobs, setIncludeOlderJobs] = useState(false);
  const [showHiddenJobs, setShowHiddenJobs] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("Best match");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showProfile, setShowProfile] = useState(false);
  const [showAddCompanies, setShowAddCompanies] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [dismissedWarningsKey, setDismissedWarningsKey] = useState<string | null>(null);

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileFiltersOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileFiltersOpen]);

  const repoNames = useMemo(
    () => profile.repositories.map((repo) => repo.name),
    [profile.repositories]
  );
  const projectSummaries = useMemo(
    () => profile.summary.projectTypes.map((item) => item.summary),
    [profile.summary.projectTypes]
  );
  const primarySkill = profile.summary.topSkills[0] ?? "";

  const hiddenOlderCount = useMemo(
    () => result.matches.filter((match) => isOlderThanDays(match.postedAt, 30)).length,
    [result.matches]
  );

  const hiddenOutsideCount = useMemo(
    () =>
      result.matches.filter(
        (match) => match.outsideBackground && (includeOlderJobs || !isOlderThanDays(match.postedAt, 30))
      ).length,
    [result.matches, includeOlderJobs]
  );

  const preTrackerMatches = useMemo(() => {
    return result.matches.filter((match) => {
      if (!includeOlderJobs && isOlderThanDays(match.postedAt, 30)) return false;
      if (!includeOutsideBackground && match.outsideBackground) return false;
      return true;
    });
  }, [result.matches, includeOlderJobs, includeOutsideBackground]);

  const hiddenTrackedCount = useMemo(() => {
    if (!isSignedIn || trackedByKey.size === 0) return 0;
    let count = 0;
    for (const match of preTrackerMatches) {
      const key = buildJobTrackerKey(match.companyName, match.role, match.location);
      const tracked = trackedByKey.get(key);
      if (tracked && isHiddenTrackerStatus(tracked.status)) {
        count += 1;
      }
    }
    return count;
  }, [isSignedIn, trackedByKey, preTrackerMatches]);

  const baseMatches = useMemo(() => {
    if (!isSignedIn || showHiddenJobs || trackedByKey.size === 0) {
      return preTrackerMatches;
    }
    return preTrackerMatches.filter((match) => {
      const key = buildJobTrackerKey(match.companyName, match.role, match.location);
      const tracked = trackedByKey.get(key);
      return !(tracked && isHiddenTrackerStatus(tracked.status));
    });
  }, [isSignedIn, showHiddenJobs, trackedByKey, preTrackerMatches]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>();
    for (const match of result.matches) {
      for (const label of getMatchLocationLabels(match)) {
        set.add(label);
      }
    }
    return Array.from(set).sort((a, b) => {
      const aOrder = INDIA_LOCATION_ORDER.get(a);
      const bOrder = INDIA_LOCATION_ORDER.get(b);
      if (aOrder !== undefined && bOrder !== undefined) return aOrder - bOrder;
      if (aOrder !== undefined) return -1;
      if (bOrder !== undefined) return 1;
      return a.localeCompare(b);
    });
  }, [result.matches]);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    for (const match of result.matches) {
      if (match.sourceLabel) set.add(match.sourceLabel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [result.matches]);

  const activeFilterCount = countActiveFilters(filters);
  const draftActiveFilterCount = countActiveFilters(draftFilters);

  const facetCounts = useMemo<FacetCounts>(
    () => computeFacetCounts(baseMatches, filters),
    [baseMatches, filters]
  );

  const draftFacetCounts = useMemo<FacetCounts>(
    () => (mobileFiltersOpen ? computeFacetCounts(baseMatches, draftFilters) : facetCounts),
    [mobileFiltersOpen, baseMatches, draftFilters, facetCounts]
  );

  const draftMatchCount = useMemo(() => {
    if (!mobileFiltersOpen) return 0;
    let count = 0;
    for (const match of baseMatches) {
      if (matchesFilters(match, draftFilters)) count += 1;
    }
    return count;
  }, [mobileFiltersOpen, baseMatches, draftFilters]);

  const hiddenByDefaultJobTypeCount = useMemo(() => {
    if (!isEarlyCareerLevel(experienceLevel) || !isDefaultEarlyCareerJobTypes(filters)) {
      return 0;
    }
    let count = 0;
    for (const match of baseMatches) {
      if (
        match.jobType !== "Internship" &&
        match.jobType !== "Full-time" &&
        matchesFilters(match, filters, "jobType")
      ) {
        count += 1;
      }
    }
    return count;
  }, [experienceLevel, filters, baseMatches]);

  const filteredMatches = useMemo(() => {
    const matched = baseMatches.filter((match) => matchesFilters(match, filters));
    return [...matched].sort((a, b) => {
      if (sortBy === "Newest") {
        const aMs = a.postedAt ? Date.parse(a.postedAt) : Number.NaN;
        const bMs = b.postedAt ? Date.parse(b.postedAt) : Number.NaN;
        const aValid = Number.isFinite(aMs);
        const bValid = Number.isFinite(bMs);
        if (aValid && bValid && aMs !== bMs) return bMs - aMs;
        if (aValid !== bValid) return aValid ? -1 : 1;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === "Least experience required") {
        const aMin = a.minExperienceYears ?? Number.POSITIVE_INFINITY;
        const bMin = b.minExperienceYears ?? Number.POSITIVE_INFINITY;
        if (aMin !== bMin) return aMin - bMin;
        return b.matchScore - a.matchScore;
      }
      if (sortBy === "Company A-Z") {
        const cmp = a.companyName.localeCompare(b.companyName, undefined, {
          sensitivity: "base",
        });
        if (cmp !== 0) return cmp;
        return b.matchScore - a.matchScore;
      }
      return compareByFitTierThenNewest(
        { fitScore: a.matchScore, postedAt: a.postedAt },
        { fitScore: b.matchScore, postedAt: b.postedAt }
      );
    });
  }, [baseMatches, filters, sortBy]);

  const toggleExpanded = (postId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) {
        next.delete(postId);
      } else {
        next.add(postId);
      }
      return next;
    });
  };

  const handleToggleIncludeOlder = (checked: boolean) => {
    setIncludeOlderJobs(checked);
    if (checked && filters.postedWithin !== "Any time") {
      setFilters((prev) => ({ ...prev, postedWithin: "Any time" }));
    }
  };

  const handleOpenMobileFilters = () => {
    setDraftFilters(filters);
    setMobileFiltersOpen(true);
  };

  const handleApplyMobileFilters = () => {
    setFilters(draftFilters);
    setMobileFiltersOpen(false);
  };

  const handleAddCompaniesSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowAddCompanies(false);
    onRefresh();
  };

  const rankingWarnings = useMemo(() => {
    const sourceErrors = new Set(
      result.diagnostics.sources
        .map((source) => source.error?.trim().toLowerCase() ?? "")
        .filter(Boolean)
    );
    return result.sourceWarnings.filter((warning) => {
      const lower = warning.trim().toLowerCase();
      if (!lower || sourceErrors.has(lower)) return false;
      if (
        lower.startsWith("adzuna") ||
        lower.startsWith("google search") ||
        lower.startsWith("hacker news") ||
        lower.startsWith("company boards") ||
        lower.startsWith("greenhouse") ||
        lower.includes("google search grounding")
      ) {
        return false;
      }
      return true;
    });
  }, [result.diagnostics.sources, result.sourceWarnings]);

  const warningsKey = rankingWarnings.join("|");
  const showWarnings = rankingWarnings.length > 0 && dismissedWarningsKey !== warningsKey;
  const isFindingContacts =
    contactProgress.total > 0 && contactProgress.done < contactProgress.total;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 sm:pb-6 border-b border-[#E2E6EC]">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.625rem,2.4vw,2rem)] font-bold tracking-[-0.025em] text-[#0F172A]">
            Your matches
          </h1>
          <p className="mt-1.5 text-[14px] text-[#475569] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{EXPERIENCE_LABELS[experienceLevel]}</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span>{formatLocationsSummary(selectedLocations, customCity)}</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span>{companyTypeFilter}</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="tabular-nums">
              Reviewed {result.postsReviewed}{" "}
              {result.postsReviewed === 1 ? "opening" : "openings"}
            </span>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowProfile((prev) => !prev)}
            aria-expanded={showProfile}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
          >
            <User className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden="true" />
            <span>{showProfile ? "Hide profile" : "View profile"}</span>
          </button>

          <button
            type="button"
            onClick={() => onEditSearch(2)}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
          >
            <span>Edit search</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddCompanies((prev) => !prev)}
            aria-expanded={showAddCompanies}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden="true" />
            <span>Add companies</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || isLoadingMore}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
          >
            <RefreshCw
              className={`h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 ${isRefreshing ? "animate-spin text-[#1E40AF]" : ""}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {showAddCompanies && (
        <form
          onSubmit={handleAddCompaniesSubmit}
          className="mt-5 rounded-md border border-[#E2E6EC] bg-white p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="results-custom-boards"
                className="block text-[13px] font-medium text-[#0F172A]"
              >
                Add company names or Greenhouse / Lever / Ashby board slugs
              </label>
              <input
                id="results-custom-boards"
                type="text"
                value={customBoards}
                onChange={(e) => onCustomBoardsChange(e.target.value)}
                placeholder="e.g. Zepto, Postman, ashby:linear"
                maxLength={500}
                className="mt-1.5 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[16px] sm:text-[13.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isRefreshing}
                className="flex-1 sm:flex-none rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
              >
                Search again
              </button>
              <button
                type="button"
                onClick={() => setShowAddCompanies(false)}
                className="flex-1 sm:flex-none rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#475569] hover:bg-[#F8FAFC] whitespace-nowrap min-h-[44px]"
              >
                Cancel
              </button>
            </div>
          </div>
          {result.unmatchedCustomBoards.length > 0 && (
            <p className="mt-2.5 text-[12.5px] text-[#64748B]">
              No public board found for: {result.unmatchedCustomBoards.join(", ")}.
            </p>
          )}
        </form>
      )}

      {showProfile && (
        <div className="mt-5">
          <ProfileDrawer
            profile={profile}
            onEditInputs={() => onEditSearch(1)}
            onClose={() => setShowProfile(false)}
          />
        </div>
      )}

      {isRefreshing && (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-center gap-2.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13.5px] text-[#1E3A8A]"
        >
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          <span>{searchProgress?.message ?? "Refreshing openings across India..."}</span>
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{searchError}</span>
        </div>
      )}

      {showWarnings && (
        <div className="mt-5 flex items-start justify-between gap-3 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E]">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              {rankingWarnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedWarningsKey(warningsKey)}
            aria-label="Dismiss notice"
            className="text-[#92400E] hover:text-[#78350F] shrink-0 -mr-2 -mt-2 sm:m-0 inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {!showAddCompanies && result.unmatchedCustomBoards.length > 0 && (
        <p className="mt-4 text-[12.5px] text-[#64748B]">
          No public Greenhouse, Lever, or Ashby board matched:{" "}
          {result.unmatchedCustomBoards.join(", ")}.
        </p>
      )}

      {!isSignedIn && (
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-md border border-[#E2E6EC] bg-white px-4 py-3 text-[13.5px] text-[#334155]">
          <p className="min-w-0">
            Sign in with Google to track applications and hide jobs you&apos;ve applied to.
          </p>
          <button
            type="button"
            disabled={authBusy}
            onClick={onSignIn}
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[13.5px] sm:text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[34px]"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {trackerToast && (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 flex items-center justify-between gap-3 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-[13.5px] text-[#1E3A8A]"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <span>{trackerToast}</span>
            <button
              type="button"
              onClick={onOpenApplications}
              className="font-medium underline underline-offset-2 hover:text-[#1E40AF] whitespace-nowrap min-h-[44px] sm:min-h-0 inline-flex items-center"
            >
              View My Applications
            </button>
          </div>
          <button
            type="button"
            onClick={onDismissTrackerToast}
            aria-label="Dismiss notification"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] -mr-2 sm:mr-0 text-[#1E3A8A] hover:text-[#0F172A] shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <CompanySearchBox
        result={companySearchResult}
        isSearching={isSearchingCompany}
        error={companySearchError}
        onSearch={onSearchCompany}
        onClear={onClearCompanySearch}
        draftsByPostId={draftsByPostId}
        busyDraft={busyDraft}
        draftErrorsByPostId={draftErrorsByPostId}
        repoNames={repoNames}
        projectSummaries={projectSummaries}
        primarySkill={primarySkill}
        onDraftEmail={onDraftEmail}
        onDraftChange={onDraftChange}
        onShortenDraft={onShortenDraft}
        notesByPostId={notesByPostId}
        busyNotePostId={busyNotePostId}
        noteErrorsByPostId={noteErrorsByPostId}
        onWriteConnectionNote={onWriteConnectionNote}
        onConnectionNoteChange={onConnectionNoteChange}
        isSignedIn={isSignedIn}
        trackedByKey={trackedByKey}
        savingTrackerKeys={savingTrackerKeys}
        onSelectTrackerStatus={onSelectTrackerStatus}
        onRequestSignIn={onRequestSignIn}
      />

      <SearchDetailsPanel
        diagnostics={result.diagnostics}
        hiddenOlderCount={hiddenOlderCount}
        includeOlderJobs={includeOlderJobs}
        totalMatches={result.matches.length}
        onToggleIncludeOlder={handleToggleIncludeOlder}
      />

      <div className="mt-6 flex flex-col lg:flex-row gap-7 items-start">
        <aside className="hidden lg:block w-[260px] shrink-0 sticky top-[76px] max-h-[calc(100vh-96px)] overflow-y-auto">
          <FilterSidebar
            filters={filters}
            counts={facetCounts}
            availableLocations={availableLocations}
            availableSources={availableSources}
            activeFilterCount={activeFilterCount}
            onChange={setFilters}
            onClearAll={() => setFilters(EMPTY_FILTERS)}
          />
        </aside>

        {mobileFiltersOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Filter matches"
          >
            <button
              type="button"
              aria-label="Close filters"
              onClick={() => setMobileFiltersOpen(false)}
              className="fixed inset-0 bg-[#0F172A]/45 cursor-default"
            />
            <div className="fixed inset-x-0 bottom-0 top-10 sm:top-16 flex flex-col rounded-t-2xl bg-white border-t border-[#E2E6EC]">
              <div className="w-10 h-1 rounded-sm bg-[#CBD5E1] mx-auto mt-2.5 mb-1 shrink-0" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[#E2E6EC] shrink-0">
                <h2 className="text-[16px] font-semibold text-[#0F172A]">Filters</h2>
                <div className="flex items-center gap-1">
                  {draftActiveFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters(EMPTY_FILTERS)}
                      className="inline-flex items-center justify-center px-3 min-h-[44px] text-[14px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap"
                    >
                      Clear ({draftActiveFilterCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileFiltersOpen(false)}
                    aria-label="Close filters"
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 text-[#475569] hover:text-[#0F172A]"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3">
                <FilterSidebar
                  variant="sheet"
                  filters={draftFilters}
                  counts={draftFacetCounts}
                  availableLocations={availableLocations}
                  availableSources={availableSources}
                  activeFilterCount={draftActiveFilterCount}
                  onChange={setDraftFilters}
                  onClearAll={() => setDraftFilters(EMPTY_FILTERS)}
                />
              </div>

              <div className="border-t border-[#E2E6EC] bg-white px-4 pt-3 pb-safe flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleApplyMobileFilters}
                  className="flex-1 inline-flex items-center justify-center rounded-md bg-[#1E40AF] px-4 py-2.5 text-[15px] font-medium text-white hover:bg-[#1E3A8A] transition-colors min-h-[48px] tabular-nums"
                >
                  Apply — {draftMatchCount} {draftMatchCount === 1 ? "result" : "results"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1 w-full">
          <div className="flex flex-col gap-3 pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-[#334155]">
                <button
                  type="button"
                  onClick={handleOpenMobileFilters}
                  aria-expanded={mobileFiltersOpen}
                  className="lg:hidden inline-flex items-center justify-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap min-h-[44px]"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
                </button>

                <span className="font-medium text-[#0F172A] tabular-nums">
                  {result.matches.length === 0
                    ? "0 matches found"
                    : filteredMatches.length === result.matches.length
                      ? `Showing ${filteredMatches.length} ${
                          filteredMatches.length === 1 ? "match" : "matches"
                        }`
                      : `Showing ${filteredMatches.length} of ${result.matches.length} matches`}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="results-sort" className="text-[12.5px] text-[#64748B] whitespace-nowrap">
                  Sort
                </label>
                <select
                  id="results-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[16px] sm:text-[13px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none min-h-[44px] sm:min-h-[38px]"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-5 gap-y-0.5 border-t border-[#EDF0F4] pt-2">
              <label
                className={`inline-flex items-center gap-2.5 text-[14px] sm:text-[13px] text-[#334155] min-h-[44px] sm:min-h-[34px] select-none ${
                  isRefreshing ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:text-[#0F172A]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={includeOutsideBackground}
                  disabled={isRefreshing}
                  onChange={(e) => onToggleOutsideBackground(e.target.checked)}
                  className="h-[18px] w-[18px] sm:h-3.5 sm:w-3.5 rounded-sm accent-[#1E40AF] shrink-0"
                />
                <span>Also show roles outside my background</span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-[14px] sm:text-[13px] text-[#334155] hover:text-[#0F172A] cursor-pointer min-h-[44px] sm:min-h-[34px] select-none">
                <input
                  type="checkbox"
                  checked={includeOlderJobs}
                  onChange={(e) => handleToggleIncludeOlder(e.target.checked)}
                  className="h-[18px] w-[18px] sm:h-3.5 sm:w-3.5 rounded-sm accent-[#1E40AF] shrink-0"
                />
                <span>Include older jobs</span>
              </label>

              {isSignedIn && (hiddenTrackedCount > 0 || showHiddenJobs) && (
                <label className="inline-flex items-center gap-2.5 text-[14px] sm:text-[13px] text-[#334155] hover:text-[#0F172A] cursor-pointer min-h-[44px] sm:min-h-[34px] select-none">
                  <input
                    type="checkbox"
                    checked={showHiddenJobs}
                    onChange={(e) => setShowHiddenJobs(e.target.checked)}
                    className="h-[18px] w-[18px] sm:h-3.5 sm:w-3.5 rounded-sm accent-[#1E40AF] shrink-0"
                  />
                  <span className="tabular-nums">
                    Show hidden jobs ({hiddenTrackedCount} hidden)
                  </span>
                </label>
              )}

              {isFindingContacts && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums text-[#1E40AF] sm:ml-auto py-1"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>
                    Finding contacts: {contactProgress.done} of {contactProgress.total}
                  </span>
                </span>
              )}
            </div>

            {((!includeOlderJobs && hiddenOlderCount > 0) ||
              (!includeOutsideBackground && hiddenOutsideCount > 0) ||
              (isSignedIn && !showHiddenJobs && hiddenTrackedCount > 0) ||
              hiddenByDefaultJobTypeCount > 0) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#64748B] tabular-nums">
                {isSignedIn && !showHiddenJobs && hiddenTrackedCount > 0 && (
                  <span>{hiddenTrackedCount} hidden</span>
                )}
                {!includeOlderJobs && hiddenOlderCount > 0 && (
                  <span>{hiddenOlderCount} older than 30 days hidden</span>
                )}
                {!includeOutsideBackground && hiddenOutsideCount > 0 && (
                  <span>
                    {hiddenOutsideCount}{" "}
                    {hiddenOutsideCount === 1 ? "role" : "roles"} outside your background hidden
                  </span>
                )}
                {hiddenByDefaultJobTypeCount > 0 && (
                  <span>
                    Showing Internship &amp; Full-time by default — {hiddenByDefaultJobTypeCount}{" "}
                    more in other job types
                  </span>
                )}
              </div>
            )}
          </div>

          {result.matches.length > 0 && result.matches.length < 30 && (
            <p className="mb-3 text-[12.5px] text-[#64748B] tabular-nums">
              Showing all {result.matches.length} India{" "}
              {result.matches.length === 1 ? "opening" : "openings"} found after basic checks. Check
              Search details above for per-source counts, or broaden your locations.
            </p>
          )}

          {filteredMatches.length === 0 ? (
            <div className="rounded-md border border-[#E2E6EC] bg-white px-5 sm:px-6 py-10 sm:py-12 text-center">
              {result.matches.length > 0 &&
              baseMatches.length === 0 &&
              isSignedIn &&
              !showHiddenJobs &&
              hiddenTrackedCount > 0 ? (
                <>
                  <p className="text-[15.5px] font-semibold text-[#0F172A]">
                    All {hiddenTrackedCount} matched{" "}
                    {hiddenTrackedCount === 1 ? "job is" : "jobs are"} hidden
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#475569] max-w-[46ch] mx-auto">
                    Jobs marked Applied, Interview, Offer, Rejected, or Not interested are hidden from search results by default.
                  </p>
                  <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setShowHiddenJobs(true)}
                      className="inline-flex items-center justify-center w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] whitespace-nowrap min-h-[44px]"
                    >
                      Show hidden jobs
                    </button>
                    <button
                      type="button"
                      onClick={onOpenApplications}
                      className="inline-flex items-center justify-center w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap min-h-[44px]"
                    >
                      Open My Applications
                    </button>
                  </div>
                </>
              ) : result.matches.length > 0 &&
              baseMatches.length === 0 &&
              !includeOlderJobs &&
              hiddenOlderCount > 0 &&
              hiddenOutsideCount === 0 ? (
                <>
                  <p className="text-[15.5px] font-semibold text-[#0F172A]">
                    All {hiddenOlderCount} matched{" "}
                    {hiddenOlderCount === 1 ? "job is" : "jobs are"} older than 30 days
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#475569]">
                    Jobs posted more than 30 days ago are hidden by default.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleToggleIncludeOlder(true)}
                    className="mt-5 inline-flex items-center justify-center w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] whitespace-nowrap min-h-[44px]"
                  >
                    Include older jobs
                  </button>
                </>
              ) : result.matches.length > 0 &&
                baseMatches.length === 0 &&
                !includeOutsideBackground &&
                hiddenOutsideCount > 0 ? (
                <>
                  <p className="text-[15.5px] font-semibold text-[#0F172A]">
                    {hiddenOutsideCount}{" "}
                    {hiddenOutsideCount === 1 ? "role is" : "roles are"} outside your background
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#475569] max-w-[46ch] mx-auto">
                    Roles in other fields are hidden by default. Turn on outside-background roles to
                    see matches based on transferable skills.
                  </p>
                  <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      disabled={isRefreshing}
                      onClick={() => onToggleOutsideBackground(true)}
                      className="inline-flex items-center justify-center w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                    >
                      Show roles outside my background
                    </button>
                    {!includeOlderJobs && hiddenOlderCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleToggleIncludeOlder(true)}
                        className="inline-flex items-center justify-center w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap min-h-[44px]"
                      >
                        Include older jobs
                      </button>
                    )}
                  </div>
                </>
              ) : result.matches.length > 0 && activeFilterCount > 0 ? (
                <>
                  <p className="text-[15.5px] font-semibold text-[#0F172A]">
                    No matches fit the active filters
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#475569]">
                    Try clearing one or more filters
                    {!includeOlderJobs && hiddenOlderCount > 0
                      ? " or including jobs older than 30 days."
                      : "."}
                  </p>
                  <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setFilters(EMPTY_FILTERS)}
                      className="inline-flex items-center justify-center w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] whitespace-nowrap min-h-[44px]"
                    >
                      Clear all filters
                    </button>
                    {!includeOlderJobs && hiddenOlderCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleToggleIncludeOlder(true)}
                        className="inline-flex items-center justify-center w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap min-h-[44px]"
                      >
                        Include older jobs
                      </button>
                    )}
                    {!includeOutsideBackground && hiddenOutsideCount > 0 && (
                      <button
                        type="button"
                        disabled={isRefreshing}
                        onClick={() => onToggleOutsideBackground(true)}
                        className="inline-flex items-center justify-center w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                      >
                        Show roles outside my background
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[15.5px] font-semibold text-[#0F172A]">
                    No matching openings found right now
                  </p>
                  <p className="mt-1.5 text-[13.5px] text-[#475569] max-w-[46ch] mx-auto">
                    We only show roles aligned with your experience range and selected India
                    locations. Try widening your city selection, switching company type to All,
                    showing roles outside your background, or checking more openings.
                  </p>
                  <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => onEditSearch(2)}
                      className="inline-flex items-center justify-center w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] whitespace-nowrap min-h-[44px]"
                    >
                      Edit search preferences
                    </button>
                    {!includeOutsideBackground && (
                      <button
                        type="button"
                        disabled={isRefreshing}
                        onClick={() => onToggleOutsideBackground(true)}
                        className="inline-flex items-center justify-center w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                      >
                        Show roles outside my background
                      </button>
                    )}
                    {result.hasMoreCandidates && (
                      <button
                        type="button"
                        onClick={onLoadMore}
                        disabled={isLoadingMore}
                        className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 whitespace-nowrap min-h-[44px]"
                      >
                        {isLoadingMore && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>Check more openings</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-md border border-[#E2E6EC] bg-white divide-y divide-[#E2E6EC] overflow-hidden">
              {filteredMatches.map((match) => {
                const trackerKey = buildJobTrackerKey(match.companyName, match.role, match.location);
                return (
                  <MatchRow
                    key={match.postId}
                    match={match}
                    isExpanded={expandedIds.has(match.postId)}
                    onToggle={() => toggleExpanded(match.postId)}
                    draft={draftsByPostId[match.postId] ?? null}
                    isGeneratingDraft={
                      busyDraft?.postId === match.postId && busyDraft.mode === "draft"
                    }
                    isShorteningDraft={
                      busyDraft?.postId === match.postId && busyDraft.mode === "shorten"
                    }
                    draftError={draftErrorsByPostId[match.postId] ?? null}
                    isAnotherDraftBusy={busyDraft !== null && busyDraft.postId !== match.postId}
                    repoNames={repoNames}
                    projectSummaries={projectSummaries}
                    primarySkill={primarySkill}
                    onDraftEmail={() => onDraftEmail(match)}
                    onDraftChange={(next) => onDraftChange(match.postId, next)}
                    onShortenDraft={() => onShortenDraft(match)}
                    connectionNote={notesByPostId[match.postId] ?? null}
                    isGeneratingNote={busyNotePostId === match.postId}
                    noteError={noteErrorsByPostId[match.postId] ?? null}
                    isAnotherNoteBusy={busyNotePostId !== null && busyNotePostId !== match.postId}
                    onWriteConnectionNote={() => onWriteConnectionNote(match)}
                    onConnectionNoteChange={(next) => onConnectionNoteChange(match.postId, next)}
                    isSignedIn={isSignedIn}
                    trackedJob={trackedByKey.get(trackerKey) ?? null}
                    isSavingTracker={savingTrackerKeys.has(trackerKey)}
                    onSelectTrackerStatus={(status) => onSelectTrackerStatus(match, status)}
                    onRequestSignIn={onRequestSignIn}
                  />
                );
              })}
            </div>
          )}

          {result.hasMoreCandidates && filteredMatches.length > 0 && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore || isRefreshing}
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-6 py-2.5 text-[15px] sm:text-[14px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[48px]"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF]" aria-hidden="true" />
                    <span>Checking more openings...</span>
                  </>
                ) : (
                  <span>Load more</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
