import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import {
  getTodayDateInputValue,
  isValidDateString,
  TRACKER_LIMITS,
} from "../utils/tracker.ts";

export interface AppliedModalTarget {
  company: string;
  title: string;
  location: string;
  initialDate?: string;
  initialNotes?: string;
  mode: "match" | "tracked";
  trackedId?: string;
}

interface AppliedDateModalProps {
  target: AppliedModalTarget | null;
  isSaving: boolean;
  error: string | null;
  onConfirm: (date: string, notes: string) => void;
  onClose: () => void;
}

export function AppliedDateModal({
  target,
  isSaving,
  error,
  onConfirm,
  onClose,
}: AppliedDateModalProps) {
  const [date, setDate] = useState(() => getTodayDateInputValue());
  const [notes, setNotes] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setDate(
      target.initialDate && isValidDateString(target.initialDate)
        ? target.initialDate
        : getTodayDateInputValue()
    );
    setNotes(target.initialNotes ?? "");
    setDateError(null);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [target, isSaving, onClose]);

  if (!target) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedDate = date.trim();
    if (!isValidDateString(trimmedDate)) {
      setDateError("Please choose a valid application date.");
      return;
    }
    setDateError(null);
    onConfirm(trimmedDate, notes.slice(0, TRACKER_LIMITS.notes));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="applied-modal-title"
    >
      <button
        type="button"
        aria-label="Close dialog"
        disabled={isSaving}
        onClick={onClose}
        className="fixed inset-0 bg-[#0F172A]/45 cursor-default"
      />
      <div className="relative z-10 w-full sm:max-w-[440px] rounded-t-2xl sm:rounded-md border border-[#E2E6EC] bg-white px-5 pt-4 pb-6 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="applied-modal-title"
              className="font-display text-[18px] font-semibold tracking-[-0.015em] text-[#0F172A]"
            >
              Mark as Applied
            </h2>
            <p className="mt-1 text-[13.5px] text-[#475569] break-words">
              <span className="font-medium text-[#0F172A]">{target.title}</span> at{" "}
              {target.company}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 -mt-2 text-[#64748B] hover:text-[#0F172A] disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="applied-date-input"
              className="block text-[13.5px] font-medium text-[#0F172A]"
            >
              Date applied
            </label>
            <input
              id="applied-date-input"
              type="date"
              required
              value={date}
              disabled={isSaving}
              onChange={(e) => {
                setDate(e.target.value);
                setDateError(null);
              }}
              className="mt-1.5 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-[16px] sm:text-[14px] text-[#0F172A] focus:border-[#1E40AF] focus:outline-none min-h-[44px]"
            />
            {dateError && (
              <p className="mt-1.5 text-[12.5px] text-[#991B1B]">{dateError}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="applied-notes-input"
              className="block text-[13.5px] font-medium text-[#0F172A]"
            >
              Notes <span className="font-normal text-[#64748B]">(optional)</span>
            </label>
            <textarea
              id="applied-notes-input"
              rows={3}
              value={notes}
              maxLength={TRACKER_LIMITS.notes}
              disabled={isSaving}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Applied on careers portal, emailed recruiter"
              className="mt-1.5 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2.5 text-[16px] sm:text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1E40AF] focus:outline-none resize-y"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[13px] text-[#991B1B]"
            >
              {error}
            </p>
          )}

          <div className="pt-1 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-55 min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-5 py-2 text-[14px] font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-60 min-h-[44px]"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Save as Applied</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
