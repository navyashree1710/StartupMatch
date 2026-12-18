import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SearchDiagnostics, SourceDiagnostic } from "../types.ts";

interface SearchDetailsPanelProps {
  diagnostics: SearchDiagnostics;
  hiddenOlderCount: number;
  includeOlderJobs: boolean;
  totalMatches: number;
  onToggleIncludeOlder: (checked: boolean) => void;
}

function renderSourceStatus(source: SourceDiagnostic) {
  if (source.status === "ok") {
    return <span className="text-[#15803D] font-medium">OK</span>;
  }
  if (source.status === "empty") {
    return (
      <span className="text-[#64748B]">
        Returned 0 openings for these filters — continued with the other sources.
      </span>
    );
  }
  if (source.status === "partial") {
    return (
      <span className="text-[#B45309]">
        {source.error || "Returned partial results — continued with the other sources."}
      </span>
    );
  }
  if (source.status === "not_configured") {
    return (
      <span className="text-[#B45309]">
        {source.error || "Not configured in Settings > Secrets."}
      </span>
    );
  }
  if (source.status === "skipped") {
    return (
      <span className="text-[#64748B]">
        {source.error || "Skipped for this company type filter."}
      </span>
    );
  }
  return (
    <span className="text-[#B91C1C]">
      {source.error || "Source failed — continued with the other sources."}
    </span>
  );
}

export function SearchDetailsPanel({
  diagnostics,
  hiddenOlderCount,
  includeOlderJobs,
  totalMatches,
  onToggleIncludeOlder,
}: SearchDetailsPanelProps) {
  const [open, setOpen] = useState(true);

  const issueCount = diagnostics.sources.filter(
    (s) => s.status === "error" || s.status === "partial" || s.status === "not_configured"
  ).length;
  const emptyCount = diagnostics.sources.filter((s) => s.status === "empty").length;

  const adzunaSource = diagnostics.sources.find((s) => s.id === "adzuna");
  const queriesRun = adzunaSource?.queriesRun ?? [];

  const ageRemovedTotal = diagnostics.removedByAge + (includeOlderJobs ? 0 : hiddenOlderCount);

  return (
    <section
      aria-label="Search details"
      className="mt-5 rounded-md border border-[#E2E6EC] bg-white"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] transition-colors min-h-[44px]"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <h2 className="text-[13.5px] font-semibold text-[#0F172A]">Search details</h2>
          <span className="text-[12.5px] text-[#64748B] tabular-nums">
            {diagnostics.totalRaw} scanned · {diagnostics.totalAfterFilters} after basic checks ·{" "}
            {totalMatches} loaded
          </span>
          {issueCount > 0 && (
            <span className="text-[12px] font-medium text-[#B45309] tabular-nums">
              · {issueCount} source {issueCount === 1 ? "notice" : "notices"}
            </span>
          )}
          {issueCount === 0 && emptyCount > 0 && (
            <span className="text-[12px] text-[#64748B] tabular-nums">
              · {emptyCount} returned 0
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#475569] shrink-0">
          <span>{open ? "Hide" : "Show"}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-[#EDF0F4] px-4 sm:px-5 py-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 min-w-0">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Sources
              </h3>
              <ul className="mt-2 divide-y divide-[#EDF0F4] sm:hidden">
                {diagnostics.sources.map((source) => (
                  <li key={source.id} className="py-2.5 space-y-1 text-[13px]">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium text-[#0F172A] break-words">
                        {source.label}
                      </span>
                      <span className="font-mono text-[12px] tabular-nums text-[#475569] whitespace-nowrap shrink-0">
                        {source.rawReturned} in · {source.kept} kept
                      </span>
                    </div>
                    {source.detail && (
                      <p className="text-[12px] text-[#64748B] break-words">{source.detail}</p>
                    )}
                    <p className="text-[12.5px] leading-snug break-words">
                      {renderSourceStatus(source)}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block mt-2 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] text-[11.5px] font-medium text-[#64748B]">
                      <th className="py-1.5 pr-4 font-medium">Source</th>
                      <th className="py-1.5 px-3 font-medium text-right whitespace-nowrap">
                        Returned
                      </th>
                      <th className="py-1.5 px-3 font-medium text-right whitespace-nowrap">Kept</th>
                      <th className="py-1.5 pl-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF0F4]">
                    {diagnostics.sources.map((source) => (
                      <tr key={source.id} className="align-top">
                        <td className="py-2 pr-4">
                          <div className="font-medium text-[#0F172A] sm:whitespace-nowrap">
                            {source.label}
                          </div>
                          {source.detail && (
                            <div className="text-[11.5px] text-[#64748B] mt-0.5">
                              {source.detail}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[12.5px] tabular-nums text-[#0F172A] whitespace-nowrap">
                          {source.rawReturned}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[12.5px] tabular-nums text-[#0F172A] whitespace-nowrap">
                          {source.kept}
                        </td>
                        <td className="py-2 pl-3 text-[12.5px] leading-snug">
                          {renderSourceStatus(source)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-4 lg:border-l lg:border-[#E2E6EC] lg:pl-6">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Removed by filter
              </h3>
              <dl className="mt-2.5 divide-y divide-[#EDF0F4] text-[13px]">
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-[#475569]">Location (non-India / other city)</dt>
                  <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                    {diagnostics.removedByLocation}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-[#475569]">Experience (3+ yrs above level)</dt>
                  <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                    {diagnostics.removedByExperience}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-[#475569] flex items-center gap-2">
                    <span>Age (&gt;30 days)</span>
                    {!includeOlderJobs && hiddenOlderCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onToggleIncludeOlder(true)}
                        className="inline-flex items-center px-1.5 min-h-[44px] sm:min-h-0 -my-2.5 sm:my-0 text-[12.5px] sm:text-[11.5px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] underline underline-offset-2 whitespace-nowrap"
                      >
                        Show
                      </button>
                    )}
                  </dt>
                  <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                    {ageRemovedTotal}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-[#475569]">Duplicates merged</dt>
                  <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                    {diagnostics.removedByDuplicates}
                  </dd>
                </div>
                {diagnostics.removedByCompanyType > 0 && (
                  <div className="py-1.5 flex items-center justify-between gap-3">
                    <dt className="text-[#475569]">Company type</dt>
                    <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                      {diagnostics.removedByCompanyType}
                    </dd>
                  </div>
                )}
                {diagnostics.removedByOther > 0 && (
                  <div className="py-1.5 flex items-center justify-between gap-3">
                    <dt className="text-[#475569]">Non-job / candidate posts</dt>
                    <dd className="font-mono text-[12.5px] tabular-nums text-[#0F172A]">
                      {diagnostics.removedByOther}
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#64748B]">
                Jobs without stated experience are kept. Medium-fit roles remain visible; only high
                scores receive a Strong match label.
              </p>
            </div>
          </div>

          {queriesRun.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[#EDF0F4] text-[12px] text-[#64748B] leading-relaxed">
              <span className="font-medium text-[#334155]">
                Adzuna queries ({queriesRun.length}):{" "}
              </span>
              <span>{queriesRun.join("  ·  ")}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
