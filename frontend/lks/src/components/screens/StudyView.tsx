"use client";

import React from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Notebook, Plus } from "lucide-react";
import { motion } from "framer-motion";
import { MeetingNoticeBanner } from "@/components/shared/MeetingNoticeBanner";
import { TaskRow } from "@/components/shared/TaskRow";
import { TelegramLinkButton } from "@/components/shared/TelegramLinkButton";
import { Chip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { tr } from "@/lib/i18n/dictionaries";
import { dateShort, formatDuration } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function StudyView() {
  const { lang, visibleTasks, pendingTasks, openDialog } = usePortal();

  const remaining = [...pendingTasks].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.priority === "high") - Number(a.priority === "high"),
  );
  const completed = visibleTasks.filter((t) => t.done);
  const completedCount = visibleTasks.length - remaining.length;
  const completionPct =
    visibleTasks.length > 0 ? Math.round((completedCount / visibleTasks.length) * 100) : 100;

  const byDeadline = new Map<string, number>();
  for (const t of remaining) {
    byDeadline.set(t.date, (byDeadline.get(t.date) ?? 0) + t.minutes);
  }
  const perDay = Array.from(byDeadline.entries()).sort(([a], [b]) => a.localeCompare(b));
  const maxTime = Math.max(1, ...byDeadline.values());
  const totalMinutes = remaining.reduce((sum, item) => sum + item.minutes, 0);

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Учёба", "Study")}
        subtitle={tr(
          lang,
          "Задачи, дедлайны, расчёт нагрузки и учебный план",
          "Assignments, deadlines, workload tracking and curriculum",
        )}
        actions={
          <>
            <PrimaryPill onClick={() => openDialog("new-task")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr(lang, "Добавить задачу", "Add task")}
            </PrimaryPill>
            <TelegramLinkButton lang={lang} />
            <GlassPill onClick={() => openDialog("curriculum")}>
              {tr(lang, "Учебная программа", "Curriculum")}
            </GlassPill>
            <GlassPill onClick={() => openDialog("retakes")}>
              {tr(lang, "Пересдачи", "Retakes")}
            </GlassPill>
            <Link href="/notes" className="btn-glass-pill">
              <Notebook className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Заметки", "Notes")}</span>
            </Link>
          </>
        }
      />

      <MeetingNoticeBanner />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-stretch">
        <GlassPanel className="grid content-start gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Предстоит", "Upcoming")}
            </h2>
            <Chip>{remaining.length}</Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {remaining.length ? (
              remaining.map((task) => <TaskRow key={task.id} task={task} />)
            ) : (
              <StateBlock
                variant="empty"
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                message={tr(lang, "Все задачи выполнены", "All tasks are complete")}
              />
            )}
          </div>

          <hr className="border-0 border-t border-hairline my-1" />

          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Готово", "Completed")}
            </h2>
            <Chip neutral>{completed.length}</Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {completed.length ? (
              completed.map((task) => <TaskRow key={task.id} task={task} />)
            ) : (
              <StateBlock
                variant="empty"
                message={tr(lang, "Выполненных задач пока нет", "No completed tasks yet")}
              />
            )}
          </div>
        </GlassPanel>

        <GlassPanel as="aside" className="grid content-start gap-4">
          <div>
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Распределение нагрузки", "Workload distribution")}
            </h2>
            <p className="text-[13px] text-ink-muted">
              {tr(lang, "По дням сдачи", "By due date")}
            </p>
          </div>

          <div className="glass-inset rounded-[16px] p-3.5 grid gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="tabular-num text-[26px] font-bold leading-tight tracking-tight text-ink">
                {formatDuration(totalMinutes, lang)}
              </div>
              <span className="tabular-num text-[12px] font-semibold text-accent-text">
                {completionPct}%
              </span>
            </div>
            <p className="text-[12px] text-ink-muted">
              {tr(lang, "Осталось по задачам", "Remaining on tasks")}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-selected" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${completionPct}%` }}
                transition={{ type: "spring", stiffness: 260, damping: 28 }}
                className="block h-full rounded-full bg-accent"
              />
            </div>
          </div>

          <div className="grid gap-3">
            {perDay.map(([d, mins]) => {
              const pct = Math.round((100 * mins) / maxTime);
              return (
                <div
                  key={d}
                  className="tabular-num grid grid-cols-[52px_minmax(0,1fr)_68px] items-center gap-2 text-[12px]"
                >
                  <span className="text-ink-muted">{dateShort(d, lang)}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                    <motion.span
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      className="block h-full rounded-full bg-accent"
                    />
                  </div>
                  <span className="text-right font-medium text-ink">{formatDuration(mins, lang)}</span>
                </div>
              );
            })}
          </div>

          <p className="border-t border-hairline pt-2.5 text-[13px] text-ink-muted tabular-num">
            {tr(
              lang,
              `Выполнено ${completedCount} из ${visibleTasks.length}`,
              `Completed ${completedCount} of ${visibleTasks.length}`,
            )}
          </p>

          <Link
            href="/planner"
            className="inline-flex min-h-[33px] w-max items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80"
          >
            <span>{tr(lang, "Распределение нагрузки", "Workload planning")}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </GlassPanel>
      </div>
    </div>
  );
}
