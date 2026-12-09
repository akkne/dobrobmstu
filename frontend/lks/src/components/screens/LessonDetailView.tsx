"use client";

import React from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, Layers, MapPin, Plus, User, Users, Video } from "lucide-react";
import { LessonRow } from "@/components/shared/LessonRow";
import { TaskRow } from "@/components/shared/TaskRow";
import { Chip } from "@/components/ui/Badges";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { classStatus } from "@/lib/domain/calendar";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { dateLabel } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function LessonDetailView({ lessonId }: { lessonId: string }) {
  const { lang, lessons, tasks, group, meetings, effectiveRole, openDialog } = usePortal();

  const item = lessons.find((entry) => entry.id === lessonId) ?? lessons[0];
  if (!item) {
    return (
      <GlassPanel className="grid gap-3">
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "На выбранный день занятий нет", "No classes scheduled for this day")}
        </p>
        <div>
          <Link href="/calendar" className="btn-glass-pill">
            {tr(lang, "К календарю", "Back to calendar")}
          </Link>
        </div>
      </GlassPanel>
    );
  }

  const sameDay = lessons.filter((entry) => entry.day === item.day);
  const related = item.id === "programming" ? tasks.find((t) => t.id === "program") : undefined;
  const meeting = meetings.find((m) => m.lesson === item.id);
  const status = classStatus(item);

  const facts = [
    {
      Icon: CalendarDays,
      label: tr(lang, "Дата и время", "Date & time"),
      value: `${dateLabel(item.day, lang)}, ${item.start}–${item.end}`,
    },
    {
      Icon: Layers,
      label: tr(lang, "Вид занятия", "Class type"),
      value: word(lang, KIND_LABELS[item.kind]),
    },
    {
      Icon: User,
      label: tr(lang, "Преподаватель", "Instructor"),
      value: item.teacher || tr(lang, "Преподаватель не указан", "Instructor not listed"),
    },
    {
      Icon: Users,
      label: tr(lang, "Группа", "Group"),
      value: group,
    },
  ];

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3.5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink">
            {tr(lang, "Учёба", "Study")}
          </h1>
          <Link
            href="/calendar"
            className="mt-1 inline-flex min-h-[33px] items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "К календарю", "Back to calendar")}</span>
          </Link>
        </div>
        <Link href="/study" className="btn-glass-pill">
          {tr(lang, "Все задачи", "All tasks")}
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,30%)_minmax(0,1fr)] gap-4 items-stretch">
        <GlassPanel className="grid content-start gap-3.5 min-h-[340px]">
          <div>
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Занятия", "Classes")}
            </h2>
            <p className="text-[13px] text-ink-muted">{dateLabel(item.day, lang)}</p>
          </div>
          <div className="grid divide-y divide-hairline">
            {sameDay.map((entry) => (
              <LessonRow key={entry.id} lesson={entry} selected={entry.id === item.id} />
            ))}
          </div>
        </GlassPanel>

        <GlassPanel className="grid content-start gap-4 min-h-[340px]">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[22px] sm:text-[26px] font-bold leading-tight tracking-tight text-ink wrap-anywhere">
              {item.title}
            </h2>
            <Chip neutral={item.room !== null}>
              {item.room === null ? tr(lang, "Онлайн", "Online") : tr(lang, "Очно", "In-person")}
            </Chip>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-hairline bg-hairline">
            {facts.map(({ Icon, label, value }) => (
              <div key={label} className="bg-bento-cell flex items-start gap-2.5 p-3 min-w-0">
                <Icon className="mt-0.5 h-[17px] w-[17px] shrink-0 text-accent-text" aria-hidden="true" />
                <span className="min-w-0">
                  <small className="block text-[12px] text-ink-muted">{label}</small>
                  <strong className="tabular-num block text-[14px] font-semibold text-ink wrap-anywhere">
                    {value}
                  </strong>
                </span>
              </div>
            ))}
          </div>

          {status === "cancelled" && (
            <p className="text-[13px] font-medium text-danger">
              {tr(lang, "Занятие отменено", "Class cancelled")}
            </p>
          )}
          {status === "moved" && item.previousTime && (
            <p className="text-[13px] text-ink-muted">
              {tr(lang, "Перенос с", "Moved from")} {item.previousTime}
            </p>
          )}

          {item.topic && (
            <div>
              <h3 className="text-[15px] font-semibold text-ink">
                {tr(lang, "Тема занятия", "Topic")}
              </h3>
              <p className="mt-0.5 text-[14px] text-ink-secondary">{item.topic}</p>
            </div>
          )}

          {item.room === null ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <PrimaryPill onClick={() => openDialog("conference", item.id)}>
                <Video className="h-4 w-4" aria-hidden="true" />
                {tr(lang, "Войти в конференцию", "Join conference")}
              </PrimaryPill>
              {effectiveRole === "teacher" && (
                <GlassPill onClick={() => openDialog("manage-meeting", item.id)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {meeting
                    ? tr(lang, "Управление конференцией", "Manage meeting")
                    : tr(lang, "Создать конференцию", "Create meeting")}
                </GlassPill>
              )}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[14px] text-ink-muted">
              <MapPin className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
              <span>{item.room}</span>
            </p>
          )}

          {related && (
            <>
              <hr className="border-0 border-t border-hairline" />
              <div className="grid gap-1">
                <h3 className="text-[15px] font-semibold text-ink">
                  {tr(lang, "Задача к занятию", "Class task")}
                </h3>
                <TaskRow task={related} />
              </div>
            </>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
