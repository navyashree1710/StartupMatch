import { useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
} from "lucide-react";
import {
  STRONG_MATCH_SCORE_THRESHOLD,
  type ContactSourceType,
  type EmailDraft,
  type StartupMatchItem,
} from "../types.ts";
import { formatExactDate, formatPostedDate, isNewJob } from "../utils/date.ts";
import { buildLinkedInPeopleSearchLinks } from "../utils/linkedin.ts";
import {
  formatTrackerDate,
  needsFollowUp,
  TRACKER_STATUS_BADGE_CLASSES,
  TRACKER_STATUSES,
  type TrackedJob,
  type TrackerStatus,
} from "../utils/tracker.ts";
import {
  isSafeExternalUrl,
  isValidEmail,
  normalizeUrlDedupeKey,
} from "../utils/validation.ts";
import { ConnectionNotePanel } from "./ConnectionNotePanel.tsx";
import { EmailDraftPanel } from "./EmailDraftPanel.tsx";

const CONTACT_SOURCE_LABELS: Record<ContactSourceType, string> = {
  post: "From job post",
  website: "From company website",
  web_search: "From public search",
};

interface MatchRowProps {
  match: StartupMatchItem;
  isExpanded: boolean;
  onToggle: () => void;
  draft: EmailDraft | null;
  isGeneratingDraft: boolean;
  isShorteningDraft: boolean;
  draftError: string | null;
  isAnotherDraftBusy: boolean;
  repoNames: string[];
  projectSummaries: string[];
  primarySkill: string;
  onDraftEmail: () => void;
  onDraftChange: (next: EmailDraft) => void;
  onShortenDraft: () => void;
  connectionNote: string | null;
  isGeneratingNote: boolean;
  noteError: string | null;
  isAnotherNoteBusy: boolean;
  onWriteConnectionNote: () => void;
  onConnectionNoteChange: (next: string) => void;
  isSignedIn: boolean;
  trackedJob: TrackedJob | null;
  isSavingTracker?: boolean;
  onSelectTrackerStatus: (status: TrackerStatus | null) => void;
  onRequestSignIn: () => void;
}

export function MatchRow({
  match,
  isExpanded,
  onToggle,
  draft,
  isGeneratingDraft,
  isShorteningDraft,
  draftError,
  isAnotherDraftBusy,
  repoNames,
  projectSummaries,
  primarySkill,
  onDraftEmail,
  onDraftChange,
  onShortenDraft,
  connectionNote,
  isGeneratingNote,
  noteError,
  isAnotherNoteBusy,
  onWriteConnectionNote,
  onConnectionNoteChange,
  isSignedIn,
  trackedJob,
  isSavingTracker = false,
  onSelectTrackerStatus,
  onRequestSignIn,
}: MatchRowProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const isNew = isNewJob(match.postedAt);
  const postedLabel = formatPostedDate(match.postedAt);
  const exactDate = formatExactDate(match.postedAt);
  const workModeLabel =
    match.workMode === "Not listed" ? "Work mode not listed" : match.workMode;

  const hasVerifiedEmail = Boolean(
    match.contactEmail && isValidEmail(match.contactEmail) && match.contactSource
  );
  const hasApplyUrl = Boolean(match.applyUrl && isSafeExternalUrl(match.applyUrl));
  const hasSourceUrl = Boolean(match.sourceUrl && isSafeExternalUrl(match.sourceUrl));
  const sameApplyAndSource =
    hasApplyUrl &&
    hasSourceUrl &&
    normalizeUrlDedupeKey(match.applyUrl!) === normalizeUrlDedupeKey(match.sourceUrl);

  const rawPeople =
    match.contactPeople && match.contactPeople.length > 0
      ? match.contactPeople
      : match.contactPerson
        ? [match.contactPerson]
        : [];
  const publicPeople = rawPeople.filter(
    (person) => person.name && person.role && isSafeExternalUrl(person.sourceUrl)
  );

  const linkedinLinks = buildLinkedInPeopleSearchLinks(
    match.companyName,
    match.role,
    primarySkill
  );

  const showDraftPanel =
    hasVerifiedEmail && (isGeneratingDraft || draft !== null || draftError !== null);
  const showNotePanel =
    isGeneratingNote || connectionNote !== null || noteError !== null;
  const panelId = `match-panel-${match.postId}`;

  const handleCopyEmail = async () => {
    if (!match.contactEmail) return;
    try {
      await navigator.clipboard.writeText(match.contactEmail);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      const input = document.createElement("textarea");
      input.value = match.contactEmail;
      input.className = "sr-only";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  return (
    <article className="bg-white">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={`w-full text-left px-4 sm:px-6 py-4 flex items-start justify-between gap-4 transition-colors duration-150 ${
          isExpanded ? "bg-[#FAFBFD]" : "hover:bg-[#FAFBFD]"
        }`}
      >
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px] sm:text-[16px] font-semibold text-[#0F172A] leading-snug break-words">
            {match.role}
          </h3>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px] sm:text-[13px] text-[#475569]">
            <span className="font-medium text-[#0F172A] break-words">{match.companyName}</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {match.companyType === "startup" ? "Startup" : "Established company"}
            </span>
          </div>

          <div className="mt-1 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-2 gap-y-0.5 text-[13px] text-[#475569]">
            <span className="break-words">
              {match.location}
              <span className="text-[#CBD5E1] mx-1.5" aria-hidden="true">·</span>
              <span>{workModeLabel}</span>
            </span>
            <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] sm:text-[13px] text-[#64748B] sm:text-[#475569]">
              <span title={exactDate} className="tabular-nums">
                {postedLabel}
              </span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span>{match.jobType}</span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span>{match.field}</span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span>Exp: {match.experienceAsked}</span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span>{match.sourceLabel}</span>
            </span>
          </div>

          {(match.matchScore >= STRONG_MATCH_SCORE_THRESHOLD ||
            isNew ||
            match.outsideBackground ||
            Boolean(match.basicRanking) ||
            Boolean(trackedJob)) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {match.matchScore >= STRONG_MATCH_SCORE_THRESHOLD && (
                <span className="inline-flex items-center rounded-sm border border-[#BBF7D0] bg-[#F0FDF4] px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] text-[#15803D] whitespace-nowrap">
                  Strong match
                </span>
              )}
              {isNew && (
                <span className="inline-flex items-center rounded-sm border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] text-[#1E40AF] whitespace-nowrap">
                  New
                </span>
              )}
              {match.outsideBackground && (
                <span className="inline-flex items-center rounded-sm border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] text-[#92400E] whitespace-nowrap">
                  Outside your background
                </span>
              )}
              {match.basicRanking && (
                <span
                  title="Ordered by skill and experience overlap"
                  className="inline-flex items-center rounded-sm border border-[#E2E6EC] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-medium leading-none tracking-[0.01em] text-[#475569] whitespace-nowrap"
                >
                  Basic ranking
                </span>
              )}
              {trackedJob && (
                <span
                  className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold leading-none tracking-[0.02em] whitespace-nowrap ${TRACKER_STATUS_BADGE_CLASSES[trackedJob.status]}`}
                >
                  {trackedJob.status}
                </span>
              )}
            </div>
          )}

          {match.outsideBackground && match.transferableFitReason ? (
            <p className="mt-2 text-[13px] leading-relaxed text-[#92400E] line-clamp-2 break-words">
              <span className="font-medium">Why it could fit:</span> {match.transferableFitReason}
            </p>
          ) : (
            <p className="mt-2 text-[13.5px] leading-relaxed text-[#475569] line-clamp-2 sm:line-clamp-1 break-words">
              {match.oneLineWhy || match.whyYouFit}
            </p>
          )}
        </div>

        <div className="shrink-0 flex items-center gap-3 sm:gap-4 pt-0.5">
          <div className="text-right">
            <div
              className={`font-mono text-[15px] font-semibold tabular-nums leading-none ${
                match.matchScore >= STRONG_MATCH_SCORE_THRESHOLD
                  ? "text-[#15803D]"
                  : "text-[#0F172A]"
              }`}
            >
              {match.matchScore}%
            </div>
            <div className="mt-1 text-[11px] text-[#64748B] leading-none">match</div>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-[#64748B] transition-transform duration-150 ${
              isExpanded ? "rotate-180 text-[#0F172A]" : ""
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      <div
        className={`border-t border-[#F1F5F9] px-4 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
          isExpanded ? "bg-[#FAFBFD]" : "bg-white"
        }`}
      >
        {isSignedIn ? (
          <>
            <span className="text-[12px] text-[#64748B] tabular-nums">
              {trackedJob ? (
                trackedJob.status === "Applied" && trackedJob.date ? (
                  <>
                    Applied {formatTrackerDate(trackedJob.date)}
                    {needsFollowUp(trackedJob) && (
                      <span className="text-[#92400E] font-medium"> · Follow up?</span>
                    )}
                  </>
                ) : (
                  `Tracked as ${trackedJob.status}`
                )
              ) : (
                <span className="hidden sm:inline">Not in your tracker</span>
              )}
            </span>
            <div className="flex items-center gap-2">
              {isSavingTracker && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E40AF] shrink-0" aria-hidden="true" />
              )}
              <label htmlFor={`track-status-${match.postId}`} className="sr-only">
                Application status for {match.role} at {match.companyName}
              </label>
              <select
                id={`track-status-${match.postId}`}
                value={trackedJob?.status ?? ""}
                disabled={isSavingTracker}
                onChange={(e) => {
                  const val = e.target.value;
                  onSelectTrackerStatus(val ? (val as TrackerStatus) : null);
                }}
                className="w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[16px] sm:text-[12.5px] font-medium text-[#0F172A] focus:border-[#1E40AF] focus:outline-none disabled:opacity-60 min-h-[44px] sm:min-h-[32px]"
              >
                <option value="">
                  {trackedJob ? "Remove from tracker" : "Track status..."}
                </option>
                {TRACKER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <>
            <span className="hidden sm:inline text-[12px] text-[#64748B]">
              Sign in with Google to track this job or hide it from results.
            </span>
            <button
              type="button"
              onClick={onRequestSignIn}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1 text-[13.5px] sm:text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors min-h-[44px] sm:min-h-[32px] whitespace-nowrap"
            >
              <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign in to track</span>
            </button>
          </>
        )}
      </div>

      {isExpanded && (
        <div
          id={panelId}
          className="border-t border-[#EDF0F4] bg-[#FAFBFD] px-4 sm:px-6 py-5"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 min-w-0 space-y-4">
              {match.outsideBackground && match.transferableFitReason && (
                <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5">
                  <h4 className="text-[12.5px] font-semibold text-[#92400E]">
                    Outside your background — why it could fit
                  </h4>
                  <p className="mt-1 text-[13.5px] leading-[1.55] text-[#78350F] break-words">
                    {match.transferableFitReason}
                  </p>
                </div>
              )}

              <div>
                <h4 className="text-[12.5px] font-semibold text-[#0F172A]">Why you fit</h4>
                <p className="mt-1.5 text-[14px] leading-[1.6] text-[#334155] break-words">
                  {match.whyYouFit}
                </p>
              </div>

              {match.gaps && (
                <div>
                  <h4 className="text-[12.5px] font-semibold text-[#0F172A]">Gaps to be honest about</h4>
                  <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[#475569] break-words">
                    {match.gaps}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 min-w-0 lg:border-l lg:border-[#E2E6EC] lg:pl-6 space-y-4">
              <div>
                <h4 className="text-[12.5px] font-semibold text-[#0F172A]">Hiring contact</h4>
                {hasVerifiedEmail && match.contactEmail && match.contactSource ? (
                  <div className="mt-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] text-[#0F172A] break-all">
                        {match.contactEmail}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyEmail}
                        className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#CBD5E1] bg-white px-3 sm:px-2 py-1 sm:py-0.5 text-[12.5px] sm:text-[12px] font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap min-h-[44px] sm:min-h-[32px]"
                      >
                        {copiedEmail ? (
                          <>
                            <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#15803D]" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-1 text-[12px] text-[#64748B]">
                      {CONTACT_SOURCE_LABELS[match.contactSource]}
                    </p>
                  </div>
                ) : !match.contactChecked ? (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-[#64748B]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E40AF]" aria-hidden="true" />
                    <span>Finding contact...</span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-[13px] text-[#64748B]">
                    No contact found.{" "}
                    {linkedinLinks.length > 0
                      ? "Use the Apply link or LinkedIn options below."
                      : "Use the Apply link below."}
                  </p>
                )}
              </div>

              {publicPeople.length > 0 && (
                <div>
                  <h4 className="text-[12.5px] font-semibold text-[#0F172A]">
                    Listed on the company website
                  </h4>
                  <ul className="mt-1.5 space-y-1.5">
                    {publicPeople.map((person) => {
                      let pageLabel = "View page";
                      try {
                        const parsed = new URL(person.sourceUrl);
                        const host = parsed.hostname.replace(/^www\./, "");
                        const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
                        pageLabel = `${host}${path}`.slice(0, 48);
                      } catch {
                        pageLabel = "View page";
                      }
                      return (
                        <li
                          key={`${person.name.toLowerCase()}::${person.sourceUrl}`}
                          className="text-[13px] leading-snug break-words"
                        >
                          <span className="font-medium text-[#0F172A]">{person.name}</span>
                          <span className="text-[#475569]"> — {person.role}</span>{" "}
                          <a
                            href={person.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 max-w-full align-bottom text-[12px] text-[#1E40AF] hover:text-[#1E3A8A] underline underline-offset-2 py-1 sm:py-0"
                          >
                            <span className="truncate">{pageLabel}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#E2E6EC] flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
            {hasVerifiedEmail && !draft && !isGeneratingDraft && (
              <button
                type="button"
                onClick={onDraftEmail}
                disabled={isAnotherDraftBusy}
                title={
                  isAnotherDraftBusy
                    ? "Wait for the current email draft to finish before starting another."
                    : undefined
                }
                className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Mail className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden="true" />
                <span>{draftError ? "Try drafting again" : "Draft email"}</span>
              </button>
            )}

            {hasApplyUrl && !sameApplyAndSource && match.applyUrl && (
              <a
                href={match.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={
                  !hasVerifiedEmail
                    ? "inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors whitespace-nowrap min-h-[44px]"
                    : "inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap min-h-[44px]"
                }
              >
                <span>Apply</span>
                <ExternalLink
                  className={`h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 ${!hasVerifiedEmail ? "text-white/90" : "text-[#64748B]"}`}
                  aria-hidden="true"
                />
              </a>
            )}

            {hasSourceUrl && (
              <a
                href={match.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={
                  sameApplyAndSource || !hasApplyUrl
                    ? !hasVerifiedEmail
                      ? "inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md bg-[#1E40AF] px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors whitespace-nowrap min-h-[44px]"
                      : "inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] sm:text-[13.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap min-h-[44px]"
                    : "inline-flex items-center justify-center sm:justify-start gap-1.5 w-full sm:w-auto text-[13.5px] sm:text-[13px] font-medium text-[#475569] hover:text-[#0F172A] underline underline-offset-2 decoration-[#CBD5E1] px-2 py-2 sm:px-1 sm:py-1 whitespace-nowrap min-h-[44px]"
                }
              >
                <span className="truncate">
                  {sameApplyAndSource
                    ? `Apply on ${match.sourceLabel}`
                    : `View on ${match.sourceLabel}`}
                </span>
                <ExternalLink
                  className={`h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 ${
                    (sameApplyAndSource || !hasApplyUrl) && !hasVerifiedEmail
                      ? "text-white/90"
                      : "text-[#64748B]"
                  }`}
                  aria-hidden="true"
                />
              </a>
            )}

            {hasVerifiedEmail && isAnotherDraftBusy && !draft && !isGeneratingDraft && (
              <span className="text-[12px] text-[#64748B]">
                Drafts generate one job at a time.
              </span>
            )}
          </div>

          {showDraftPanel && (
            <EmailDraftPanel
              match={match}
              draft={draft}
              isGenerating={isGeneratingDraft}
              isShortening={isShorteningDraft}
              error={draftError}
              isAnotherDraftBusy={isAnotherDraftBusy}
              repoNames={repoNames}
              projectSummaries={projectSummaries}
              onChange={onDraftChange}
              onShorten={onShortenDraft}
              onRegenerate={onDraftEmail}
            />
          )}

          {linkedinLinks.length > 0 && (
            <div className="mt-5 pt-4 border-t border-[#E2E6EC]">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h4 className="text-[12.5px] font-semibold text-[#0F172A]">
                  People to connect with
                </h4>
                <p className="text-[12px] text-[#64748B]">
                  Opens LinkedIn in a new tab. You choose who to contact.
                </p>
              </div>

              <div className="mt-2.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                {linkedinLinks.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${link.label} — opens LinkedIn people search`}
                    className="inline-flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-white px-3.5 sm:px-3 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] transition-colors min-h-[44px] max-w-full min-w-0"
                  >
                    <span className="truncate">{link.label}</span>
                    <ExternalLink className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                  </a>
                ))}

                {connectionNote === null && !isGeneratingNote && (
                  <button
                    type="button"
                    onClick={onWriteConnectionNote}
                    disabled={isAnotherNoteBusy}
                    title={
                      isAnotherNoteBusy
                        ? "Wait for the current connection note to finish before starting another."
                        : undefined
                    }
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto rounded-md border border-[#CBD5E1] bg-[#F1F5F9] px-3.5 sm:px-3 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#334155] hover:bg-[#E2E8F0] hover:text-[#0F172A] disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <MessageSquare className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#475569] shrink-0" aria-hidden="true" />
                    <span>{noteError ? "Try writing note again" : "Write a connection note"}</span>
                  </button>
                )}
              </div>

              {showNotePanel && (
                <ConnectionNotePanel
                  postId={match.postId}
                  note={connectionNote}
                  isGenerating={isGeneratingNote}
                  error={noteError}
                  isAnotherBusy={isAnotherNoteBusy}
                  onGenerate={onWriteConnectionNote}
                  onChange={onConnectionNoteChange}
                />
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
