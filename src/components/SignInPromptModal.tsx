import { useEffect } from "react";
import { Loader2, X } from "lucide-react";

interface SignInPromptModalProps {
  open: boolean;
  isBusy: boolean;
  error: string | null;
  onSignIn: () => void;
  onClose: () => void;
}

export function SignInPromptModal({
  open,
  isBusy,
  error,
  onSignIn,
  onClose,
}: SignInPromptModalProps) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, isBusy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-prompt-title"
    >
      <button
        type="button"
        aria-label="Close dialog"
        disabled={isBusy}
        onClick={onClose}
        className="fixed inset-0 bg-[#0F172A]/45 cursor-default"
      />
      <div className="relative z-10 w-full sm:max-w-[420px] rounded-t-2xl sm:rounded-md border border-[#E2E6EC] bg-white px-5 pt-4 pb-6 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2
            id="signin-prompt-title"
            className="font-display text-[18px] font-semibold tracking-[-0.015em] text-[#0F172A]"
          >
            Sign in to track jobs
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 -mt-2 text-[#64748B] hover:text-[#0F172A] disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2.5 text-[14px] leading-relaxed text-[#475569]">
          Sign in with Google to track applications and hide jobs you&apos;ve applied to.
          We don&apos;t store your resume. If you sign in, we save only your job tracker.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[13px] text-[#991B1B]"
          >
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-55 min-h-[44px]"
          >
            Not now
          </button>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isBusy}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-5 py-2 text-[14px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-60 min-h-[44px]"
          >
            {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    </div>
  );
}
