"use client";

import React from "react";
import { Loader2 } from "lucide-react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
}

export function PrimaryPill({
  children,
  className = "",
  loading = false,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`btn-primary-pill cursor-pointer ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function GlassPill({
  children,
  className = "",
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`btn-glass-pill cursor-pointer ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function DangerPill({
  children,
  className = "",
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`btn-danger-pill cursor-pointer ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function RoundButton({
  children,
  className = "",
  ghost = false,
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { ghost?: boolean }) {
  return (
    <button
      type={type}
      className={`inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full cursor-pointer transition-colors ${
        ghost
          ? "hover:bg-hover text-ink"
          : "bg-glass-strong border border-glass-border shadow-glass hover:bg-selected"
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function AccentLinkButton({
  children,
  className = "",
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[33px] max-w-full items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80 cursor-pointer ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
