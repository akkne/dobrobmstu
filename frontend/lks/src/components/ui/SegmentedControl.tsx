"use client";

import React from "react";
import { motion } from "framer-motion";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  layoutId: string;
  compact?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId,
  compact = false,
}: SegmentedControlProps<T>) {
  return (
    <div
      className="glass-inset inline-flex flex-wrap items-center justify-center gap-0.5 rounded-[18px] sm:rounded-full p-[3px]"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`relative z-0 min-h-[28px] rounded-full font-semibold transition-colors cursor-pointer ${
              compact ? "px-2.5 py-1 text-[12px]" : "px-3 py-1 text-[12px]"
            } ${active ? "text-accent-text" : "text-ink-secondary hover:text-accent-text"}`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className="absolute inset-0 -z-10 rounded-full bg-selected shadow-xs"
              />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
