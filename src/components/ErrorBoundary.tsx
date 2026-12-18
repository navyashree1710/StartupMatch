import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    isQuotaError: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const message = error?.message ?? "";
    const isQuotaError = /resource-exhausted|quota/i.test(message);
    return { hasError: true, isQuotaError };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-[460px] rounded-md border border-[#E2E6EC] bg-white p-6 sm:p-8 text-center">
            <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-[20px] font-semibold tracking-[-0.02em] text-[#0F172A]">
              Something went wrong
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
              {this.state.isQuotaError
                ? "The tracker reached its temporary daily limit. Please try again later."
                : "StartupMatch ran into an unexpected error. Reload the page to continue."}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-5 py-2.5 text-[14.5px] font-medium text-white hover:bg-[#1E3A8A] transition-colors min-h-[44px]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Reload page</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
