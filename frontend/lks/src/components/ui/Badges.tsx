"use client";

import React from "react";
import { WORKFLOW_STATUS, TICKET_STATUS, word } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export function Chip({
  children,
  neutral = false,
  className = "",
}: {
  children: React.ReactNode;
  neutral?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap ${
        neutral
          ? "border border-hairline bg-inset text-ink-secondary"
          : "bg-selected text-accent-text"
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function WorkflowStatusChip({
  status,
  lang,
}: {
  status: "pending" | "approved" | "rejected" | "conflict" | "cancelled";
  lang: Language;
}) {
  const label = word(lang, WORKFLOW_STATUS[status]);
  if (status === "approved") {
    return (
      <span className="inline-flex items-center rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-[12px] font-semibold text-success">
        {label}
      </span>
    );
  }
  if (status === "conflict" || status === "rejected") {
    return (
      <span className="inline-flex items-center rounded-full border border-danger-border bg-danger-bg px-2.5 py-0.5 text-[12px] font-semibold text-danger">
        {label}
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center rounded-full border border-warning-border bg-warning-bg px-2.5 py-0.5 text-[12px] font-semibold text-warning">
        {label}
      </span>
    );
  }
  return <Chip neutral>{label}</Chip>;
}

export function TicketStatusChip({
  status,
  lang,
}: {
  status: "pending" | "in_progress" | "resolved";
  lang: Language;
}) {
  const label = word(lang, TICKET_STATUS[status]);
  if (status === "resolved") {
    return (
      <span className="inline-flex items-center rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-[12px] font-semibold text-success">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-warning-border bg-warning-bg px-2.5 py-0.5 text-[12px] font-semibold text-warning">
      {label}
    </span>
  );
}

export function FileFormatBadge({ format }: { format: "PDF" | "DOCX" | "ICS" }) {
  const cls = format === "PDF" ? "file-pdf" : format === "ICS" ? "file-ics" : "file-docx";
  return (
    <span
      className={`inline-flex h-6 min-w-[44px] items-center justify-center rounded-[7px] px-2 text-[10px] font-bold tracking-wide ${cls}`}
    >
      {format}
    </span>
  );
}

export function UserAvatar({
  name,
  avatarUrl,
  size = "md",
}: {
  name: string;
  avatarUrl?: string;
  size?: "sm" | "md" | "lg";
}) {
  const dims =
    size === "sm"
      ? "h-[26px] w-[26px] text-[11px]"
      : size === "lg"
        ? "h-[58px] w-[58px] text-[20px]"
        : "h-[33px] w-[33px] text-[11px]";
  const clean = name.trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const initials =
    clean.length <= 2
      ? clean.toUpperCase() || "П"
      : parts.length >= 2
        ? `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
        : (clean[0] ?? "П").toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-selected font-bold text-accent-text ${dims}`}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}
