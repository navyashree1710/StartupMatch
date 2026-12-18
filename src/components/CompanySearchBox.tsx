import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, AlertTriangle, Loader2, Search, X } from "lucide-react";
import type { CompanySearchResponse, EmailDraft, StartupMatchItem } from "../types.ts";
import { buildJobTrackerKey, type TrackedJob, type TrackerStatus } from "../utils/tracker.ts";
import { MatchRow } from "./MatchRow.tsx";

interface CompanySearchBoxProps {
  result: CompanySearchResponse | null;
  isSearching: boolean;
  error: string | null;
  onSearch: (companyName: string) => void;
  onClear: () => void;
  draftsByPostId: Record<string, EmailDraft>;
  busyDraft: { postId: string; mode: "draft" | "shorten" } | null;
  draftErrorsByPostId: Record<string, string>;
  repoNames: string[];
  projectSummaries: string[];
  primarySkill: string;
  onDraftEmail: (match: StartupMatchItem) => void;
  onDraftChange: (postId: string, next: EmailDraft) => void;
  onShortenDraft: (match: StartupMatchItem) => void;
  notesByPostId: Record<string, string>;
  busyNotePostId: string | null;
  noteErrorsByPostId: Record<string, string>;
  onWriteConnectionNote: (match: StartupMatchItem) => void;
  onConnectionNoteChange: (postId: string, next: string) => void;
  isSignedIn: boolean;
  trackedByKey: Map<string, TrackedJob>;
  savingTrackerKeys: Set<string>;
  onSelectTrackerStatus: (match: StartupMatchItem, status: TrackerStatus | null) => void;
  onRequestSignIn: () => void;
}

export function CompanySearchBox({
  result,
  isSearching,
  error,
  onSearch,
  onClear,
  draftsByPostId,
  busyDraft,
  draftErrorsByPostId,
  repoNames,
  projectSummaries,
  primarySkill,
  onDraftEmail,
  onDraftChange,
  onShortenDraft,
  notesByPostId,
  busyNotePostId,
  noteErrorsByPostId,
  onWriteConnectionNote,
  onConnectionNoteChange,
  isSignedIn,
  trackedByKey,
  savingTrackerKeys,
  onSelectTrackerStatus,
  onRequestSignIn,
}: CompanySearchBoxProps) {
  const [query, setQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isSearching) return;
    setExpandedIds(new Set());
    onSearch(trimmed);
  };

  const handleClear = () => {
    setQuery("");
    setExpandedIds(new Set());
    onClear();
  };

  const toggleExpanded = (postId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  return (
    <section
      aria-label="Search a company"
      className="mt-5 rounded-md border border-[#E2E6EC] bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
        <label
          htmlFor="company-search-input"
          className="text-[14px] font-semibold text-[#0F172A]"
        >
          Search a company
        </label>
        <span className="text-[12px] text-[#64748B]">
          Uses public Google Search results to find openings on the company&apos;s own page.
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-2.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            id="company-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. EY, Apollo Hospitals, Zoho, Tata Steel"
            maxLength={80}
            disabled={isSearching}
            className="block w-full rounded-md border border-[#CBD5E1] bg-white pl-9 pr-11 py-2 text-[16px] sm:text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
          />
          {query && !isSearching && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear company name"
              className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={isSearching || !query.trim()}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto rounded-md bg-[#0F172A] px-5 py-2 text-[14.5px] sm:text-[13.5px] font-medium text-white hover:bg-[#1E293B] disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          {isSearching ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Searching...</span>
            </>
          ) : (
            <span>Find openings</span>
          )}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#991B1B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="mt-4 pt-4 border-t border-[#E2E6EC]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-[14px] font-semibold text-[#0F172A]">
                {result.companyName}
              </h3>
              <span className="text-[13px] text-[#64748B] tabular-nums">
                {result.matches.length}{" "}
                {result.matches.length === 1 ? "verified opening" : "verified openings"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-2 -mr-2 text-[13.5px] sm:text-[12.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap"
            >
              Clear
            </button>
          </div>

          {result.error && (
            <div
              role="status"
              className="mt-2.5 flex items-start gap-2 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{result.error}</span>
            </div>
          )}

          {result.sourceNote && !result.error && (
            <p className="mt-1.5 text-[12.5px] text-[#64748B]">{result.sourceNote}</p>
          )}

          {result.matches.length === 0 && !result.error ? (
            <p className="mt-2.5 text-[13px] text-[#475569]">
              No current India openings with verified search links appeared for{" "}
              {result.companyName}. We only list roles returned directly by Google Search — nothing
              is scraped or invented.
            </p>
          ) : result.matches.length > 0 ? (
            <div className="mt-3 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 rounded-b-md overflow-hidden divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
              {result.matches.map((match) => {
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
          ) : null}
        </div>
      )}
    </section>
  );
}
