import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { CompanyType } from "../types.ts";
import { POSTED_WITHIN_OPTIONS, type PostedWithinFilter } from "../utils/date.ts";
import {
  EXPERIENCE_ASKED_BUCKETS,
  JOB_FIELDS,
  JOB_TYPES,
  ROLE_LEVELS,
  WORK_MODES,
  type ExperienceAskedBucket,
  type JobField,
  type JobType,
  type RoleLevel,
  type WorkMode,
} from "../utils/jobMeta.ts";

export interface ResultsFilterState {
  jobTypes: JobType[];
  fields: JobField[];
  workModes: WorkMode[];
  experienceBuckets: ExperienceAskedBucket[];
  roleLevels: RoleLevel[];
  postedWithin: PostedWithinFilter;
  companyTypes: CompanyType[];
  locations: string[];
  locationQuery: string;
  sources: string[];
}

export interface FacetCounts {
  jobType: Record<string, number>;
  field: Record<string, number>;
  workMode: Record<string, number>;
  experienceBucket: Record<string, number>;
  roleLevel: Record<string, number>;
  postedWithin: Record<PostedWithinFilter, number>;
  companyType: Record<CompanyType, number>;
  location: Record<string, number>;
  source: Record<string, number>;
}

interface FilterSidebarProps {
  filters: ResultsFilterState;
  counts: FacetCounts;
  availableLocations: string[];
  availableSources: string[];
  activeFilterCount: number;
  onChange: (next: ResultsFilterState) => void;
  onClearAll: () => void;
  variant?: "sidebar" | "sheet";
}

const POSTED_LABELS: Record<PostedWithinFilter, string> = {
  "Any time": "Any time",
  "24 hours": "Past 24 hours",
  "7 days": "Past 7 days",
  "30 days": "Past 30 days",
};

function FilterSection({
  title,
  defaultOpen = true,
  isSheet,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  isSheet: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-[#E2E6EC] py-3.5 first:border-t-0 first:pt-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 text-left font-semibold text-[#0F172A] ${
          isSheet ? "text-[14.5px] min-h-[44px]" : "text-[13px] py-0.5"
        }`}
      >
        <span>{title}</span>
        <ChevronDown
          className={`h-4 w-4 text-[#64748B] transition-transform duration-150 shrink-0 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>
      {open && <div className={isSheet ? "mt-1 space-y-0.5" : "mt-2 space-y-1"}>{children}</div>}
    </div>
  );
}

function toggleItem<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function FilterSidebar({
  filters,
  counts,
  availableLocations,
  availableSources,
  activeFilterCount,
  onChange,
  onClearAll,
  variant = "sidebar",
}: FilterSidebarProps) {
  const isSheet = variant === "sheet";
  const rowClass = isSheet
    ? "flex items-center justify-between gap-3 px-1 min-h-[44px] text-[15px] text-[#334155] hover:text-[#0F172A] cursor-pointer"
    : "flex items-center justify-between gap-2 py-1 text-[13px] text-[#334155] hover:text-[#0F172A] cursor-pointer";
  const checkClass = isSheet
    ? "h-[18px] w-[18px] rounded-sm accent-[#1E40AF] shrink-0"
    : "h-3.5 w-3.5 rounded-sm accent-[#1E40AF] shrink-0";
  const radioClass = isSheet
    ? "h-[18px] w-[18px] accent-[#1E40AF] shrink-0"
    : "h-3.5 w-3.5 accent-[#1E40AF] shrink-0";
  const countClass = isSheet
    ? "font-mono text-[12.5px] tabular-nums text-[#64748B] shrink-0"
    : "font-mono text-[11.5px] tabular-nums text-[#64748B] shrink-0";
  const radioGroupName = isSheet ? "posted-within-sheet" : "posted-within-sidebar";

  const content = (
    <div className={isSheet ? "" : "mt-3.5"}>
      <FilterSection title="Job type" defaultOpen isSheet={isSheet}>
        {JOB_TYPES.map((jobType) => {
          const checked = filters.jobTypes.includes(jobType);
          const count = counts.jobType[jobType] ?? 0;
          return (
            <label key={jobType} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({ ...filters, jobTypes: toggleItem(filters.jobTypes, jobType) })
                  }
                  className={checkClass}
                />
                <span className={`truncate ${checked ? "font-medium text-[#0F172A]" : ""}`}>
                  {jobType}
                </span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Field" defaultOpen isSheet={isSheet}>
        <div className={isSheet ? "space-y-0.5" : "max-h-[260px] overflow-y-auto pr-1 space-y-1"}>
          {JOB_FIELDS.map((field) => {
            const checked = filters.fields.includes(field);
            const count = counts.field[field] ?? 0;
            return (
              <label key={field} className={rowClass}>
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      onChange({ ...filters, fields: toggleItem(filters.fields, field) })
                    }
                    className={checkClass}
                  />
                  <span className={`truncate ${checked ? "font-medium text-[#0F172A]" : ""}`}>
                    {field}
                  </span>
                </span>
                <span className={countClass}>{count}</span>
              </label>
            );
          })}
        </div>
      </FilterSection>

      <FilterSection title="Posted date" defaultOpen isSheet={isSheet}>
        {POSTED_WITHIN_OPTIONS.map((option) => {
          const active = filters.postedWithin === option;
          const count = counts.postedWithin[option] ?? 0;
          return (
            <label key={option} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="radio"
                  name={radioGroupName}
                  checked={active}
                  onChange={() => onChange({ ...filters, postedWithin: option })}
                  className={radioClass}
                />
                <span className={active ? "font-medium text-[#0F172A]" : ""}>
                  {POSTED_LABELS[option]}
                </span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Work mode" defaultOpen isSheet={isSheet}>
        {WORK_MODES.map((mode) => {
          const checked = filters.workModes.includes(mode);
          const count = counts.workMode[mode] ?? 0;
          return (
            <label key={mode} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({ ...filters, workModes: toggleItem(filters.workModes, mode) })
                  }
                  className={checkClass}
                />
                <span className={checked ? "font-medium text-[#0F172A]" : ""}>{mode}</span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Company type" defaultOpen isSheet={isSheet}>
        {(
          [
            { value: "startup", label: "Startups" },
            { value: "large", label: "Established companies" },
          ] as const
        ).map((item) => {
          const checked = filters.companyTypes.includes(item.value);
          const count = counts.companyType[item.value] ?? 0;
          return (
            <label key={item.value} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      ...filters,
                      companyTypes: toggleItem(filters.companyTypes, item.value),
                    })
                  }
                  className={checkClass}
                />
                <span className={checked ? "font-medium text-[#0F172A]" : ""}>{item.label}</span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Experience" defaultOpen={!isSheet} isSheet={isSheet}>
        {EXPERIENCE_ASKED_BUCKETS.map((bucket) => {
          const checked = filters.experienceBuckets.includes(bucket);
          const count = counts.experienceBucket[bucket] ?? 0;
          return (
            <label key={bucket} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      ...filters,
                      experienceBuckets: toggleItem(filters.experienceBuckets, bucket),
                    })
                  }
                  className={checkClass}
                />
                <span className={checked ? "font-medium text-[#0F172A]" : ""}>{bucket}</span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Level" defaultOpen={!isSheet} isSheet={isSheet}>
        {ROLE_LEVELS.map((level) => {
          const checked = filters.roleLevels.includes(level);
          const count = counts.roleLevel[level] ?? 0;
          return (
            <label key={level} className={rowClass}>
              <span className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      ...filters,
                      roleLevels: toggleItem(filters.roleLevels, level),
                    })
                  }
                  className={checkClass}
                />
                <span className={checked ? "font-medium text-[#0F172A]" : ""}>{level}</span>
              </span>
              <span className={countClass}>{count}</span>
            </label>
          );
        })}
      </FilterSection>

      <FilterSection title="Location" defaultOpen isSheet={isSheet}>
        <div className="relative mb-2">
          <input
            type="text"
            value={filters.locationQuery}
            onChange={(e) => onChange({ ...filters, locationQuery: e.target.value })}
            placeholder="Filter city..."
            aria-label="Filter results by city"
            className={`block w-full rounded-md border border-[#CBD5E1] bg-white px-3 text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none ${
              isSheet
                ? "py-2.5 pr-11 text-[16px] min-h-[44px]"
                : "py-1.5 pr-8 text-[16px] lg:text-[12.5px] min-h-[44px] lg:min-h-[34px]"
            }`}
          />
          {filters.locationQuery && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, locationQuery: "" })}
              aria-label="Clear city filter"
              className={`absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-[#64748B] hover:text-[#0F172A] ${
                isSheet ? "min-h-[44px] min-w-[44px]" : "min-h-[34px] min-w-[34px]"
              }`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {availableLocations.length === 0 ? (
          <p className="text-[12.5px] text-[#64748B] py-1">No cities listed yet.</p>
        ) : (
          availableLocations.map((loc) => {
            const checked = filters.locations.includes(loc);
            const count = counts.location[loc] ?? 0;
            return (
              <label key={loc} className={rowClass}>
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      onChange({
                        ...filters,
                        locations: toggleItem(filters.locations, loc),
                      })
                    }
                    className={checkClass}
                  />
                  <span className={`truncate ${checked ? "font-medium text-[#0F172A]" : ""}`}>
                    {loc}
                  </span>
                </span>
                <span className={countClass}>{count}</span>
              </label>
            );
          })
        )}
      </FilterSection>

      <FilterSection title="Source" defaultOpen={!isSheet} isSheet={isSheet}>
        {availableSources.length === 0 ? (
          <p className="text-[12.5px] text-[#64748B] py-1">No sources yet.</p>
        ) : (
          availableSources.map((src) => {
            const checked = filters.sources.includes(src);
            const count = counts.source[src] ?? 0;
            return (
              <label key={src} className={rowClass}>
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      onChange({
                        ...filters,
                        sources: toggleItem(filters.sources, src),
                      })
                    }
                    className={checkClass}
                  />
                  <span className={`truncate ${checked ? "font-medium text-[#0F172A]" : ""}`}>
                    {src}
                  </span>
                </span>
                <span className={countClass}>{count}</span>
              </label>
            );
          })
        )}
      </FilterSection>
    </div>
  );

  if (isSheet) {
    return content;
  }

  return (
    <div className="bg-white border border-[#E2E6EC] rounded-md p-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E6EC]">
        <h2 className="text-[14px] font-semibold text-[#0F172A]">Filters</h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[12.5px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap"
          >
            Clear ({activeFilterCount})
          </button>
        )}
      </div>
      {content}
    </div>
  );
}
