"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { JoinLessonConference } from "./JoinLessonConference";
import { GlassModal } from "@/components/ui/GlassModal";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { formatTimeRange } from "@/lib/i18n/format";
import type { Language, Lesson } from "@/lib/schemas/portal";

export type CalendarFacts = Array<[label: string, value: ReactNode]>;

export function CalendarEntryDialog({ title, facts, lang, onClose, children, lessonId }: {
  title: string;
  facts?: CalendarFacts;
  lessonId?: string;
  lang: Language;
  onClose: () => void;
  children?: ReactNode;
}) {
  return createPortal(
    <GlassModal open title={title} onClose={onClose} closeLabel={tr(lang, "Закрыть", "Close")}>
      {facts?.length ? (
        <dl className="glass-inset grid gap-3 rounded-2xl p-4 text-sm">
          {facts.map(([label, value]) => value && (
            <div key={label} className="min-w-0">
              <dt className="font-semibold text-ink-muted">{label}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap wrap-anywhere text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {lessonId && <JoinLessonConference key={lessonId} lessonId={lessonId} lang={lang} />}
      {children}
    </GlassModal>,
    document.body,
  );
}

export function scheduledLessonFacts(lesson: Lesson, lang: Language, teacher: ReactNode = lesson.teacher): CalendarFacts {
  const status = lesson.status === "cancelled" ? tr(lang, "Отменено", "Cancelled")
    : lesson.status === "moved" ? tr(lang, "Перенесено", "Moved") : null;
  return [
    [tr(lang, "Дата и время", "Date and time"), formatTimeRange(lesson, lang)],
    [tr(lang, "Вид занятия", "Class type"), word(lang, KIND_LABELS[lesson.kind])],
    [tr(lang, "Аудитория", "Room"), lesson.room],
    [tr(lang, "Преподаватель", "Instructor"), teacher],
    [tr(lang, "Группа", "Group"), lesson.groupId],
    [tr(lang, "Статус", "Status"), status],
  ];
}
