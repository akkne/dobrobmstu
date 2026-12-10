"use client";

import React from "react";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
import { GlassPill } from "@/components/ui/Buttons";

interface StateBlockProps {
  variant: "empty" | "error" | "loading";
  title?: string;
  message: string;
  requestId?: string;
  retryLabel?: string;
  onRetry?: () => void;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Reusable empty, error, and loading skeleton state block with consistent
 * Liquid Glass inset styling, semantic roles, and bilingual action support.
 */
export function StateBlock({
  variant,
  title,
  message,
  requestId,
  retryLabel,
  onRetry,
  icon,
  action,
  className = "",
}: StateBlockProps) {
  if (variant === "loading") {
    return (
      <div
        aria-busy="true"
        aria-label={message}
        className={`glass-inset grid gap-2.5 rounded-[16px] p-4 ${className}`}
      >
        <div className="h-3.5 w-2/5 animate-pulse rounded-full bg-selected" />
        <div className="h-3 w-4/5 animate-pulse rounded-full bg-hover" />
        <div className="h-3 w-3/5 animate-pulse rounded-full bg-hover" />
      </div>
    );
  }

  if (variant === "error") {
    return (
      <div
        role="alert"
        className={`glass-inset grid gap-2 rounded-[16px] border-danger-border bg-danger-bg/50 p-3.5 ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="grid gap-1 min-w-0">
            {title && <strong className="text-[13px] font-semibold text-danger">{title}</strong>}
            <p className="text-[13px] text-danger">{message}</p>
            {requestId && (
              <code className="font-mono text-[11px] text-ink-muted">{requestId}</code>
            )}
          </div>
        </div>
        {(onRetry || action) && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {onRetry && retryLabel && (
              <GlassPill onClick={onRetry} className="!min-h-[32px] !text-[12px]">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{retryLabel}</span>
              </GlassPill>
            )}
            {action}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`glass-inset grid gap-2 rounded-[16px] p-4 text-left ${className}`}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-selected text-accent-text">
          {icon ?? <Inbox className="h-4 w-4" aria-hidden="true" />}
        </span>
        <div className="grid gap-0.5 min-w-0">
          {title && <strong className="text-[13px] font-semibold text-ink">{title}</strong>}
          <p className="text-[13px] text-ink-muted">{message}</p>
        </div>
      </div>
      {action && <div className="flex flex-wrap gap-2 pt-1">{action}</div>}
    </div>
  );
}
