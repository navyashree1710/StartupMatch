import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  ChevronDown,
  Loader2,
  LogOut,
  RotateCcw,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";

interface AccountMenuProps {
  userEmail: string | null;
  authReady: boolean;
  authBusy: boolean;
  trackedCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenApplications: () => void;
  onDeleteMyData: () => Promise<void>;
  onStartOver?: () => void;
}

export function AccountMenu({
  userEmail,
  authReady,
  authBusy,
  trackedCount,
  onSignIn,
  onSignOut,
  onOpenApplications,
  onDeleteMyData,
  onStartOver,
}: AccountMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!confirmDeleteOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeleting) {
        setConfirmDeleteOpen(false);
        setDeleteError(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [confirmDeleteOpen, isDeleting]);

  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteMyData();
      setConfirmDeleteOpen(false);
      setMenuOpen(false);
    } catch {
      setDeleteError("Could not delete your data right now. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  if (!userEmail) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        disabled={!authReady || authBusy}
        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 sm:px-3.5 py-1.5 text-[13.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px]"
      >
        {authBusy ? (
          <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF] shrink-0" aria-hidden="true" />
        ) : (
          <UserIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#475569] shrink-0" aria-hidden="true" />
        )}
        <span className="sm:hidden">Sign in</span>
        <span className="hidden sm:inline">Sign in with Google</span>
      </button>
    );
  }

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Account menu"
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 sm:px-3 py-1.5 text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors min-h-[44px] sm:min-h-[38px] min-w-[44px]"
        >
          <UserIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#1E40AF] shrink-0" aria-hidden="true" />
          <span className="hidden md:inline max-w-[170px] truncate">{userEmail}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#64748B] shrink-0 transition-transform duration-150 ${
              menuOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-1.5 w-[264px] max-w-[calc(100vw-2rem)] rounded-md border border-[#E2E6EC] bg-white py-1.5 z-40 shadow-sm"
          >
            <div className="px-3.5 py-2 border-b border-[#EDF0F4]">
              <p className="text-[11.5px] text-[#64748B]">Signed in as</p>
              <p className="mt-0.5 text-[13px] font-medium text-[#0F172A] break-all">
                {userEmail}
              </p>
            </div>

            <div className="py-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenApplications();
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-[14px] sm:text-[13.5px] text-[#0F172A] hover:bg-[#F8FAFC] min-h-[44px] sm:min-h-[38px]"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <BookmarkCheck className="h-4 w-4 text-[#475569] shrink-0" aria-hidden="true" />
                  <span className="truncate">My Applications</span>
                </span>
                <span className="font-mono text-[12px] text-[#64748B] tabular-nums shrink-0">
                  {trackedCount}
                </span>
              </button>

              {onStartOver && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onStartOver();
                  }}
                  className="sm:hidden w-full flex items-center gap-2 px-3.5 py-2 text-left text-[14px] text-[#0F172A] hover:bg-[#F8FAFC] min-h-[44px]"
                >
                  <RotateCcw className="h-4 w-4 text-[#475569] shrink-0" aria-hidden="true" />
                  <span>Start over</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                disabled={authBusy}
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-[14px] sm:text-[13.5px] text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-60 min-h-[44px] sm:min-h-[38px]"
              >
                <LogOut className="h-4 w-4 text-[#64748B] shrink-0" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>

            <div className="border-t border-[#EDF0F4] pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setDeleteError(null);
                  setConfirmDeleteOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-[14px] sm:text-[13.5px] text-[#B91C1C] hover:bg-[#FEF2F2] min-h-[44px] sm:min-h-[38px]"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Delete my data</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-data-title"
        >
          <button
            type="button"
            aria-label="Close dialog"
            disabled={isDeleting}
            onClick={() => setConfirmDeleteOpen(false)}
            className="fixed inset-0 bg-[#0F172A]/45 cursor-default"
          />
          <div className="relative z-10 w-full sm:max-w-[440px] rounded-t-2xl sm:rounded-md border border-[#E2E6EC] bg-white px-5 pt-4 pb-6 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="delete-data-title"
                    className="font-display text-[18px] font-semibold tracking-[-0.015em] text-[#0F172A]"
                  >
                    Delete all tracker data?
                  </h2>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteOpen(false)}
                aria-label="Close"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 -mt-2 text-[#64748B] hover:text-[#0F172A] disabled:opacity-50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-[14px] leading-relaxed text-[#475569]">
              This permanently removes your {trackedCount === 1 ? "1 tracked job" : `${trackedCount} tracked jobs`}, notes, and saved account record from StartupMatch, then signs you out. This cannot be undone.
            </p>
            <p className="mt-2 text-[13px] text-[#64748B]">
              Your resume, GitHub link, and profile are never stored on our servers.
            </p>

            {deleteError && (
              <p
                role="alert"
                className="mt-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[13px] text-[#991B1B]"
              >
                {deleteError}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-55 min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#B91C1C] px-5 py-2 text-[14px] font-medium text-white hover:bg-[#991B1B] disabled:opacity-60 min-h-[44px]"
              >
                {isDeleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Delete my data</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
