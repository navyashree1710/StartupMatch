import { useState } from "react";
import { AlertCircle, Check, Copy, Loader2, RotateCcw } from "lucide-react";

const RECOMMENDED_MAX_CHARS = 200;

interface ConnectionNotePanelProps {
  postId: string;
  note: string | null;
  isGenerating: boolean;
  error: string | null;
  isAnotherBusy: boolean;
  onGenerate: () => void;
  onChange: (next: string) => void;
}

export function ConnectionNotePanel({
  postId,
  note,
  isGenerating,
  error,
  isAnotherBusy,
  onGenerate,
  onChange,
}: ConnectionNotePanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!note) return;
    try {
      await navigator.clipboard.writeText(note);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = note;
      textarea.className = "sr-only";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (isGenerating && note === null) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mt-3.5 flex items-center gap-2 text-[13px] text-[#475569]"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E40AF] shrink-0" aria-hidden="true" />
        <span>Writing a short connection note...</span>
      </div>
    );
  }

  return (
    <div className="mt-3.5 max-w-[68ch]">
      {error && (
        <div
          role="alert"
          className="mb-2.5 flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12.5px] text-[#991B1B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {note !== null && (
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`connection-note-${postId}`}
              className="text-[12px] font-medium text-[#475569]"
            >
              Connection note
            </label>
            <span
              className={`font-mono text-[11.5px] tabular-nums ${
                note.length > RECOMMENDED_MAX_CHARS
                  ? "text-[#B45309] font-medium"
                  : "text-[#64748B]"
              }`}
            >
              {note.length} / {RECOMMENDED_MAX_CHARS} chars
            </span>
          </div>

          <textarea
            id={`connection-note-${postId}`}
            rows={2}
            maxLength={300}
            value={note}
            disabled={isGenerating}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[16px] sm:text-[13.5px] leading-relaxed text-[#0F172A] focus:border-[#1E40AF] focus:outline-none resize-y"
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              disabled={isGenerating || !note.trim()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0F172A] px-4 py-2 text-[13.5px] sm:text-[12.5px] font-medium text-white hover:bg-[#1E293B] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px]"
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
              onClick={onGenerate}
              disabled={isGenerating || isAnotherBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13.5px] sm:text-[12.5px] font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-60 transition-colors whitespace-nowrap min-h-[44px]"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Rewriting...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rewrite</span>
                </>
              )}
            </button>

            <span className="text-[11.5px] text-[#64748B]">
              Nothing is sent automatically.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
