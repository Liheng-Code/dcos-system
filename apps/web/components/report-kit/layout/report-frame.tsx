"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReportFrameProps {
  title: string;
  description?: string;
  action?: ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  error?: string | null;
  onRetry?: () => void;
  children: ReactNode;
  className?: string;
}

export function ReportFrame({
  title,
  description,
  action,
  loading,
  empty,
  emptyMessage = "No data available",
  error,
  onRetry,
  children,
  className,
}: ReportFrameProps) {
  return (
    <section className={cn("rounded-xl border border-line-hairline bg-surface-card shadow-ds-1", className)}>
      <div className="flex items-center justify-between border-b border-line-hairline px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-text-strong">{title}</h3>
          {description && (
            <p className="text-xs text-text-muted mt-0.5">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-text-faint" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-status-blocked-fg">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-2 text-xs text-text-muted underline hover:text-text-body"
              >
                Retry
              </button>
            )}
          </div>
        ) : empty ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm text-text-faint">{emptyMessage}</p>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
