"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { tr } from "@/lib/i18n/dictionaries";
import type { Lesson } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function LessonRow({
  lesson,
  selected = false,
  onClick,
}: {
  lesson: Lesson;
  selected?: boolean;
  onClick?: () => void;
}) {
  const { lang } = usePortal();

  const content = (
    <>
      {selected && (
        <motion.span
          layoutId="burmalstu-lesson-bar"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-accent"
        />
      )}
      <time className="tabular-num shrink-0 rounded-[9px] bg-selected px-2 py-1 text-[12px] font-semibold text-accent-text">
        {lesson.start}
      </time>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <strong className="block font-semibold text-ink">{lesson.title}</strong>
        <small className="block text-[13px] text-ink-muted">
          {lesson.room ?? tr(lang, "Онлайн", "Online")}
        </small>
      </span>
    </>
  );

  const classes = `relative flex min-h-[44px] w-full items-center gap-2.5 px-2.5 py-2 text-left transition-all duration-150 ${
    selected
      ? "rounded-[14px] bg-selected shadow-xs"
      : "rounded-[12px] hover:bg-inset"
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`${classes} cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return (
    <Link href={`/lesson/${encodeURIComponent(lesson.id)}`} className={classes}>
      {content}
    </Link>
  );
}
