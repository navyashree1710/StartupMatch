import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  daysSinceDate,
  formatTrackerDate,
  isValidDateString,
  needsFollowUp,
  TRACKER_GROUP_ORDER,
  TRACKER_LIMITS,
  TRACKER_STATUS_BADGE_CLASSES,
  TRACKER_STATUSES,
  type TrackedJob,
  type TrackerStatus,
} from "../utils/tracker.ts";
import { isSafeExternalUrl, normalizeUrlDedupeKey } from "../utils/validation.ts";

interface MyApplicationsPageProps {
  isSignedIn: boolean;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  jobs: TrackedJob[];
  loading: boolean;
  error: string | null;
  hasActiveSession: boolean;
  onBackToMatches: () => void;
  onStartSearch: () => void;
  onRequestAppliedModal: (job: TrackedJob) => void;
  onUpdateStatusAndDate: (id: string, status: TrackerStatus, date: string) => Promise<void>;
  onUpdateNotes: (id: string, notes: string) => Promise<void>;
  onRemoveJob: (id: string) => Promise<void>;
}

interface TrackedJobCardProps {
  job: TrackedJob;
  onRequestAppliedModal: (job: TrackedJob) => void;
  onUpdateStatusAndDate: (id: string, status: TrackerStatus, date: string) => Promise<void>;
  onUpdateNotes: (id: string, notes: string) => Promise<void>;
  onRemoveJob: (id: string) => Promise<void>;
}

function formatAppliedAgo(dateStr: string): string | null {
  const days = daysSinceDate(dateStr);
  if (days === null || days < 0) return null;
  if (days === 0) return "today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

function TrackedJobCard({
  job,
  onRequestAppliedModal,
  onUpdateStatusAndDate,
  onUpdateNotes,
  onRemoveJob,
}: TrackedJobCardProps) {
  const [notesDraft, setNotesDraft] = useState(job.notes);
  const [notesDirty, setNotesDirty] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [dateInput, setDateInput] = useState(job.date);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  useEffect(() => {
    if (!notesDirty) {
      setNotesDraft(job.notes);
    }
  }, [job.notes, notesDirty]);

  useEffect(() => {
    setDateInput(job.date);
  }, [job.date]);

  const showFollowUp = needsFollowUp(job);
  const appliedAgo = job.status === "Applied" && job.date ? formatAppliedAgo(job.date) : null;
  const formattedDate = job.date ? formatTrackerDate(job.date) : "";

  const hasSourceUrl = Boolean(job.sourceUrl && isSafeExternalUrl(job.sourceUrl));
  const hasApplyUrl = Boolean(job.applyLink && isSafeExternalUrl(job.applyLink));
  const primaryUrl = hasSourceUrl ? job.sourceUrl : hasApplyUrl ? job.applyLink : "";
  const sameLinks =
    hasSourceUrl &&
    hasApplyUrl &&
    normalizeUrlDedupeKey(job.sourceUrl) === normalizeUrlDedupeKey(job.applyLink);

  const handleStatusChange = async (nextStatus: TrackerStatus) => {
    if (nextStatus === job.status || busyStatus) return;
    setRowError(null);
    if (nextStatus === "Applied" && !job.date) {
      onRequestAppliedModal(job);
      return;
    }
    setBusyStatus(true);
    try {
      await onUpdateStatusAndDate(job.id, nextStatus, job.date);
    } catch {
      setRowError("Could not update the status. Please try again.");
    } finally {
      setBusyStatus(false);
    }
  };

  const handleDateChange = async (nextDate: string) => {
    setDateInput(nextDate);
    setRowError(null);
    if (!nextDate) {
      if (job.status === "Applied") return;
      if (job.date === "") return;
      setBusyStatus(true);
      try {
        await onUpdateStatusAndDate(job.id, job.status, "");
      } catch {
        setDateInput(job.date);
        setRowError("Could not clear the date. Please try again.");
      } finally {
        setBusyStatus(false);
      }
      return;
    }
    if (!isValidDateString(nextDate) || nextDate === job.date) return;
    setBusyStatus(true);
    try {
      await onUpdateStatusAndDate(job.id, job.status, nextDate);
    } catch {
      setDateInput(job.date);
      setRowError("Could not update the date. Please try again.");
    } finally {
      setBusyStatus(false);
    }
  };

  const handleSaveNotes = async () => {
    if (savingNotes || !notesDirty) return;
    const trimmed = notesDraft.trim().slice(0, TRACKER_LIMITS.notes);
    if (trimmed === job.notes.trim()) {
      setNotesDraft(job.notes);
      setNotesDirty(false);
      return;
    }
    setSavingNotes(true);
    setRowError(null);
    try {
      await onUpdateNotes(job.id, trimmed);
      setNotesDraft(trimmed);
      setNotesDirty(false);
      setNotesSaved(true);
      window.setTimeout(() => setNotesSaved(false), 2000);
    } catch {
      setRowError("Could not save your notes. Please try again.");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleRemove = async () => {
    if (removing) return;
    setRemoving(true);
    setRowError(null);
    try {
      await onRemoveJob(job.id);
    } catch {
      setRemoving(false);
      setConfirmRemove(false);
      setRowError("Could not remove this entry. Please try again.");
    }
  };

  const statusSelectId = `app-status-${job.id}`;
  const dateInputId = `app-date-${job.id}`;
  const notesInputId = `app-notes-${job.id}`;

  return (
    <article className="bg-white p-4 sm:p-5 min-w-0">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] whitespace-nowrap ${TRACKER_STATUS_BADGE_CLASSES[job.status]}`}
            >
              {job.status}
            </span>
            {showFollowUp && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] text-[#92400E] whitespace-nowrap">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Follow up?</span>
              </span>
            )}
          </div>

          <h3 className="mt-2 text-[16px] font-semibold text-[#0F172A] leading-snug break-words">
            {job.title}
          </h3>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px] text-[#475569]">
            <span className="font-medium text-[#0F172A] break-words">{job.company}</span>
            {job.location && (
              <>
                <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                <span className="break-words">{job.location}</span>
              </>
            )}
            {job.source && (
              <>
                <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                <span className="break-words">{job.source}</span>
              </>
            )}
          </div>

          {formattedDate && (
            <p className="mt-1.5 text-[12.5px] text-[#64748B] tabular-nums">
              Applied {formattedDate}
              {appliedAgo ? ` (${appliedAgo})` : ""}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-2.5 shrink-0">
          <div className="min-w-0">
            <label
              htmlFor={statusSelectId}
              className="block text-[12px] font-medium text-[#475569] mb-1"
            >
              Status
            </label>
            <div className="relative">
              <select
                id={statusSelectId}
                value={job.status}
                disabled={busyStatus || removing}
                onChange={(e) => void handleStatusChange(e.target.value as TrackerStatus)}
                className="block w-full lg:w-[168px] rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[16px] sm:text-[13px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none disabled:opacity-60 min-h-[44px] sm:min-h-[36px]"
              >
                {TRACKER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(job.status === "Applied" || Boolean(job.date)) && (
            <div className="min-w-0">
              <label
                htmlFor={dateInputId}
                className="block text-[12px] font-medium text-[#475569] mb-1"
              >
                Date applied
              </label>
              <input
                id={dateInputId}
                type="date"
                value={dateInput}
                required={job.status === "Applied"}
                disabled={busyStatus || removing}
                onChange={(e) => void handleDateChange(e.target.value)}
                onBlur={() => {
                  if (job.status === "Applied" && !dateInput) {
                    setDateInput(job.date);
                  }
                }}
                className="block w-full lg:w-[156px] rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[16px] sm:text-[13px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none disabled:opacity-60 min-h-[44px] sm:min-h-[36px]"
              />
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor={notesInputId} className="text-[12.5px] font-medium text-[#334155]">
            Notes
          </label>
          <span className="text-[12px] text-[#64748B]">
            {savingNotes ? (
              <span className="inline-flex items-center gap-1 text-[#1E40AF]">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Saving...
              </span>
            ) : notesSaved ? (
              <span className="inline-flex items-center gap-1 text-[#15803D]">
                <Check className="h-3 w-3" aria-hidden="true" />
                Saved
              </span>
            ) : notesDirty ? (
              "Unsaved changes"
            ) : null}
          </span>
        </div>
        <textarea
          id={notesInputId}
          rows={2}
          value={notesDraft}
          maxLength={TRACKER_LIMITS.notes}
          disabled={removing}
          placeholder="Add referral name, follow-up date, or interview notes..."
          onChange={(e) => {
            setNotesDraft(e.target.value);
            setNotesDirty(true);
            setNotesSaved(false);
          }}
          onBlur={() => {
            if (notesDirty) {
              void handleSaveNotes();
            }
          }}
          className="block w-full rounded-md border border-[#CBD5E1] bg-[#FAFBFD] px-3 py-2 text-[16px] sm:text-[13.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#1E40AF] focus:outline-none resize-y"
        />
        {notesDirty && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={savingNotes}
              onClick={() => void handleSaveNotes()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[13.5px] sm:text-[12.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-60 min-h-[44px] sm:min-h-[34px]"
            >
              {savingNotes && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Save notes</span>
            </button>
          </div>
        )}
      </div>

      {rowError && (
        <p
          role="alert"
          className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#991B1B]"
        >
          {rowError}
        </p>
      )}

      <div className="mt-4 pt-3 border-t border-[#EDF0F4] flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          {primaryUrl && (
            <a
              href={primaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-[13.5px] sm:text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors min-h-[44px] sm:min-h-[34px] max-w-full min-w-0"
            >
              <span className="truncate">
                {job.source ? `View on ${job.source}` : "Original posting"}
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
            </a>
          )}
          {hasApplyUrl && !sameLinks && hasSourceUrl && (
            <a
              href={job.applyLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 w-full sm:w-auto text-[13.5px] sm:text-[13px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] underline underline-offset-2 px-2 py-1.5 min-h-[44px] sm:min-h-[34px] whitespace-nowrap"
            >
              <span>Apply link</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2 sm:justify-end">
          {confirmRemove ? (
            <>
              <button
                type="button"
                disabled={removing}
                onClick={() => void handleRemove()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-md bg-[#B91C1C] px-3.5 py-1.5 text-[13.5px] sm:text-[12.5px] font-medium text-white hover:bg-[#991B1B] disabled:opacity-60 min-h-[44px] sm:min-h-[34px] whitespace-nowrap"
              >
                {removing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Confirm remove</span>
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => setConfirmRemove(false)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-[13.5px] sm:text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 min-h-[44px] sm:min-h-[34px] whitespace-nowrap"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busyStatus || removing}
              onClick={() => setConfirmRemove(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent sm:border-transparent px-3 py-1.5 text-[13.5px] sm:text-[12.5px] font-medium text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-55 transition-colors min-h-[44px] sm:min-h-[34px] whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

type StatusFilter = "All" | "FollowUp" | TrackerStatus;

export function MyApplicationsPage({
  isSignedIn,
  authReady,
  authBusy,
  onSignIn,
  jobs,
  loading,
  error,
  hasActiveSession,
  onBackToMatches,
  onStartSearch,
  onRequestAppliedModal,
  onUpdateStatusAndDate,
  onUpdateNotes,
  onRemoveJob,
}: MyApplicationsPageProps) {
  const [selectedFilter, setSelectedFilter] = useState<StatusFilter>("All");

  const countsByStatus = useMemo(() => {
    const map = new Map<TrackerStatus, number>();
    for (const status of TRACKER_GROUP_ORDER) {
      map.set(status, 0);
    }
    for (const job of jobs) {
      map.set(job.status, (map.get(job.status) ?? 0) + 1);
    }
    return map;
  }, [jobs]);

  const followUpCount = useMemo(
    () => jobs.filter((job) => needsFollowUp(job)).length,
    [jobs]
  );

  useEffect(() => {
    if (selectedFilter === "All") return;
    if (selectedFilter === "FollowUp") {
      if (followUpCount === 0) setSelectedFilter("All");
      return;
    }
    if ((countsByStatus.get(selectedFilter) ?? 0) === 0) {
      setSelectedFilter("All");
    }
  }, [selectedFilter, countsByStatus, followUpCount]);

  const grouped = useMemo(() => {
    const filtered =
      selectedFilter === "All"
        ? jobs
        : selectedFilter === "FollowUp"
          ? jobs.filter((job) => needsFollowUp(job))
          : jobs.filter((job) => job.status === selectedFilter);

    const groups: { status: TrackerStatus; items: TrackedJob[] }[] = [];
    for (const status of TRACKER_GROUP_ORDER) {
      const items = filtered.filter((job) => job.status === status);
      if (items.length > 0) {
        groups.push({ status, items });
      }
    }
    return groups;
  }, [jobs, selectedFilter]);

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b border-[#E2E6EC]">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.625rem,2.4vw,2rem)] font-bold tracking-[-0.025em] text-[#0F172A]">
            My Applications
          </h1>
          <p className="mt-1.5 text-[14px] text-[#475569] tabular-nums">
            {!isSignedIn
              ? "Keep track of roles you saved, applied to, or interviewed for."
              : jobs.length === 0
                ? "No tracked jobs yet."
                : `${jobs.length} tracked ${jobs.length === 1 ? "job" : "jobs"}${
                    followUpCount > 0 ? ` · ${followUpCount} ready for follow-up` : ""
                  }`}
          </p>
        </div>

        <button
          type="button"
          onClick={hasActiveSession ? onBackToMatches : onStartSearch}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px]"
        >
          {hasActiveSession ? (
            <>
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Back to matches</span>
            </>
          ) : (
            <>
              <span>Find my matches</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {!authReady ? (
        <div className="mt-8 flex items-center justify-center gap-2.5 py-12 text-[14px] text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF]" aria-hidden="true" />
          <span>Checking account status...</span>
        </div>
      ) : !isSignedIn ? (
        <div className="mt-8 rounded-md border border-[#E2E6EC] bg-white px-5 sm:px-8 py-10 sm:py-12 text-center">
          <h2 className="font-display text-[19px] font-semibold text-[#0F172A]">
            Sign in to view your tracker
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-[#475569] max-w-[46ch] mx-auto">
            Sign in with Google to save jobs, track application dates and notes, and hide roles you&apos;ve already applied to. We don&apos;t store your resume. If you sign in, we save only your job tracker.
          </p>
          <button
            type="button"
            disabled={authBusy}
            onClick={onSignIn}
            className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 py-2.5 text-[14.5px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-60 transition-colors min-h-[48px]"
          >
            {authBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>Sign in with Google</span>
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="mt-8 flex items-center justify-center gap-2.5 py-12 text-[14px] text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF]" aria-hidden="true" />
              <span>Loading your applications...</span>
            </div>
          ) : jobs.length === 0 ? (
            <div className="mt-8 rounded-md border border-[#E2E6EC] bg-white px-5 sm:px-8 py-10 sm:py-12 text-center">
              <h2 className="font-display text-[19px] font-semibold text-[#0F172A]">
                No tracked jobs yet
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#475569] max-w-[46ch] mx-auto">
                Use the status menu on any job match to mark it as Saved, Applied, Interview, Offer, Rejected, or Not interested.
              </p>
              <button
                type="button"
                onClick={hasActiveSession ? onBackToMatches : onStartSearch}
                className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 py-2.5 text-[14.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors min-h-[48px]"
              >
                <span>{hasActiveSession ? "Browse your matches" : "Find my matches"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <div
                aria-label="Filter applications by status"
                className="mt-5 flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setSelectedFilter("All")}
                  aria-pressed={selectedFilter === "All"}
                  className={`inline-flex items-center justify-center rounded-md border px-3 py-1.5 text-[13.5px] sm:text-[13px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] tabular-nums whitespace-nowrap ${
                    selectedFilter === "All"
                      ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                      : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                  }`}
                >
                  All ({jobs.length})
                </button>

                {followUpCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedFilter("FollowUp")}
                    aria-pressed={selectedFilter === "FollowUp"}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-[13.5px] sm:text-[13px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] tabular-nums whitespace-nowrap ${
                      selectedFilter === "FollowUp"
                        ? "border-[#92400E] bg-[#92400E] text-white"
                        : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Follow up? ({followUpCount})</span>
                  </button>
                )}

                {TRACKER_GROUP_ORDER.map((status) => {
                  const count = countsByStatus.get(status) ?? 0;
                  if (count === 0) return null;
                  const active = selectedFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setSelectedFilter(status)}
                      aria-pressed={active}
                      className={`inline-flex items-center justify-center rounded-md border px-3 py-1.5 text-[13.5px] sm:text-[13px] font-medium transition-colors min-h-[44px] sm:min-h-[36px] tabular-nums whitespace-nowrap ${
                        active
                          ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                          : "border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]"
                      }`}
                    >
                      {status} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 space-y-8">
                {grouped.map((group) => (
                  <section key={group.status} aria-labelledby={`group-heading-${group.status}`}>
                    <div className="flex items-baseline justify-between gap-2 mb-2.5">
                      <h2
                        id={`group-heading-${group.status}`}
                        className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#0F172A]"
                      >
                        {group.status}
                      </h2>
                      <span className="font-mono text-[12px] text-[#64748B] tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="rounded-md border border-[#E2E6EC] bg-white divide-y divide-[#E2E6EC] overflow-hidden">
                      {group.items.map((job) => (
                        <TrackedJobCard
                          key={job.id}
                          job={job}
                          onRequestAppliedModal={onRequestAppliedModal}
                          onUpdateStatusAndDate={onUpdateStatusAndDate}
                          onUpdateNotes={onUpdateNotes}
                          onRemoveJob={onRemoveJob}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <p className="mt-8 text-[12.5px] leading-relaxed text-[#64748B]">
                Only your account ID, email, and the tracker entries above are stored. You can permanently delete all of it anytime from your account menu.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
