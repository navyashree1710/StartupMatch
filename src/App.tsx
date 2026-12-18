import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { ChevronRight } from "lucide-react";
import { auth, googleProvider } from "./firebase.ts";
import {
  clearEnsuredUserCache,
  deleteAllUserData,
  deleteTrackedJob,
  ensureUserAccountDoc,
  subscribeToTrackedJobs,
  updateTrackedJobNotes,
  updateTrackedJobStatusAndDate,
  upsertTrackedJob,
} from "./services/trackerService.ts";
import type {
  ApiErrorResponse,
  BuiltProfile,
  CompanySearchResponse,
  CompanyTypeFilter,
  ConnectionNoteResponse,
  ContactLookupResponse,
  ContactPerson,
  ContactSourceType,
  EmailDraft,
  MatchSearchResult,
  SearchProgressEvent,
  StartupMatchItem,
} from "./types.ts";
import type { ExperienceLevel } from "./utils/experience.ts";
import type { IndiaLocation } from "./utils/location.ts";
import {
  buildJobTrackerKey,
  isHiddenTrackerStatus,
  type TrackedJob,
  type TrackerStatus,
} from "./utils/tracker.ts";
import {
  normalizeCompanyDedupeKey,
  normalizeCompanyKey,
  normalizeTitleDedupeKey,
  normalizeUrlDedupeKey,
} from "./utils/validation.ts";
import { AccountMenu } from "./components/AccountMenu.tsx";
import { AppliedDateModal, type AppliedModalTarget } from "./components/AppliedDateModal.tsx";
import { IntakeFlow, type IntakeStep } from "./components/IntakeFlow.tsx";
import { LandingPage } from "./components/LandingPage.tsx";
import { MyApplicationsPage } from "./components/MyApplicationsPage.tsx";
import { ResultsWorkspace } from "./components/ResultsWorkspace.tsx";
import { SignInPromptModal } from "./components/SignInPromptModal.tsx";

type AppView = "landing" | "intake" | "results" | "applications";

interface ContactCacheEntry {
  contactEmail: string | null;
  contactSource: ContactSourceType | null;
  contactPerson: ContactPerson | null;
  contactPeople: ContactPerson[];
}

const CONTACT_LOOKUP_CONCURRENCY = 3;

function purgeLegacyBrowserKeys(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.toLowerCase().startsWith("startupmatch")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

function mergeMatchResults(
  previous: MatchSearchResult,
  incoming: MatchSearchResult
): { merged: MatchSearchResult; addedCount: number } {
  const seenIds = new Set(previous.matches.map((m) => m.postId));
  const seenUrls = new Set(
    previous.matches.map((m) => normalizeUrlDedupeKey(m.sourceUrl)).filter(Boolean)
  );
  const seenPairs = new Set(
    previous.matches
      .map((m) => {
        const company = normalizeCompanyDedupeKey(m.companyName);
        const title = normalizeTitleDedupeKey(m.role);
        return company && title ? `${company}::${title}` : "";
      })
      .filter(Boolean)
  );

  const appended: StartupMatchItem[] = [];
  for (const match of incoming.matches) {
    if (seenIds.has(match.postId)) continue;
    const urlKey = normalizeUrlDedupeKey(match.sourceUrl);
    if (urlKey && seenUrls.has(urlKey)) continue;
    const companyKey = normalizeCompanyDedupeKey(match.companyName);
    const titleKey = normalizeTitleDedupeKey(match.role);
    const pairKey = companyKey && titleKey ? `${companyKey}::${titleKey}` : "";
    if (pairKey && seenPairs.has(pairKey)) continue;

    seenIds.add(match.postId);
    if (urlKey) seenUrls.add(urlKey);
    if (pairKey) seenPairs.add(pairKey);
    appended.push(match);
  }

  return {
    addedCount: appended.length,
    merged: {
      ...incoming,
      postsReviewed: previous.postsReviewed + incoming.postsReviewed,
      totalCandidatesAvailable: Math.max(
        previous.totalCandidatesAvailable,
        incoming.totalCandidatesAvailable
      ),
      batchesProcessed: previous.batchesProcessed + incoming.batchesProcessed,
      reviewedIds: Array.from(new Set([...previous.reviewedIds, ...incoming.reviewedIds])),
      sourceCounts: {
        ats: previous.sourceCounts.ats + incoming.sourceCounts.ats,
        atsBoardsChecked: Math.max(
          previous.sourceCounts.atsBoardsChecked,
          incoming.sourceCounts.atsBoardsChecked
        ),
        adzuna: previous.sourceCounts.adzuna + incoming.sourceCounts.adzuna,
        adzunaConfigured:
          previous.sourceCounts.adzunaConfigured || incoming.sourceCounts.adzunaConfigured,
        googleSearch: previous.sourceCounts.googleSearch + incoming.sourceCounts.googleSearch,
        hackerNews: previous.sourceCounts.hackerNews + incoming.sourceCounts.hackerNews,
      },
      sourceWarnings: Array.from(
        new Set([...previous.sourceWarnings, ...incoming.sourceWarnings])
      ),
      unmatchedCustomBoards: Array.from(
        new Set([...previous.unmatchedCustomBoards, ...incoming.unmatchedCustomBoards])
      ),
      hnThreadTitle: previous.hnThreadTitle ?? incoming.hnThreadTitle,
      diagnostics: {
        ...previous.diagnostics,
        sources: previous.diagnostics.sources,
        removedByCompanyType:
          previous.diagnostics.removedByCompanyType + incoming.diagnostics.removedByCompanyType,
        removedByOther:
          previous.diagnostics.removedByOther + incoming.diagnostics.removedByOther,
        totalScored: previous.diagnostics.totalScored + incoming.diagnostics.totalScored,
      },
      includeOutsideBackground:
        previous.includeOutsideBackground || incoming.includeOutsideBackground,
      matches: [...previous.matches, ...appended],
    },
  };
}

export default function App() {
  const [view, setView] = useState<AppView>("landing");
  const [intakeStep, setIntakeStep] = useState<IntakeStep>(1);

  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");

  const [profile, setProfile] = useState<BuiltProfile | null>(null);
  const [profileInputsDirty, setProfileInputsDirty] = useState(false);
  const [isBuildingProfile, setIsBuildingProfile] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("0-1 years");
  const [selectedLocations, setSelectedLocations] = useState<IndiaLocation[]>(["All India"]);
  const [customCity, setCustomCity] = useState("");
  const [companyTypeFilter, setCompanyTypeFilter] = useState<CompanyTypeFilter>("All");
  const [customBoards, setCustomBoards] = useState("");
  const [includeOutsideBackground, setIncludeOutsideBackground] = useState(false);

  const [searchResult, setSearchResult] = useState<MatchSearchResult | null>(null);
  const [searchSessionId, setSearchSessionId] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchProgress, setSearchProgress] = useState<SearchProgressEvent | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [draftsByPostId, setDraftsByPostId] = useState<Record<string, EmailDraft>>({});
  const [busyDraft, setBusyDraft] = useState<{
    postId: string;
    mode: "draft" | "shorten";
  } | null>(null);
  const [draftErrorsByPostId, setDraftErrorsByPostId] = useState<Record<string, string>>({});
  const [notesByPostId, setNotesByPostId] = useState<Record<string, string>>({});
  const [busyNotePostId, setBusyNotePostId] = useState<string | null>(null);
  const [noteErrorsByPostId, setNoteErrorsByPostId] = useState<Record<string, string>>({});

  const [contactProgress, setContactProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  const [companySearchResult, setCompanySearchResult] = useState<CompanySearchResponse | null>(
    null
  );
  const [isSearchingCompany, setIsSearchingCompany] = useState(false);
  const [companySearchError, setCompanySearchError] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signInPromptOpen, setSignInPromptOpen] = useState(false);

  const [trackedJobs, setTrackedJobs] = useState<TrackedJob[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [savingTrackerKeys, setSavingTrackerKeys] = useState<Set<string>>(() => new Set());
  const [trackerToast, setTrackerToast] = useState<string | null>(null);
  const [appliedModalTarget, setAppliedModalTarget] = useState<AppliedModalTarget | null>(null);
  const [appliedModalMatch, setAppliedModalMatch] = useState<StartupMatchItem | null>(null);
  const [appliedModalSaving, setAppliedModalSaving] = useState(false);
  const [appliedModalError, setAppliedModalError] = useState<string | null>(null);

  const contactCacheRef = useRef<Map<string, ContactCacheEntry>>(new Map());
  const searchAbortRef = useRef<AbortController | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const companySearchAbortRef = useRef<AbortController | null>(null);
  const lookupRunIdRef = useRef(0);
  const companySearchRunIdRef = useRef(0);
  const searchSessionIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    purgeLegacyBrowserKeys();
    return () => {
      searchAbortRef.current?.abort();
      lookupAbortRef.current?.abort();
      companySearchAbortRef.current?.abort();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthError(null);
        setSignInPromptOpen(false);
      } else {
        clearEnsuredUserCache();
        setTrackedJobs([]);
        setTrackerLoading(false);
        setTrackerError(null);
        setAppliedModalTarget(null);
        setAppliedModalMatch(null);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setTrackerLoading(true);
    setTrackerError(null);

    void ensureUserAccountDoc(user).catch(() => {
      if (active) {
        setTrackerError("Could not initialize your account record. Please try again.");
      }
    });

    const unsubscribe = subscribeToTrackedJobs(
      user.uid,
      (jobs) => {
        if (!active) return;
        setTrackedJobs(jobs);
        setTrackerLoading(false);
        setTrackerError(null);
      },
      () => {
        if (!active) return;
        setTrackerLoading(false);
        setTrackerError("Could not load your saved applications right now. Please refresh.");
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user]);

  const trackedByKey = useMemo(() => {
    const map = new Map<string, TrackedJob>();
    for (const job of trackedJobs) {
      map.set(job.jobKey, job);
    }
    return map;
  }, [trackedJobs]);

  const showToast = useCallback((message: string) => {
    setTrackerToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setTrackerToast(null);
      toastTimerRef.current = null;
    }, 5000);
  }, []);

  const handleSignInWithGoogle = useCallback(async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setSignInPromptOpen(false);
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        // User closed popup intentionally; keep quiet.
      } else if (code === "auth/popup-blocked") {
        setAuthError("Pop-up was blocked by your browser. Please allow pop-ups and try again.");
      } else {
        setAuthError("Could not sign in with Google right now. Please try again.");
      }
    } finally {
      setAuthBusy(false);
    }
  }, [authBusy]);

  const handleSignOut = useCallback(async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      clearEnsuredUserCache();
      setTrackerToast(null);
    } catch {
      setAuthError("Could not sign out right now. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }, [authBusy]);

  const handleDeleteMyData = useCallback(async () => {
    if (!user) return;
    await deleteAllUserData(user);
    setTrackedJobs([]);
    setTrackerToast(null);
    if (view === "applications") {
      setView("landing");
    }
  }, [user, view]);

  const setKeySaving = useCallback((key: string, saving: boolean) => {
    setSavingTrackerKeys((prev) => {
      const next = new Set(prev);
      if (saving) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const handleSelectTrackerStatusForMatch = useCallback(
    async (match: StartupMatchItem, status: TrackerStatus | null) => {
      if (!user) {
        setSignInPromptOpen(true);
        return;
      }
      const key = buildJobTrackerKey(match.companyName, match.role, match.location);
      const existing = trackedByKey.get(key) ?? null;

      if (status === "Applied") {
        setAppliedModalError(null);
        setAppliedModalMatch(match);
        setAppliedModalTarget({
          company: match.companyName,
          title: match.role,
          location: match.location,
          initialDate: existing?.date,
          initialNotes: existing?.notes,
          mode: "match",
        });
        return;
      }

      if (status === null) {
        if (!existing) return;
        setKeySaving(key, true);
        try {
          await deleteTrackedJob(user, existing.id);
          showToast(`Removed ${match.role} from your tracker.`);
        } catch {
          showToast("Could not remove that job from your tracker. Please try again.");
        } finally {
          setKeySaving(key, false);
        }
        return;
      }

      setKeySaving(key, true);
      try {
        await upsertTrackedJob(user, {
          company: match.companyName,
          title: match.role,
          location: match.location,
          applyLink: match.applyUrl,
          sourceUrl: match.sourceUrl,
          source: match.sourceLabel,
          status,
        });
        if (isHiddenTrackerStatus(status)) {
          showToast(`Marked as ${status} and hidden from search results.`);
        } else {
          showToast(`Saved ${match.role} to My Applications.`);
        }
      } catch {
        showToast("Could not update your tracker right now. Please try again.");
      } finally {
        setKeySaving(key, false);
      }
    },
    [user, trackedByKey, setKeySaving, showToast]
  );

  const handleRequestAppliedModalForTracked = useCallback((job: TrackedJob) => {
    setAppliedModalError(null);
    setAppliedModalMatch(null);
    setAppliedModalTarget({
      company: job.company,
      title: job.title,
      location: job.location,
      initialDate: job.date,
      initialNotes: job.notes,
      mode: "tracked",
      trackedId: job.id,
    });
  }, []);

  const handleConfirmAppliedModal = useCallback(
    async (date: string, notes: string) => {
      if (!user || !appliedModalTarget || appliedModalSaving) return;
      setAppliedModalSaving(true);
      setAppliedModalError(null);
      try {
        if (appliedModalTarget.mode === "match" && appliedModalMatch) {
          await upsertTrackedJob(user, {
            company: appliedModalMatch.companyName,
            title: appliedModalMatch.role,
            location: appliedModalMatch.location,
            applyLink: appliedModalMatch.applyUrl,
            sourceUrl: appliedModalMatch.sourceUrl,
            source: appliedModalMatch.sourceLabel,
            status: "Applied",
            date,
            notes,
          });
          showToast(`Marked ${appliedModalMatch.role} as Applied and hidden from results.`);
        } else if (appliedModalTarget.mode === "tracked" && appliedModalTarget.trackedId) {
          await updateTrackedJobStatusAndDate(user, appliedModalTarget.trackedId, "Applied", date);
          if (notes.trim() !== (appliedModalTarget.initialNotes ?? "").trim()) {
            await updateTrackedJobNotes(user, appliedModalTarget.trackedId, notes);
          }
        }
        setAppliedModalTarget(null);
        setAppliedModalMatch(null);
      } catch {
        setAppliedModalError("Could not save as Applied right now. Please try again.");
      } finally {
        setAppliedModalSaving(false);
      }
    },
    [user, appliedModalTarget, appliedModalMatch, appliedModalSaving, showToast]
  );

  const handleUpdateTrackedStatusAndDate = useCallback(
    async (id: string, status: TrackerStatus, date: string) => {
      if (!user) return;
      await updateTrackedJobStatusAndDate(user, id, status, date);
    },
    [user]
  );

  const handleUpdateTrackedNotes = useCallback(
    async (id: string, notes: string) => {
      if (!user) return;
      await updateTrackedJobNotes(user, id, notes);
    },
    [user]
  );

  const handleRemoveTrackedJob = useCallback(
    async (id: string) => {
      if (!user) return;
      await deleteTrackedJob(user, id);
    },
    [user]
  );

  const applyCompanyContactUpdate = useCallback(
    (companyKey: string, entry: ContactCacheEntry) => {
      const updateList = (matches: StartupMatchItem[]): StartupMatchItem[] | null => {
        let changed = false;
        const nextMatches = matches.map((match) => {
          if (normalizeCompanyKey(match.companyName) !== companyKey) return match;
          const nextEmail = match.contactEmail || entry.contactEmail;
          const nextSource = match.contactEmail ? match.contactSource : entry.contactSource;
          const nextPeople =
            entry.contactPeople.length > 0
              ? entry.contactPeople
              : match.contactPeople && match.contactPeople.length > 0
                ? match.contactPeople
                : entry.contactPerson
                  ? [entry.contactPerson]
                  : match.contactPerson
                    ? [match.contactPerson]
                    : [];
          const nextPerson = match.contactPerson || entry.contactPerson || nextPeople[0] || null;
          if (
            match.contactChecked &&
            match.contactEmail === nextEmail &&
            match.contactSource === nextSource &&
            match.contactPerson === nextPerson &&
            match.contactPeople.length === nextPeople.length
          ) {
            return match;
          }
          changed = true;
          return {
            ...match,
            contactEmail: nextEmail,
            contactSource: nextSource,
            contactPerson: nextPerson,
            contactPeople: nextPeople,
            contactChecked: true,
          };
        });
        return changed ? nextMatches : null;
      };

      setSearchResult((prev) => {
        if (!prev) return prev;
        const nextMatches = updateList(prev.matches);
        return nextMatches ? { ...prev, matches: nextMatches } : prev;
      });

      setCompanySearchResult((prev) => {
        if (!prev) return prev;
        const nextMatches = updateList(prev.matches);
        return nextMatches ? { ...prev, matches: nextMatches } : prev;
      });
    },
    []
  );

  const runContactLookups = useCallback(
    async (matches: StartupMatchItem[], runId: number) => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;

      const byCompany = new Map<
        string,
        {
          companyName: string;
          companyWebsite: string | null;
          location: string;
          skipEmailSearch: boolean;
        }
      >();

      for (const match of matches) {
        if (match.contactChecked) continue;
        const key = normalizeCompanyKey(match.companyName);
        if (!key) continue;

        const cached = contactCacheRef.current.get(key);
        if (cached) {
          applyCompanyContactUpdate(key, cached);
          continue;
        }

        const hasEmailAlready = Boolean(match.contactEmail && match.contactSource);
        const existing = byCompany.get(key);
        if (!existing) {
          byCompany.set(key, {
            companyName: match.companyName,
            companyWebsite: match.companyWebsite,
            location: match.location,
            skipEmailSearch: hasEmailAlready,
          });
        } else {
          if (!existing.companyWebsite && match.companyWebsite) {
            existing.companyWebsite = match.companyWebsite;
          }
          if (!hasEmailAlready) {
            existing.skipEmailSearch = false;
          }
        }
      }

      const queue = Array.from(byCompany.entries()).map(([companyKey, info]) => ({
        companyKey,
        ...info,
      }));

      if (queue.length === 0) {
        if (lookupRunIdRef.current === runId) {
          setContactProgress({ done: 0, total: 0 });
        }
        return;
      }

      if (lookupRunIdRef.current === runId) {
        setContactProgress({ done: 0, total: queue.length });
      }

      let cursor = 0;
      let done = 0;

      const worker = async () => {
        while (cursor < queue.length) {
          if (controller.signal.aborted || lookupRunIdRef.current !== runId) return;
          const item = queue[cursor];
          cursor += 1;

          try {
            const response = await fetch("/api/matches/find-contact", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                companyName: item.companyName,
                companyWebsite: item.companyWebsite,
                location: item.location,
                skipEmailSearch: item.skipEmailSearch,
              }),
            });

            if (response.ok) {
              const data = (await response.json()) as ContactLookupResponse;
              const people =
                data.contactPeople && data.contactPeople.length > 0
                  ? data.contactPeople
                  : data.contactPerson
                    ? [data.contactPerson]
                    : [];
              const entry: ContactCacheEntry = {
                contactEmail: data.contactEmail ?? null,
                contactSource: data.contactSource ?? null,
                contactPerson: data.contactPerson ?? people[0] ?? null,
                contactPeople: people,
              };
              if (!item.skipEmailSearch || entry.contactEmail) {
                contactCacheRef.current.set(item.companyKey, entry);
              }
              if (lookupRunIdRef.current === runId) {
                applyCompanyContactUpdate(item.companyKey, entry);
              }
            } else if (lookupRunIdRef.current === runId) {
              applyCompanyContactUpdate(item.companyKey, {
                contactEmail: null,
                contactSource: null,
                contactPerson: null,
                contactPeople: [],
              });
            }
          } catch {
            if (controller.signal.aborted || lookupRunIdRef.current !== runId) return;
            applyCompanyContactUpdate(item.companyKey, {
              contactEmail: null,
              contactSource: null,
              contactPerson: null,
              contactPeople: [],
            });
          } finally {
            done += 1;
            if (lookupRunIdRef.current === runId && !controller.signal.aborted) {
              setContactProgress({ done, total: queue.length });
            }
          }
        }
      };

      const workerCount = Math.min(CONTACT_LOOKUP_CONCURRENCY, queue.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    },
    [applyCompanyContactUpdate]
  );

  const handleResumeFileChange = (file: File | null) => {
    setResumeFile(file);
    setBuildError(null);
    if (profile) setProfileInputsDirty(true);
  };

  const handleGithubUrlChange = (value: string) => {
    setGithubUrl(value);
    setBuildError(null);
    if (profile) setProfileInputsDirty(true);
  };

  const handleLinkedinUrlChange = (value: string) => {
    setLinkedinUrl(value);
    setBuildError(null);
    if (profile) setProfileInputsDirty(true);
  };

  const handleBuildProfile = async (): Promise<boolean> => {
    if (!resumeFile) {
      setBuildError("Please upload your resume as a PDF or DOCX file.");
      return false;
    }

    setIsBuildingProfile(true);
    setBuildError(null);

    try {
      const formData = new FormData();
      formData.append("resume", resumeFile);
      formData.append("githubUrl", githubUrl.trim());
      formData.append("linkedinUrl", linkedinUrl.trim());

      const response = await fetch("/api/profile/build", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as BuiltProfile | ApiErrorResponse;
      if (!response.ok || "error" in payload) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Could not build your profile right now. Please try again.";
        setBuildError(message);
        return false;
      }

      setProfile(payload);
      setExperienceLevel(payload.summary.experienceLevel);
      setProfileInputsDirty(false);
      return true;
    } catch {
      setBuildError("Could not reach the server while building your profile. Please try again.");
      return false;
    } finally {
      setIsBuildingProfile(false);
    }
  };

  const runMatchSearch = async (isLoadMore = false, overrideIncludeOutside?: boolean) => {
    if (!profile) return;
    if (isLoadMore && !searchResult) return;
    const effectiveIncludeOutside = overrideIncludeOutside ?? includeOutsideBackground;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const nextPage = isLoadMore ? searchPage + 1 : 1;
    const existingCompanyCounts: Record<string, number> = {};
    if (isLoadMore && searchResult) {
      for (const match of searchResult.matches) {
        const key = normalizeCompanyKey(match.companyName);
        if (key) {
          existingCompanyCounts[key] = (existingCompanyCounts[key] ?? 0) + 1;
        }
      }
    }

    setSearchError(null);
    if (isLoadMore) {
      setIsLoadingMore(true);
    } else {
      lookupRunIdRef.current += 1;
      lookupAbortRef.current?.abort();
      companySearchRunIdRef.current += 1;
      companySearchAbortRef.current?.abort();
      setCompanySearchResult(null);
      setIsSearchingCompany(false);
      setCompanySearchError(null);
      setContactProgress({ done: 0, total: 0 });
      setIsSearching(true);
      setSearchProgress({
        type: "progress",
        step: 1,
        totalSteps: 4,
        message: "Scanning public company boards, Adzuna India, Hacker News, and public search...",
        percent: 10,
      });
    }

    try {
      const response = await fetch("/api/matches/find?stream=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          summary: profile.summary,
          githubUsername: profile.githubUsername,
          profileBuiltAt: profile.builtAt,
          repositories: profile.repositories.slice(0, 20),
          locations: selectedLocations,
          customCity,
          experienceLevel,
          companyTypeFilter,
          customBoards,
          includeOutsideBackground: effectiveIncludeOutside,
          isLoadMore,
          page: nextPage,
          excludeIds: isLoadMore && searchResult ? searchResult.reviewedIds : [],
          existingCompanyCounts,
        }),
      });

      const contentType = response.headers.get("content-type") ?? "";
      let finalResult: MatchSearchResult | null = null;

      if (contentType.includes("application/x-ndjson") && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const processLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          const event = JSON.parse(trimmed) as
            | SearchProgressEvent
            | { type: "result"; data: MatchSearchResult }
            | { type: "error"; error?: string };

          if (event.type === "progress") {
            setSearchProgress(event);
          } else if (event.type === "result") {
            finalResult = event.data;
          } else if (event.type === "error") {
            throw new Error(event.error || "Could not finish finding matches. Please try again.");
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (value) {
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              processLine(line);
            }
          }
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              processLine(buffer);
            }
            break;
          }
        }
      } else {
        const payload = (await response.json()) as MatchSearchResult | ApiErrorResponse;
        if (!response.ok || "error" in payload) {
          const message =
            "error" in payload && payload.error
              ? payload.error
              : "Could not find matches right now. Please try again.";
          throw new Error(message);
        }
        finalResult = payload;
      }

      if (!finalResult) {
        throw new Error("The search finished without returning results. Please try again.");
      }

      if (isLoadMore && searchResult) {
        const { merged } = mergeMatchResults(searchResult, finalResult);
        setSearchResult(merged);
        setSearchPage(nextPage);
        lookupRunIdRef.current += 1;
        void runContactLookups(merged.matches, lookupRunIdRef.current);
      } else {
        searchSessionIdRef.current += 1;
        setSearchSessionId(searchSessionIdRef.current);
        setDraftsByPostId({});
        setDraftErrorsByPostId({});
        setBusyDraft(null);
        setNotesByPostId({});
        setNoteErrorsByPostId({});
        setBusyNotePostId(null);
        setSearchResult(finalResult);
        setSearchPage(1);
        setView("results");
        window.scrollTo({ top: 0, behavior: "smooth" });
        lookupRunIdRef.current += 1;
        void runContactLookups(finalResult.matches, lookupRunIdRef.current);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not reach the server while finding matches. Please try again.";
      setSearchError(message);
    } finally {
      if (searchAbortRef.current === controller) {
        setIsSearching(false);
        setIsLoadingMore(false);
      }
    }
  };

  const handleCancelSearch = () => {
    searchAbortRef.current?.abort();
    setIsSearching(false);
    setSearchProgress(null);
  };

  const handleToggleOutsideBackground = (next: boolean) => {
    setIncludeOutsideBackground(next);
    if (next && !searchResult?.includeOutsideBackground) {
      void runMatchSearch(false, true);
    }
  };

  const handleClearCompanySearch = () => {
    companySearchAbortRef.current?.abort();
    companySearchRunIdRef.current += 1;
    setIsSearchingCompany(false);
    setCompanySearchError(null);
    setCompanySearchResult(null);
  };

  const handleSearchCompany = async (companyName: string) => {
    if (!profile) return;
    const trimmed = companyName.trim();
    if (!trimmed) return;

    companySearchAbortRef.current?.abort();
    const controller = new AbortController();
    companySearchAbortRef.current = controller;
    companySearchRunIdRef.current += 1;
    const runId = companySearchRunIdRef.current;

    setIsSearchingCompany(true);
    setCompanySearchError(null);

    try {
      const response = await fetch("/api/matches/search-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          summary: profile.summary,
          githubUsername: profile.githubUsername,
          repositories: profile.repositories.slice(0, 20),
          locations: selectedLocations,
          customCity,
          experienceLevel,
          companyName: trimmed,
        }),
      });

      const payload = (await response.json()) as CompanySearchResponse | ApiErrorResponse;
      if (controller.signal.aborted || companySearchRunIdRef.current !== runId) return;

      if (!response.ok || !("matches" in payload)) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : `Could not search ${trimmed} right now. Please try again.`;
        setCompanySearchError(message);
        return;
      }

      const toLookup = new Map<
        string,
        {
          companyName: string;
          companyWebsite: string | null;
          location: string;
          skipEmailSearch: boolean;
        }
      >();

      const hydratedMatches = payload.matches.map((match) => {
        if (match.contactChecked) return match;
        const key = normalizeCompanyKey(match.companyName);
        if (!key) return match;
        const cached = contactCacheRef.current.get(key);
        if (cached) {
          return {
            ...match,
            contactEmail: match.contactEmail || cached.contactEmail,
            contactSource: match.contactEmail ? match.contactSource : cached.contactSource,
            contactPerson: match.contactPerson || cached.contactPerson,
            contactPeople:
              cached.contactPeople.length > 0 ? cached.contactPeople : match.contactPeople,
            contactChecked: true,
          };
        }
        const hasEmailAlready = Boolean(match.contactEmail && match.contactSource);
        const existing = toLookup.get(key);
        if (!existing) {
          toLookup.set(key, {
            companyName: match.companyName,
            companyWebsite: match.companyWebsite,
            location: match.location,
            skipEmailSearch: hasEmailAlready,
          });
        } else {
          if (!existing.companyWebsite && match.companyWebsite) {
            existing.companyWebsite = match.companyWebsite;
          }
          if (!hasEmailAlready) {
            existing.skipEmailSearch = false;
          }
        }
        return match;
      });

      setCompanySearchResult({ ...payload, matches: hydratedMatches });
      setIsSearchingCompany(false);

      for (const [companyKey, info] of toLookup.entries()) {
        if (controller.signal.aborted || companySearchRunIdRef.current !== runId) return;
        try {
          const contactRes = await fetch("/api/matches/find-contact", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify(info),
          });
          if (controller.signal.aborted || companySearchRunIdRef.current !== runId) return;
          if (contactRes.ok) {
            const data = (await contactRes.json()) as ContactLookupResponse;
            const people =
              data.contactPeople && data.contactPeople.length > 0
                ? data.contactPeople
                : data.contactPerson
                  ? [data.contactPerson]
                  : [];
            const entry: ContactCacheEntry = {
              contactEmail: data.contactEmail ?? null,
              contactSource: data.contactSource ?? null,
              contactPerson: data.contactPerson ?? people[0] ?? null,
              contactPeople: people,
            };
            if (!info.skipEmailSearch || entry.contactEmail) {
              contactCacheRef.current.set(companyKey, entry);
            }
            applyCompanyContactUpdate(companyKey, entry);
          } else {
            applyCompanyContactUpdate(companyKey, {
              contactEmail: null,
              contactSource: null,
              contactPerson: null,
              contactPeople: [],
            });
          }
        } catch {
          if (controller.signal.aborted || companySearchRunIdRef.current !== runId) return;
          applyCompanyContactUpdate(companyKey, {
            contactEmail: null,
            contactSource: null,
            contactPerson: null,
            contactPeople: [],
          });
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (companySearchRunIdRef.current !== runId) return;
      setCompanySearchError(
        `Could not reach the server while searching ${trimmed}. Please try again.`
      );
    } finally {
      if (companySearchRunIdRef.current === runId) {
        setIsSearchingCompany(false);
      }
    }
  };

  const handleDraftEmail = async (match: StartupMatchItem) => {
    if (!profile || busyDraft !== null) return;
    if (!match.contactEmail || !match.contactSource) return;
    const activeSession = searchSessionIdRef.current;

    setBusyDraft({ postId: match.postId, mode: "draft" });
    setDraftErrorsByPostId((prev) => {
      const next = { ...prev };
      delete next[match.postId];
      return next;
    });

    try {
      const response = await fetch("/api/matches/draft-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: profile.summary,
          githubUsername: profile.githubUsername,
          githubUrl: profile.githubUrl,
          linkedinUrl: profile.linkedinUrl,
          repositories: profile.repositories.slice(0, 20),
          companyName: match.companyName,
          role: match.role,
          postText: match.postText,
          contactEmail: match.contactEmail,
          contactSource: match.contactSource,
          contactPersonName: match.contactPerson?.name ?? null,
        }),
      });

      const payload = (await response.json()) as EmailDraft | ApiErrorResponse;
      if (searchSessionIdRef.current !== activeSession) return;

      if (!response.ok || "error" in payload) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Could not draft an email right now. Please try again.";
        setDraftErrorsByPostId((prev) => ({ ...prev, [match.postId]: message }));
        return;
      }

      setDraftsByPostId((prev) => ({ ...prev, [match.postId]: payload }));
    } catch {
      if (searchSessionIdRef.current !== activeSession) return;
      setDraftErrorsByPostId((prev) => ({
        ...prev,
        [match.postId]: "Could not reach the server to draft this email. Please try again.",
      }));
    } finally {
      if (searchSessionIdRef.current === activeSession) {
        setBusyDraft(null);
      }
    }
  };

  const handleShortenDraft = async (match: StartupMatchItem) => {
    if (busyDraft !== null) return;
    const existing = draftsByPostId[match.postId];
    if (!existing) return;
    const activeSession = searchSessionIdRef.current;

    setBusyDraft({ postId: match.postId, mode: "shorten" });
    setDraftErrorsByPostId((prev) => {
      const next = { ...prev };
      delete next[match.postId];
      return next;
    });

    try {
      const response = await fetch("/api/matches/shorten-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: existing.subject,
          body: existing.body,
          companyName: match.companyName,
          role: match.role,
          referencedProject: existing.referencedProject,
          referencedDetail: existing.referencedDetail,
        }),
      });

      const payload = (await response.json()) as EmailDraft | ApiErrorResponse;
      if (searchSessionIdRef.current !== activeSession) return;

      if (!response.ok || "error" in payload) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Could not shorten this email right now. Please try again.";
        setDraftErrorsByPostId((prev) => ({ ...prev, [match.postId]: message }));
        return;
      }

      setDraftsByPostId((prev) => ({
        ...prev,
        [match.postId]: {
          ...existing,
          ...payload,
        },
      }));
    } catch {
      if (searchSessionIdRef.current !== activeSession) return;
      setDraftErrorsByPostId((prev) => ({
        ...prev,
        [match.postId]: "Could not reach the server to shorten this email. Please try again.",
      }));
    } finally {
      if (searchSessionIdRef.current === activeSession) {
        setBusyDraft(null);
      }
    }
  };

  const handleWriteConnectionNote = async (match: StartupMatchItem) => {
    if (!profile || busyNotePostId !== null) return;
    const activeSession = searchSessionIdRef.current;

    setBusyNotePostId(match.postId);
    setNoteErrorsByPostId((prev) => {
      const next = { ...prev };
      delete next[match.postId];
      return next;
    });

    try {
      const response = await fetch("/api/matches/connection-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: profile.summary,
          githubUsername: profile.githubUsername,
          repositories: profile.repositories.slice(0, 20),
          companyName: match.companyName,
          role: match.role,
          postText: match.postText,
        }),
      });

      const payload = (await response.json()) as ConnectionNoteResponse | ApiErrorResponse;
      if (searchSessionIdRef.current !== activeSession) return;

      if (!response.ok || "error" in payload) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Could not write a connection note right now. Please try again.";
        setNoteErrorsByPostId((prev) => ({ ...prev, [match.postId]: message }));
        return;
      }

      setNotesByPostId((prev) => ({ ...prev, [match.postId]: payload.note }));
    } catch {
      if (searchSessionIdRef.current !== activeSession) return;
      setNoteErrorsByPostId((prev) => ({
        ...prev,
        [match.postId]: "Could not reach the server to write this note. Please try again.",
      }));
    } finally {
      if (searchSessionIdRef.current === activeSession) {
        setBusyNotePostId(null);
      }
    }
  };

  const handleStartOver = () => {
    searchAbortRef.current?.abort();
    lookupAbortRef.current?.abort();
    companySearchAbortRef.current?.abort();
    lookupRunIdRef.current += 1;
    companySearchRunIdRef.current += 1;
    searchSessionIdRef.current += 1;
    purgeLegacyBrowserKeys();

    setResumeFile(null);
    setGithubUrl("");
    setLinkedinUrl("");
    setProfile(null);
    setProfileInputsDirty(false);
    setIsBuildingProfile(false);
    setBuildError(null);
    setExperienceLevel("0-1 years");
    setSelectedLocations(["All India"]);
    setCustomCity("");
    setCompanyTypeFilter("All");
    setCustomBoards("");
    setIncludeOutsideBackground(false);
    setSearchResult(null);
    setSearchSessionId(searchSessionIdRef.current);
    setSearchPage(1);
    setIsSearching(false);
    setIsLoadingMore(false);
    setSearchProgress(null);
    setSearchError(null);
    setCompanySearchResult(null);
    setIsSearchingCompany(false);
    setCompanySearchError(null);
    setDraftsByPostId({});
    setBusyDraft(null);
    setDraftErrorsByPostId({});
    setNotesByPostId({});
    setBusyNotePostId(null);
    setNoteErrorsByPostId({});
    setContactProgress({ done: 0, total: 0 });
    setIntakeStep(1);
    setView("landing");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleStartIntake = () => {
    setView("intake");
    if (!profile) {
      setIntakeStep(1);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleResumeSession = () => {
    if (searchResult && profile) {
      setView("results");
    } else {
      setView("intake");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGoHome = () => {
    if (isSearching && view === "intake") {
      handleCancelSearch();
    }
    setView("landing");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleOpenApplications = () => {
    if (isSearching && view === "intake") {
      handleCancelSearch();
    }
    setView("applications");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const hasActiveSession = Boolean(profile || searchResult);
  const isSignedIn = Boolean(user);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A]">
      <header className="sticky top-0 z-30 h-[56px] sm:h-[60px] bg-white/95 backdrop-blur-sm border-b border-[#E2E6EC]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
          <button
            type="button"
            onClick={handleGoHome}
            className="font-display text-[18px] font-bold tracking-[-0.025em] text-[#0F172A] whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center"
          >
            StartupMatch
          </button>

          {view === "landing" ? (
            <nav
              aria-label="Primary"
              className="hidden md:flex items-center gap-8 text-[14px] font-medium text-[#475569]"
            >
              <a
                href="#how-it-works"
                className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                How it works
              </a>
              <a
                href="#sources"
                className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                Sources
              </a>
              <a
                href="#privacy"
                className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                Privacy
              </a>
              <a
                href="#faq"
                className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                FAQ
              </a>
            </nav>
          ) : (
            <nav
              aria-label="Breadcrumb"
              className="hidden sm:flex items-center gap-2 text-[13.5px] text-[#64748B]"
            >
              <button
                type="button"
                onClick={handleGoHome}
                className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                Home
              </button>
              <ChevronRight className="h-3.5 w-3.5 text-[#CBD5E1] shrink-0" aria-hidden="true" />
              {view === "applications" ? (
                <span className="font-medium text-[#0F172A] whitespace-nowrap shrink-0">
                  My Applications
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setView("intake");
                      setIntakeStep(profile ? 2 : 1);
                    }}
                    disabled={view === "intake"}
                    className={`whitespace-nowrap shrink-0 ${
                      view === "intake"
                        ? "font-medium text-[#0F172A] cursor-default"
                        : "hover:text-[#0F172A] transition-colors"
                    }`}
                  >
                    Setup
                  </button>
                  {view === "results" && (
                    <>
                      <ChevronRight
                        className="h-3.5 w-3.5 text-[#CBD5E1] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[#0F172A] whitespace-nowrap shrink-0">
                        Matches
                      </span>
                    </>
                  )}
                </>
              )}
            </nav>
          )}

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {isSignedIn && (
              <button
                type="button"
                onClick={handleOpenApplications}
                aria-current={view === "applications" ? "page" : undefined}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 sm:px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px] tabular-nums ${
                  view === "applications"
                    ? "border-[#1E40AF] bg-[#EFF6FF] text-[#1E40AF]"
                    : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <span className="sm:hidden">Apps</span>
                <span className="hidden sm:inline">My Applications</span>
                <span className="font-mono text-[11.5px] opacity-80">({trackedJobs.length})</span>
              </button>
            )}

            {view === "results" && (
              <button
                type="button"
                onClick={handleStartOver}
                className={`${
                  isSignedIn ? "hidden sm:inline-flex" : "inline-flex"
                } items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-2.5 sm:px-3 py-1.5 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px]`}
              >
                Start over
              </button>
            )}

            {view === "landing" && !isSignedIn && (
              <button
                type="button"
                onClick={handleStartIntake}
                className="hidden sm:inline-flex items-center justify-center rounded-md bg-[#1E40AF] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              >
                Find my matches
              </button>
            )}

            <AccountMenu
              userEmail={user?.email ?? null}
              authReady={authReady}
              authBusy={authBusy}
              trackedCount={trackedJobs.length}
              onSignIn={() => void handleSignInWithGoogle()}
              onSignOut={() => void handleSignOut()}
              onOpenApplications={handleOpenApplications}
              onDeleteMyData={handleDeleteMyData}
              onStartOver={view === "results" ? handleStartOver : undefined}
            />
          </div>
        </div>
      </header>

      {authError && !signInPromptOpen && (
        <div className="bg-[#FEF2F2] border-b border-[#FECACA]">
          <div
            role="alert"
            className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 text-[13px] text-[#991B1B]"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-[12.5px] font-medium underline underline-offset-2 whitespace-nowrap min-h-[44px] sm:min-h-0 px-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === "landing" && (
          <LandingPage
            onStart={handleStartIntake}
            hasActiveSession={hasActiveSession}
            onResumeSession={handleResumeSession}
          />
        )}

        {view === "intake" && (
          <IntakeFlow
            step={intakeStep}
            onStepChange={setIntakeStep}
            resumeFile={resumeFile}
            onResumeFileChange={handleResumeFileChange}
            githubUrl={githubUrl}
            onGithubUrlChange={handleGithubUrlChange}
            linkedinUrl={linkedinUrl}
            onLinkedinUrlChange={handleLinkedinUrlChange}
            profile={profile}
            profileInputsDirty={profileInputsDirty}
            isBuildingProfile={isBuildingProfile}
            buildError={buildError}
            onBuildProfile={handleBuildProfile}
            experienceLevel={experienceLevel}
            onExperienceLevelChange={setExperienceLevel}
            selectedLocations={selectedLocations}
            onSelectedLocationsChange={setSelectedLocations}
            customCity={customCity}
            onCustomCityChange={setCustomCity}
            companyTypeFilter={companyTypeFilter}
            onCompanyTypeFilterChange={setCompanyTypeFilter}
            customBoards={customBoards}
            onCustomBoardsChange={setCustomBoards}
            isSearching={isSearching}
            searchProgress={searchProgress}
            searchError={searchError}
            onStartSearch={() => void runMatchSearch(false)}
            onCancelSearch={handleCancelSearch}
            onGoToResults={
              searchResult && profile
                ? () => {
                    setView("results");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                : undefined
            }
            hasExistingMatches={Boolean(searchResult && profile)}
          />
        )}

        {view === "results" && profile && searchResult && (
          <ResultsWorkspace
            key={searchSessionId}
            profile={profile}
            result={searchResult}
            experienceLevel={experienceLevel}
            selectedLocations={selectedLocations}
            customCity={customCity}
            companyTypeFilter={companyTypeFilter}
            customBoards={customBoards}
            onCustomBoardsChange={setCustomBoards}
            onRefresh={() => void runMatchSearch(false)}
            onLoadMore={() => void runMatchSearch(true)}
            onEditSearch={(targetStep) => {
              setIntakeStep(targetStep);
              setView("intake");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            isRefreshing={isSearching}
            searchProgress={searchProgress}
            isLoadingMore={isLoadingMore}
            searchError={searchError}
            contactProgress={contactProgress}
            draftsByPostId={draftsByPostId}
            busyDraft={busyDraft}
            draftErrorsByPostId={draftErrorsByPostId}
            onDraftEmail={(match) => void handleDraftEmail(match)}
            onDraftChange={(postId, next) =>
              setDraftsByPostId((prev) => ({ ...prev, [postId]: next }))
            }
            onShortenDraft={(match) => void handleShortenDraft(match)}
            notesByPostId={notesByPostId}
            busyNotePostId={busyNotePostId}
            noteErrorsByPostId={noteErrorsByPostId}
            onWriteConnectionNote={(match) => void handleWriteConnectionNote(match)}
            onConnectionNoteChange={(postId, next) =>
              setNotesByPostId((prev) => ({ ...prev, [postId]: next }))
            }
            includeOutsideBackground={includeOutsideBackground}
            onToggleOutsideBackground={handleToggleOutsideBackground}
            companySearchResult={companySearchResult}
            isSearchingCompany={isSearchingCompany}
            companySearchError={companySearchError}
            onSearchCompany={(name) => void handleSearchCompany(name)}
            onClearCompanySearch={handleClearCompanySearch}
            isSignedIn={isSignedIn}
            authBusy={authBusy}
            onSignIn={() => void handleSignInWithGoogle()}
            trackedByKey={trackedByKey}
            savingTrackerKeys={savingTrackerKeys}
            onSelectTrackerStatus={(match, status) =>
              void handleSelectTrackerStatusForMatch(match, status)
            }
            onRequestSignIn={() => setSignInPromptOpen(true)}
            onOpenApplications={handleOpenApplications}
            trackerToast={trackerToast}
            onDismissTrackerToast={() => setTrackerToast(null)}
          />
        )}

        {view === "applications" && (
          <MyApplicationsPage
            isSignedIn={isSignedIn}
            authReady={authReady}
            authBusy={authBusy}
            onSignIn={() => void handleSignInWithGoogle()}
            jobs={trackedJobs}
            loading={trackerLoading}
            error={trackerError}
            hasActiveSession={hasActiveSession}
            onBackToMatches={handleResumeSession}
            onStartSearch={handleStartIntake}
            onRequestAppliedModal={handleRequestAppliedModalForTracked}
            onUpdateStatusAndDate={handleUpdateTrackedStatusAndDate}
            onUpdateNotes={handleUpdateTrackedNotes}
            onRemoveJob={handleRemoveTrackedJob}
          />
        )}
      </main>

      <AppliedDateModal
        target={appliedModalTarget}
        isSaving={appliedModalSaving}
        error={appliedModalError}
        onConfirm={(date, notes) => void handleConfirmAppliedModal(date, notes)}
        onClose={() => {
          if (!appliedModalSaving) {
            setAppliedModalTarget(null);
            setAppliedModalMatch(null);
            setAppliedModalError(null);
          }
        }}
      />

      <SignInPromptModal
        open={signInPromptOpen}
        isBusy={authBusy}
        error={authError}
        onSignIn={() => void handleSignInWithGoogle()}
        onClose={() => {
          if (!authBusy) {
            setSignInPromptOpen(false);
            setAuthError(null);
          }
        }}
      />

      <footer className="border-t border-[#E2E6EC] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px] text-[#64748B]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-display font-semibold text-[#0F172A]">StartupMatch</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span>We don&apos;t store your resume. If you sign in, we save only your job tracker.</span>
          </div>
          <a
            href="https://www.adzuna.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center min-h-[44px] sm:min-h-0 text-[#475569] hover:text-[#0F172A] underline underline-offset-2 decoration-[#CBD5E1] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            Jobs powered by Adzuna
          </a>
        </div>
      </footer>
    </div>
  );
}
