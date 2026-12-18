import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, FileText, Loader2, Upload, X } from "lucide-react";
import { COMPANY_TYPE_FILTERS, type BuiltProfile, type CompanyTypeFilter, type SearchProgressEvent } from "../types.ts";
import { EXPERIENCE_LEVELS, type ExperienceLevel } from "../utils/experience.ts";
import {
  formatLocationsSummary,
  INDIA_LOCATIONS,
  type IndiaLocation,
} from "../utils/location.ts";
import {
  formatFileSize,
  normalizeLinkedinUrl,
  parseGithubUsername,
} from "../utils/validation.ts";

export type IntakeStep = 1 | 2 | 3;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  Fresher: "Fresher",
  "0-1 years": "0–1 years",
  "1-2 years": "1–2 years",
  "2-4 years": "2–4 years",
  "4-7 years": "4–7 years",
  "7+ years": "7+ years",
};

interface IntakeFlowProps {
  step: IntakeStep;
  onStepChange: (step: IntakeStep) => void;
  resumeFile: File | null;
  onResumeFileChange: (file: File | null) => void;
  githubUrl: string;
  onGithubUrlChange: (value: string) => void;
  linkedinUrl: string;
  onLinkedinUrlChange: (value: string) => void;
  profile: BuiltProfile | null;
  profileInputsDirty: boolean;
  isBuildingProfile: boolean;
  buildError: string | null;
  onBuildProfile: () => Promise<boolean>;
  experienceLevel: ExperienceLevel;
  onExperienceLevelChange: (level: ExperienceLevel) => void;
  selectedLocations: IndiaLocation[];
  onSelectedLocationsChange: (locations: IndiaLocation[]) => void;
  customCity: string;
  onCustomCityChange: (value: string) => void;
  companyTypeFilter: CompanyTypeFilter;
  onCompanyTypeFilterChange: (value: CompanyTypeFilter) => void;
  customBoards: string;
  onCustomBoardsChange: (value: string) => void;
  isSearching: boolean;
  searchProgress: SearchProgressEvent | null;
  searchError: string | null;
  onStartSearch: () => void;
  onCancelSearch: () => void;
  onGoToResults?: () => void;
  hasExistingMatches: boolean;
}

const STEP_META: Array<{ id: IntakeStep; label: string }> = [
  { id: 1, label: "1. Resume & links" },
  { id: 2, label: "2. Preferences" },
  { id: 3, label: "3. Review & start" },
];

export function IntakeFlow({
  step,
  onStepChange,
  resumeFile,
  onResumeFileChange,
  githubUrl,
  onGithubUrlChange,
  linkedinUrl,
  onLinkedinUrlChange,
  profile,
  profileInputsDirty,
  isBuildingProfile,
  buildError,
  onBuildProfile,
  experienceLevel,
  onExperienceLevelChange,
  selectedLocations,
  onSelectedLocationsChange,
  customCity,
  onCustomCityChange,
  companyTypeFilter,
  onCompanyTypeFilterChange,
  customBoards,
  onCustomBoardsChange,
  isSearching,
  searchProgress,
  searchError,
  onStartSearch,
  onCancelSearch,
  onGoToResults,
  hasExistingMatches,
}: IntakeFlowProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const validateAndPickFile = (file: File | undefined) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      setLocalError("Please upload a PDF or DOCX resume file.");
      return;
    }
    if (file.size === 0) {
      setLocalError("That file appears to be empty. Please choose another resume.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setLocalError("Resume file is too large. Please upload a file smaller than 5 MB.");
      return;
    }
    setLocalError(null);
    onResumeFileChange(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    validateAndPickFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    validateAndPickFile(e.dataTransfer.files?.[0]);
  };

  const handleStep1Submit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (profile && !profileInputsDirty && !resumeFile) {
      onStepChange(2);
      return;
    }

    if (!resumeFile && !profile) {
      setLocalError("Please upload your resume as a PDF or DOCX file.");
      return;
    }

    const gh = parseGithubUsername(githubUrl);
    if (gh.error) {
      setLocalError(gh.error);
      return;
    }

    const li = normalizeLinkedinUrl(linkedinUrl);
    if (li.error) {
      setLocalError(li.error);
      return;
    }

    if (profile && !profileInputsDirty) {
      onStepChange(2);
      return;
    }

    if (!resumeFile) {
      setLocalError("Please re-select your resume PDF or DOCX to rebuild your profile.");
      return;
    }

    const ok = await onBuildProfile();
    if (ok) {
      onStepChange(2);
    }
  };

  const toggleLocation = (loc: IndiaLocation) => {
    if (loc === "All India") {
      onSelectedLocationsChange(["All India"]);
      onCustomCityChange("");
      return;
    }
    const withoutAll = selectedLocations.filter((item) => item !== "All India");
    if (withoutAll.includes(loc)) {
      const next = withoutAll.filter((item) => item !== loc);
      onSelectedLocationsChange(next.length > 0 ? next : ["All India"]);
    } else {
      onSelectedLocationsChange([...withoutAll, loc]);
    }
  };

  const canReachStep = (target: IntakeStep) => {
    if (isBuildingProfile || isSearching) return false;
    if (target === 1) return true;
    return Boolean(profile);
  };

  const displayedError = localError || (step === 1 ? buildError : step === 3 ? searchError : null);
  const progressPercent = searchProgress?.percent ?? 10;

  return (
    <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-6 sm:py-12">
      <div className="flex items-center justify-between gap-4 border-b border-[#E2E6EC] overflow-x-auto">
        <div className="flex items-center gap-5 sm:gap-8">
          {STEP_META.map((item) => {
            const active = step === item.id;
            const reachable = canReachStep(item.id);
            return (
              <button
                key={item.id}
                type="button"
                disabled={!reachable}
                onClick={() => {
                  if (reachable) {
                    setLocalError(null);
                    onStepChange(item.id);
                  }
                }}
                aria-current={active ? "step" : undefined}
                className={`inline-flex items-center min-h-[44px] pb-2 text-[14px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 ${
                  active
                    ? "border-[#1E40AF] text-[#0F172A]"
                    : reachable
                      ? "border-transparent text-[#475569] hover:text-[#0F172A]"
                      : "border-transparent text-[#94A3B8] cursor-not-allowed"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {hasExistingMatches && onGoToResults && !isSearching && (
          <button
            type="button"
            onClick={onGoToResults}
            className="inline-flex items-center min-h-[44px] pb-2 text-[13.5px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap shrink-0"
          >
            Back to matches
          </button>
        )}
      </div>

      <div className="mt-5 sm:mt-6 bg-white border border-[#E2E6EC] rounded-md p-4 sm:p-8">
        {isSearching ? (
          <div className="py-10 sm:py-14 text-center max-w-[500px] mx-auto">
            <Loader2
              className="h-7 w-7 text-[#1E40AF] animate-spin mx-auto"
              aria-hidden="true"
            />
            <h1 className="mt-5 font-display text-[22px] font-semibold tracking-[-0.02em] text-[#0F172A]">
              Finding matching roles across India
            </h1>
            <p className="mt-2 text-[14.5px] text-[#475569] min-h-[22px]" role="status" aria-live="polite">
              {searchProgress?.message ?? "Starting search across job sources..."}
            </p>

            <div className="mt-6 w-full h-1.5 bg-[#E2E6EC] rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#1E40AF] origin-left transition-transform duration-300"
                style={{ transform: `scaleX(${Math.max(0.06, progressPercent / 100)})` }}
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[12px] font-mono tabular-nums text-[#64748B]">
              <span>
                Step {searchProgress?.step ?? 1} of {searchProgress?.totalSteps ?? 4}
              </span>
              <span>{progressPercent}%</span>
            </div>

            <p className="mt-6 text-[13px] text-[#64748B]">
              Your resume and profile stay in this session only. High-demand AI requests retry automatically up to 3 times.
            </p>

            <button
              type="button"
              onClick={onCancelSearch}
              className="mt-6 w-full sm:w-auto inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-5 py-2.5 text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap min-h-[44px]"
            >
              Cancel search
            </button>
          </div>
        ) : step === 1 ? (
          <form onSubmit={handleStep1Submit} noValidate>
            <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[#0F172A]">
              Add your resume and links
            </h1>
            <p className="mt-1.5 text-[14.5px] text-[#475569]">
              We extract text from your resume — and optionally read your public GitHub repositories — to build a short profile.
            </p>

            <div className="mt-7 space-y-6">
              <div>
                <label className="block text-[14px] font-medium text-[#0F172A]">
                  Resume (PDF or DOCX) <span className="text-[#B91C1C]">*</span>
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label="Upload resume PDF or DOCX"
                />

                {resumeFile ? (
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="h-4 w-4 text-[#1E40AF] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[#0F172A] truncate">
                          {resumeFile.name}
                        </p>
                        <p className="text-[12px] text-[#64748B] font-mono tabular-nums">
                          {formatFileSize(resumeFile.size)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onResumeFileChange(null)}
                      disabled={isBuildingProfile}
                      className="inline-flex items-center justify-center gap-1 px-3 -mr-2 text-[13.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0 min-h-[44px]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`mt-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors duration-150 cursor-pointer ${
                      isDragging
                        ? "border-[#1E40AF] bg-[#EFF6FF]"
                        : "border-[#CBD5E1] bg-[#FAFBFD] hover:border-[#94A3B8]"
                    }`}
                  >
                    <Upload className="h-5 w-5 text-[#64748B] mx-auto" aria-hidden="true" />
                    <p className="mt-2.5 text-[14.5px] font-medium text-[#0F172A]">
                      Tap to choose your resume, or{" "}
                      <span className="text-[#1E40AF] underline underline-offset-2">drop it here</span>
                    </p>
                    <p className="mt-1 text-[12.5px] text-[#64748B]">
                      PDF or DOCX, up to 5 MB
                      {profile && !profileInputsDirty
                        ? ` · Currently loaded: ${profile.resumeFileName}`
                        : ""}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="intake-github"
                  className="block text-[14px] font-medium text-[#0F172A]"
                >
                  GitHub profile link{" "}
                  <span className="font-normal text-[#64748B]">(optional)</span>
                </label>
                <input
                  id="intake-github"
                  type="url"
                  inputMode="url"
                  value={githubUrl}
                  onChange={(e) => {
                    setLocalError(null);
                    onGithubUrlChange(e.target.value);
                  }}
                  placeholder="https://github.com/username"
                  disabled={isBuildingProfile}
                  className="mt-2 block w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[16px] sm:text-[14.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
                />
                <p className="mt-1.5 text-[12.5px] text-[#64748B]">
                  If provided, we read only your public repositories through GitHub&apos;s public API.
                </p>
              </div>

              <div>
                <label
                  htmlFor="intake-linkedin"
                  className="block text-[14px] font-medium text-[#0F172A]"
                >
                  LinkedIn profile link{" "}
                  <span className="font-normal text-[#64748B]">(optional)</span>
                </label>
                <input
                  id="intake-linkedin"
                  type="url"
                  inputMode="url"
                  value={linkedinUrl}
                  onChange={(e) => {
                    setLocalError(null);
                    onLinkedinUrlChange(e.target.value);
                  }}
                  placeholder="https://linkedin.com/in/your-name"
                  disabled={isBuildingProfile}
                  className="mt-2 block w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[16px] sm:text-[14.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
                />
                <p className="mt-1.5 text-[12.5px] text-[#64748B]">
                  Kept only for your email signature during this session — never fetched or scraped.
                </p>
              </div>
            </div>

            {displayedError && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{displayedError}</span>
              </div>
            )}

            <div className="mt-8 pt-5 border-t border-[#E2E6EC] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
              <p className="text-[13px] text-[#64748B] text-center sm:text-left">
                We don&apos;t store your resume or GitHub data after this session.
              </p>
              <button
                type="submit"
                disabled={isBuildingProfile}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 py-3 text-[15px] sm:text-[14.5px] font-medium text-white transition-colors duration-150 hover:bg-[#1E3A8A] disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[48px]"
              >
                {isBuildingProfile ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{githubUrl.trim() ? "Reading resume & GitHub..." : "Reading resume..."}</span>
                  </>
                ) : (
                  <>
                    <span>{profile && !profileInputsDirty ? "Continue" : "Build profile & continue"}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : step === 2 ? (
          <div>
            <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[#0F172A]">
              Confirm your preferences
            </h1>
            <p className="mt-1.5 text-[14.5px] text-[#475569]">
              Double-check your detected experience level and choose where in India you&apos;d like to work.
            </p>

            <div className="mt-7 space-y-7">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <label
                    htmlFor="intake-experience"
                    className="block text-[14px] font-medium text-[#0F172A]"
                  >
                    Years of experience
                  </label>
                  {profile && (
                    <span className="text-[12.5px] text-[#64748B]">
                      {experienceLevel === profile.summary.experienceLevel
                        ? `Detected from resume (${profile.summary.yearsOfExperience})`
                        : `Adjusted from ${profile.summary.experienceLevel}`}
                    </span>
                  )}
                </div>
                <select
                  id="intake-experience"
                  value={experienceLevel}
                  onChange={(e) => onExperienceLevelChange(e.target.value as ExperienceLevel)}
                  className="mt-2 block w-full sm:w-[280px] rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[16px] sm:text-[14.5px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
                >
                  {EXPERIENCE_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {EXPERIENCE_LABELS[lvl]}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[12.5px] text-[#64748B]">
                  Closer experience levels rank higher, and roles asking for 3+ years above your level are filtered out.
                  {experienceLevel === "Fresher" || experienceLevel === "0-1 years"
                    ? " Internship and Full-time are preselected in your results — you can adjust anytime."
                    : " Jobs without stated experience still appear."}
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="block text-[14px] font-medium text-[#0F172A]">
                    Location(s) in India
                  </span>
                  <span className="text-[12.5px] text-[#64748B]">Pick one or more</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {INDIA_LOCATIONS.map((loc) => {
                    const isSelected = selectedLocations.includes(loc);
                    return (
                      <button
                        key={loc}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleLocation(loc)}
                        className={`rounded-md border px-3.5 py-2 text-[14px] sm:text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[44px] ${
                          isSelected
                            ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                            : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#94A3B8] hover:text-[#0F172A]"
                        }`}
                      >
                        {loc}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3">
                  <label htmlFor="intake-custom-city" className="sr-only">
                    Another city in India (optional)
                  </label>
                  <div className="relative sm:w-[320px]">
                    <input
                      id="intake-custom-city"
                      type="text"
                      value={customCity}
                      onChange={(e) => {
                        const val = e.target.value;
                        onCustomCityChange(val);
                      }}
                      placeholder="Add another Indian city (e.g. Kochi, Jaipur)"
                      maxLength={60}
                      className="block w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-11 text-[16px] sm:text-[13.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
                    />
                    {customCity && (
                      <button
                        type="button"
                        onClick={() => onCustomCityChange("")}
                        aria-label="Clear custom city"
                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-[#64748B] hover:text-[#0F172A]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-[14px] font-medium text-[#0F172A]">
                  Company type
                </span>
                <div className="mt-2.5 grid grid-cols-1 sm:inline-flex gap-1 rounded-md bg-[#F1F5F9] p-1 w-full sm:w-auto">
                  {COMPANY_TYPE_FILTERS.map((option) => {
                    const active = companyTypeFilter === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onCompanyTypeFilterChange(option)}
                        className={`rounded-sm px-4 py-2 text-[14px] sm:text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[44px] ${
                          active
                            ? "bg-white text-[#0F172A] border border-[#E2E6EC]"
                            : "text-[#475569] hover:text-[#0F172A] border border-transparent"
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="intake-custom-boards"
                  className="block text-[14px] font-medium text-[#0F172A]"
                >
                  Extra companies to check{" "}
                  <span className="font-normal text-[#64748B]">(optional)</span>
                </label>
                <input
                  id="intake-custom-boards"
                  type="text"
                  value={customBoards}
                  onChange={(e) => onCustomBoardsChange(e.target.value)}
                  placeholder="e.g. Zepto, Postman, ashby:linear"
                  maxLength={500}
                  className="mt-2 block w-full rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[16px] sm:text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
                />
                <p className="mt-1.5 text-[12.5px] text-[#64748B]">
                  Comma-separated company names or Greenhouse/Lever/Ashby board slugs. Added on top of our built-in list of startups and established companies.
                </p>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-[#E2E6EC] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => onStepChange(1)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-[14.5px] sm:text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap min-h-[44px]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => onStepChange(3)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 py-3 text-[15px] sm:text-[14.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors whitespace-nowrap min-h-[48px]"
              >
                <span>Review &amp; start</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-[#0F172A]">
                  Review and start
                </h1>
                <p className="mt-1 text-[14.5px] text-[#475569]">
                  {profile?.githubUsername
                    ? "Here's the short profile we built from your resume and public GitHub."
                    : "Here's the short profile we built from your resume."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStepChange(1)}
                className="inline-flex items-center justify-center px-2 -mr-2 text-[13.5px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap shrink-0 min-h-[44px]"
              >
                Edit inputs
              </button>
            </div>

            {profile && (
              <div className="mt-6 space-y-6">
                <div className="pt-5 border-t border-[#E2E6EC]">
                  <p className="font-display text-[19px] font-semibold text-[#0F172A]">
                    {profile.summary.candidateName ||
                      (profile.githubUsername ? `@${profile.githubUsername}` : "Your profile")}
                  </p>
                  <p className="mt-1 text-[15px] text-[#334155]">{profile.summary.headline}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#64748B]">
                    {profile.githubUsername && (
                      <>
                        <span>@{profile.githubUsername}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {profile.totalPublicRepos} public {profile.totalPublicRepos === 1 ? "repo" : "repos"}
                        </span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>{profile.resumeFileName}</span>
                    {profile.linkedinUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>LinkedIn attached for signature</span>
                      </>
                    )}
                  </div>
                  <p className="mt-4 text-[14.5px] leading-[1.65] text-[#475569]">
                    {profile.summary.overview}
                  </p>
                </div>

                <div className="pt-5 border-t border-[#E2E6EC]">
                  <h2 className="text-[13.5px] font-semibold text-[#0F172A]">Top skills</h2>
                  <p className="mt-2 text-[14px] leading-[1.7] text-[#334155]">
                    {profile.summary.topSkills.join("  ·  ")}
                  </p>
                </div>

                {profile.summary.projectTypes.length > 0 && (
                  <div className="pt-5 border-t border-[#E2E6EC]">
                    <h2 className="text-[13.5px] font-semibold text-[#0F172A]">Project types</h2>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                      {profile.summary.projectTypes.map((proj) => (
                        <div key={proj.category}>
                          <p className="text-[14px] font-medium text-[#0F172A]">{proj.category}</p>
                          <p className="mt-0.5 text-[13.5px] leading-[1.55] text-[#475569]">
                            {proj.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {profile.summary.startupRoles.length > 0 && (
                  <div className="pt-5 border-t border-[#E2E6EC]">
                    <h2 className="text-[13.5px] font-semibold text-[#0F172A]">Suitable roles</h2>
                    <div className="mt-3 space-y-3">
                      {profile.summary.startupRoles.map((role) => (
                        <div key={role.title}>
                          <p className="text-[14px] font-medium text-[#0F172A]">
                            {role.title}{" "}
                            <span className="font-normal text-[#64748B]">· {role.stageFit}</span>
                          </p>
                          <p className="mt-0.5 text-[13.5px] leading-[1.55] text-[#475569]">
                            {role.reason}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-5 border-t border-[#E2E6EC]">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-[13.5px] font-semibold text-[#0F172A]">
                      Search preferences
                    </h2>
                    <button
                      type="button"
                      onClick={() => onStepChange(2)}
                      className="inline-flex items-center justify-center px-2 -mr-2 text-[13.5px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap min-h-[44px]"
                    >
                      Edit preferences
                    </button>
                  </div>
                  <dl className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[14px]">
                    <div>
                      <dt className="text-[12.5px] text-[#64748B]">Experience level</dt>
                      <dd className="mt-0.5 font-medium text-[#0F172A]">
                        {EXPERIENCE_LABELS[experienceLevel]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12.5px] text-[#64748B]">Location(s)</dt>
                      <dd className="mt-0.5 font-medium text-[#0F172A]">
                        {formatLocationsSummary(selectedLocations, customCity)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12.5px] text-[#64748B]">Company type</dt>
                      <dd className="mt-0.5 font-medium text-[#0F172A]">{companyTypeFilter}</dd>
                    </div>
                  </dl>
                  {customBoards.trim() && (
                    <p className="mt-3 text-[13px] text-[#475569]">
                      <span className="text-[#64748B]">Extra companies:</span> {customBoards.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#991B1B]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{displayedError}</span>
              </div>
            )}

            <div className="mt-8 pt-4 sm:pt-6 border-t border-[#E2E6EC] sticky bottom-0 sm:static bg-white/95 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none -mx-4 px-4 py-3 pb-safe sm:m-0 sm:p-0 sm:pt-6 flex items-center gap-3 sm:justify-between">
              <button
                type="button"
                onClick={() => onStepChange(2)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap min-h-[48px] shrink-0"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={onStartSearch}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-6 sm:px-7 py-3 text-[15px] sm:text-[14.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors whitespace-nowrap min-h-[48px]"
              >
                <span>Find my matches</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
