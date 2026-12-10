"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronRight, Notebook, Plus, RotateCcw } from "lucide-react";
import { MeetingNoticeBanner } from "@/components/shared/MeetingNoticeBanner";
import { TaskRow } from "@/components/shared/TaskRow";
import { TelegramLinkButton } from "@/components/shared/TelegramLinkButton";
import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { tr } from "@/lib/i18n/dictionaries";
import { capitalize, dateShort, formatDay, formatDuration } from "@/lib/i18n/format";
import type { Language, PortalTask } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

const TOOL_ROW = "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-ink transition-colors hover:bg-hover";

function tasksByDeadline(tasks: PortalTask[]) {
  const groups = new Map<string, PortalTask[]>();
  const ordered = [...tasks].sort(
    (a, b) => a.date.localeCompare(b.date) ||
      Number(b.priority === "high") - Number(a.priority === "high"),
  );
  for (const task of ordered) {
    const group = groups.get(task.date);
    if (group) group.push(task);
    else groups.set(task.date, [task]);
  }
  return groups;
}

export function StudyView() {
  const { lang, visibleTasks, pendingTasks, openDialog } = usePortal();
  const [filter, setFilter] = useState<"upcoming" | "completed">("upcoming");
  const selectedFilter = useRef<HTMLButtonElement>(null);

  const showCompleted = filter === "completed";
  const completed = visibleTasks.filter((task) => task.done);
  const upcomingByDeadline = tasksByDeadline(pendingTasks);
  const groups = showCompleted ? tasksByDeadline(completed) : upcomingByDeadline;

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Учёба", "Study")}
        actions={
          <>
            <PrimaryPill onClick={() => {
              setFilter("upcoming");
              openDialog("new-task");
            }}>
              <Plus className="size-4" aria-hidden="true" />
              {tr(lang, "Добавить задачу", "Add task")}
            </PrimaryPill>
            <TelegramLinkButton lang={lang} />
          </>
        }
      />

      <MeetingNoticeBanner />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GlassPanel aria-labelledby="study-tasks-heading" className="grid gap-4 sm:gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="study-tasks-heading" className="text-xl font-bold tracking-tight text-ink">
              {tr(lang, "Задачи", "Tasks")}
            </h2>
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              options={[
                { value: "upcoming", label: tr(lang, "Предстоит", "Upcoming"), count: pendingTasks.length },
                { value: "completed", label: tr(lang, "Выполнено", "Completed"), count: completed.length },
              ]}
              ariaLabel={tr(lang, "Статус задач", "Task status")}
              layoutId="study-task-filter"
              activeButtonRef={selectedFilter}
            />
          </div>

          <div
            className="grid gap-3"
            onChange={(event) => {
              if (event.target === document.activeElement) selectedFilter.current?.focus();
            }}
          >
            {Array.from(groups, ([day, tasks]) => (
              <div key={day}>
                <h3 className="flex items-center gap-2 rounded-lg bg-hover px-2.5 py-2 text-[13px] font-semibold text-ink-secondary">
                  <CalendarDays className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <time dateTime={day}>
                    {capitalize(formatDay(day, lang, { weekday: "long", day: "numeric", month: "long" }))}
                  </time>
                </h3>
                <ul role="list" className="divide-y divide-hairline">
                  {tasks.map((task) => (
                    <li key={task.id}>
                      <TaskRow task={task} groupedByDate />
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {groups.size === 0 && (
              <StateBlock
                variant="empty"
                icon={showCompleted ? undefined : <CheckCircle2 className="size-4" aria-hidden="true" />}
                message={showCompleted
                  ? tr(lang, "Выполненных задач пока нет", "No completed tasks yet")
                  : tr(lang, "Нет открытых задач", "No open tasks")}
              />
            )}
          </div>
        </GlassPanel>

        <aside className="grid min-w-0 gap-4">
          <StudyWorkload
            lang={lang}
            upcomingByDeadline={upcomingByDeadline}
            completed={completed.length}
            totalTasks={visibleTasks.length}
          />

          <GlassPanel className="grid gap-2" aria-labelledby="study-tools-heading">
            <h2 id="study-tools-heading" className="text-lg font-bold tracking-tight text-ink">
              {tr(lang, "Быстрый доступ", "Quick access")}
            </h2>
            <div className="grid">
              <button type="button" className={TOOL_ROW} onClick={() => openDialog("curriculum")}>
                <BookOpen className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span className="flex-1">{tr(lang, "Учебная программа", "Curriculum")}</span>
                <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
              </button>
              <button type="button" className={TOOL_ROW} onClick={() => openDialog("retakes")}>
                <RotateCcw className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span className="flex-1">{tr(lang, "Пересдачи", "Retakes")}</span>
                <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
              </button>
              <Link href="/notes" className={TOOL_ROW}>
                <Notebook className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span className="flex-1">{tr(lang, "Заметки", "Notes")}</span>
                <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
              </Link>
            </div>
          </GlassPanel>
        </aside>
      </div>
    </div>
  );
}

function StudyWorkload({
  lang,
  upcomingByDeadline,
  completed,
  totalTasks,
}: {
  lang: Language;
  upcomingByDeadline: Map<string, PortalTask[]>;
  completed: number;
  totalTasks: number;
}) {
  const perDay = Array.from(upcomingByDeadline, ([day, tasks]) => ({
    day,
    minutes: tasks.reduce((sum, task) => sum + task.minutes, 0),
  }));
  const totalMinutes = perDay.reduce((sum, { minutes }) => sum + minutes, 0);
  const maxMinutes = perDay.reduce((max, { minutes }) => Math.max(max, minutes), 1);
  const completionLabel = tr(lang, `Выполнено ${completed} из ${totalTasks}`, `Completed ${completed} of ${totalTasks}`);

  return (
    <GlassPanel aria-labelledby="study-workload-heading" className="grid gap-4">
      <div>
        <h2 id="study-workload-heading" className="text-lg font-bold tracking-tight text-ink">
          {tr(lang, "Распределение нагрузки", "Workload distribution")}
        </h2>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="tabular-num text-3xl font-bold tracking-tight text-ink">
            {formatDuration(totalMinutes, lang)}
          </span>
          <span className="text-[13px] text-ink-muted">
            {tr(lang, "осталось по задачам", "remaining on tasks")}
          </span>
        </div>
      </div>

      {perDay.length > 0 && (
        <div className="grid gap-2.5 border-t border-hairline pt-3">
          <h3 className="text-[13px] font-semibold text-ink-secondary">{tr(lang, "По дням сдачи", "By due date")}</h3>
          <ul role="list" className="grid gap-2">
            {perDay.map(({ day, minutes }) => (
              <li key={day} className="tabular-num grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 text-xs">
                <time dateTime={day} className="text-ink-muted">{dateShort(day, lang)}</time>
                <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${100 * minutes / maxMinutes}%` }} />
                </div>
                <span className="min-w-[4rem] text-right font-medium text-ink">{formatDuration(minutes, lang)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2 border-t border-hairline pt-3">
        <p className="tabular-num text-[13px] text-ink-muted">{completionLabel}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-accent motion-safe:transition-[width]"
            style={{ width: `${totalTasks ? 100 * completed / totalTasks : 0}%` }}
          />
        </div>
      </div>

      <Link href="/planner" className="flex min-h-10 items-center justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent-text transition-colors hover:bg-selected">
        {tr(lang, "Открыть планировщик", "Open planner")}
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>
    </GlassPanel>
  );
}
