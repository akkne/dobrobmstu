"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
}

/**
 * Consistent responsive page header with optional back pill, eyebrow badge,
 * H1 title, subtitle, and right-aligned action controls.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  backHref,
  backLabel,
  actions,
}: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3.5">
      <div className="grid gap-1.5 min-w-0">
        {backHref && backLabel && (
          <div>
            <Link href={backHref} className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px]">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink wrap-anywhere">
            {title}
          </h1>
          {eyebrow}
        </div>
        {subtitle && <p className="text-[13px] text-ink-muted">{subtitle}</p>}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
