import { ExternalLink, X } from "lucide-react";
import type { BuiltProfile } from "../types.ts";
import { isSafeExternalUrl } from "../utils/validation.ts";

interface ProfileDrawerProps {
  profile: BuiltProfile;
  onEditInputs: () => void;
  onClose: () => void;
}

export function ProfileDrawer({ profile, onEditInputs, onClose }: ProfileDrawerProps) {
  const { summary } = profile;
  const displayName =
    summary.candidateName.trim() ||
    (profile.githubUsername ? `@${profile.githubUsername}` : "Your profile");

  return (
    <section
      aria-label="Your session profile"
      className="mb-5 rounded-md border border-[#E2E6EC] bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-[19px] font-semibold tracking-[-0.015em] text-[#0F172A]">
            {displayName}
          </h2>
          <p className="mt-0.5 text-[14.5px] text-[#334155]">{summary.headline}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#64748B]">
            {profile.githubUsername && (
              <>
                {profile.githubUrl && isSafeExternalUrl(profile.githubUrl, ["github.com"]) ? (
                  <a
                    href={profile.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1E40AF] hover:text-[#1E3A8A] underline underline-offset-2"
                  >
                    <span>@{profile.githubUsername}</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span>@{profile.githubUsername}</span>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {profile.totalPublicRepos} public {profile.totalPublicRepos === 1 ? "repo" : "repos"}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{summary.yearsOfExperience || summary.experienceLevel}</span>
            {profile.linkedinUrl && (
              <>
                <span aria-hidden="true">·</span>
                <span>LinkedIn kept for email signature</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
          <button
            type="button"
            onClick={onEditInputs}
            className="inline-flex items-center justify-center px-2 -ml-2 sm:ml-0 text-[13.5px] sm:text-[13px] font-medium text-[#1E40AF] hover:text-[#1E3A8A] whitespace-nowrap min-h-[44px]"
          >
            Edit inputs or preferences
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile summary"
            className="inline-flex items-center justify-center rounded-md border border-[#E2E6EC] min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <p className="mt-4 pt-4 border-t border-[#EDF0F4] text-[14px] leading-[1.6] text-[#475569]">
        {summary.overview}
      </p>

      {summary.topSkills.length > 0 && (
        <div className="mt-4 pt-4 border-t border-[#EDF0F4]">
          <h3 className="text-[12.5px] font-semibold text-[#0F172A]">Top skills</h3>
          <p className="mt-1.5 text-[13.5px] leading-[1.7] text-[#334155]">
            {summary.topSkills.join("  ·  ")}
          </p>
        </div>
      )}

      {(summary.projectTypes.length > 0 || summary.startupRoles.length > 0) && (
        <div className="mt-4 pt-4 border-t border-[#EDF0F4] grid grid-cols-1 md:grid-cols-2 gap-6">
          {summary.projectTypes.length > 0 && (
            <div>
              <h3 className="text-[12.5px] font-semibold text-[#0F172A]">Project types</h3>
              <ul className="mt-2 space-y-2">
                {summary.projectTypes.map((proj) => (
                  <li key={proj.category} className="text-[13px] leading-[1.55]">
                    <span className="font-medium text-[#0F172A]">{proj.category}:</span>{" "}
                    <span className="text-[#475569]">{proj.summary}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summary.startupRoles.length > 0 && (
            <div>
              <h3 className="text-[12.5px] font-semibold text-[#0F172A]">Suitable roles</h3>
              <ul className="mt-2 space-y-2">
                {summary.startupRoles.map((role) => (
                  <li key={role.title} className="text-[13px] leading-[1.55]">
                    <span className="font-medium text-[#0F172A]">{role.title}</span>
                    {role.stageFit && (
                      <span className="text-[#64748B]"> · {role.stageFit}</span>
                    )}
                    {role.reason && (
                      <p className="text-[#475569]">{role.reason}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <p className="mt-4 pt-3 border-t border-[#EDF0F4] text-[12px] text-[#64748B]">
        Held in memory for this session only and never stored after you leave.
      </p>
    </section>
  );
}
