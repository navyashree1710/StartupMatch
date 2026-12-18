import { useMemo, useState } from "react";
import { AlertCircle, Check, Circle, Copy, Loader2, Minimize2, RotateCcw } from "lucide-react";
import type { EmailDraft, StartupMatchItem } from "../types.ts";
import { evaluateEmailDraftChecklist } from "../utils/jobMeta.ts";

interface EmailDraftPanelProps {
  match: StartupMatchItem;
  draft: EmailDraft | null;
  isGenerating: boolean;
  isShortening: boolean;
  error: string | null;
  isAnotherDraftBusy: boolean;
  repoNames: string[];
  projectSummaries: string[];
  onChange: (next: EmailDraft) => void;
  onShorten: () => void;
  onRegenerate: () => void;
}

export function EmailDraftPanel({
  match,
  draft,
  isGenerating,
  isShortening,
  error,
  isAnotherDraftBusy,
  repoNames,
  projectSummaries,
  onChange,
  onShorten,
  onRegenerate,
}: EmailDraftPanelProps) {
  const [copied, setCopied] = useState(false);

  const checklist = useMemo(() => {
    if (!draft) return null;
    return evaluateEmailDraftChecklist({
      subject: draft.subject,
      body: draft.body,
      companyName: match.companyName,
      referencedProject: draft.referencedProject,
      referencedDetail: draft.referencedDetail,
      repoNames,
      projectSummaries,
    });
  }, [draft, match.companyName, repoNames, projectSummaries]);

  const handleCopy = async () => {
    if (!draft) return;
    const text = `Subject: ${draft.subject}\n\n${draft.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.className = "sr-only";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (isGenerating && !draft) {
    return (
      <div className="mt-5 pt-5 border-t border-[#E2E6EC] flex items-center gap-2.5 text-[13.5px] text-[#475569]">
        <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF]" aria-hidden="true" />
        <span>Drafting a short, specific email for {match.companyName}...</span>
      </div>
    );
  }

  return (
    <div className="mt-5 pt-5 border-t border-[#E2E6EC]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[13.5px] font-semibold text-[#0F172A]">
          Draft email for {match.companyName}
        </h4>
        {checklist && (
          <span
            className={`font-mono text-[12px] tabular-nums ${
              checklist.wordCount >= 120 ? "text-[#B45309] font-medium" : "text-[#64748B]"
            }`}
          >
            {checklist.wordCount} / 120 words
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#991B1B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {draft && (
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div>
              <label
                htmlFor={`draft-subject-${match.postId}`}
                className="block text-[12px] font-medium text-[#475569]"
              >
                Subject
              </label>
              <input
                id={`draft-subject-${match.postId}`}
                type="text"
                value={draft.subject}
                disabled={isGenerating || isShortening}
                onChange={(e) => onChange({ ...draft, subject: e.target.value })}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 text-[16px] sm:text-[14px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
              />
            </div>

            <div>
              <label
                htmlFor={`draft-body-${match.postId}`}
                className="block text-[12px] font-medium text-[#475569]"
              >
                Message
              </label>
              <textarea
                id={`draft-body-${match.postId}`}
                rows={7}
                value={draft.body}
                disabled={isGenerating || isShortening}
                onChange={(e) => onChange({ ...draft, body: e.target.value })}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 text-[16px] sm:text-[14px] leading-[1.6] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopy}
                disabled={isGenerating || isShortening}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2.5 text-[14px] sm:text-[13px] font-medium text-white hover:bg-[#1E293B] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onShorten}
                disabled={isGenerating || isShortening || isAnotherDraftBusy}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px]"
              >
                {isShortening ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Shortening...</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Make it shorter</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onRegenerate}
                disabled={isGenerating || isShortening || isAnotherDraftBusy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13.5px] sm:text-[13px] font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Redraft</span>
              </button>
            </div>

            <p className="text-[12px] text-[#64748B]">
              Nothing is sent automatically. Copy this draft and send it from your own inbox.
            </p>
          </div>

          {checklist && (
            <div className="lg:col-span-4 lg:pt-5">
              <p className="text-[12.5px] font-semibold text-[#0F172A]">Why this works</p>
              <ul className="mt-2.5 space-y-2.5">
                {checklist.items.map((item) => (
                  <li key={item.id} className="flex items-start gap-2 text-[13px]">
                    {item.passed ? (
                      <Check
                        className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <span className={item.passed ? "text-[#0F172A] font-medium" : "text-[#475569]"}>
                        {item.label}
                      </span>
                      {item.note && (
                        <p className="text-[12px] text-[#B45309] mt-0.5">{item.note}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
