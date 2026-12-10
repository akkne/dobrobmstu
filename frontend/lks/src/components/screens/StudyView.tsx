"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Compass,
  GraduationCap,
  Plus,
  RotateCcw,
} from "lucide-react";
import { MeetingNoticeBanner } from "@/components/shared/MeetingNoticeBanner";
import { TaskRow } from "@/components/shared/TaskRow";
import {
  categoryLabel,
  intensityBadgeClass,
  intensityLabel,
} from "@/components/shared/WorkloadAnalytics";
import { PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { RETAKE_SLOTS } from "@/lib/domain/demo-data";
import { computeGradesSummary, DEMO_SUBJECT_GRADES } from "@/lib/domain/grades-data";
import type { PlanSlot } from "@/lib/domain/planner";
import { computeWorkloadAnalytics } from "@/lib/domain/workload-analytics";
import { tr } from "@/lib/i18n/dictionaries";
import { capitalize, dateShort, formatDay, formatDuration } from "@/lib/i18n/format";
import type {
  CalendarEvent,
  Language,
  Lesson,
  PlannerPrefs,
  PortalTask,
  TaskCategory,
} from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

const TOOL_TILE =
  "group flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors hover:bg-hover";

function tasksByDeadline(tasks: PortalTask[]) {
  const groups = new Map<string, PortalTask[]>();
  const ordered = [...tasks].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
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
  const {
    lang,
    day,
    visibleTasks,
    pendingTasks,
    lessons,
    events,
    placed,
    plannerPrefs,
    openDialog,
  } = usePortal();
  const [filter, setFilter] = useState<"upcoming" | "completed">("upcoming");
  const selectedFilter = useRef<HTMLButtonElement>(null);

  const showCompleted = filter === "completed";
  const completed = visibleTasks.filter((task) => task.done);
  const upcomingByDeadline = tasksByDeadline(pendingTasks);
  const groups = showCompleted ? tasksByDeadline(completed) : upcomingByDeadline;
  const courseCount = new Set(lessons.map((l) => l.title)).size;
  const fallGrades = DEMO_SUBJECT_GRADES.filter((g) => g.semester === "fall-2026");
  const gradesSummary = computeGradesSummary(fallGrades);

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Учёба", "Study")}
        actions={
          <PrimaryPill
            onClick={() => {
              setFilter("upcoming");
              openDialog("new-task");
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            {tr(lang, "Добавить задачу", "Add task")}
          </PrimaryPill>
        }
      />

      <MeetingNoticeBanner />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="blue"
          aria-labelledby="study-tasks-heading"
          className="overview-reveal grid gap-4 sm:gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <CheckSquare className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="study-tasks-heading" className="text-xl font-bold tracking-tight text-ink">
                {tr(lang, "Задачи", "Tasks")}
              </h2>
            </div>
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              options={[
                {
                  value: "upcoming",
                  label: tr(lang, "Предстоит", "Upcoming"),
                  count: pendingTasks.length,
                },
                {
                  value: "completed",
                  label: tr(lang, "Выполнено", "Completed"),
                  count: completed.length,
                },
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
                message={
                  showCompleted
                    ? tr(lang, "Выполненных задач пока нет", "No completed tasks yet")
                    : tr(lang, "Нет открытых задач", "No open tasks")
                }
              />
            )}
          </div>
        </InteractiveCard>

        <aside className="grid min-w-0 gap-4">
          <StudyWorkload
            lang={lang}
            day={day}
            lessons={lessons}
            events={events}
            placed={placed}
            plannerPrefs={plannerPrefs}
            visibleTasks={visibleTasks}
            pendingTasks={pendingTasks}
            upcomingByDeadline={upcomingByDeadline}
            completed={completed.length}
            totalTasks={visibleTasks.length}
          />

          <InteractiveCard
            as="section"
            rim
            dotGrid
            tilt={false}
            accent="violet"
            className="overview-reveal overview-reveal-secondary grid gap-3"
            aria-labelledby="study-tools-heading"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
                <Compass className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="study-tools-heading" className="text-lg font-bold tracking-tight text-ink">
                {tr(lang, "Быстрый доступ", "Quick access")}
              </h2>
            </div>

            <div className="grid gap-1">
              <Link href="/curriculum" className={TOOL_TILE}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)] transition-transform duration-200 group-hover:scale-105">
                  <BookOpen className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink group-hover:text-accent-text transition-colors">
                    {tr(lang, "Учебный план", "Curriculum")}
                  </span>
                  <span className="block text-[12px] text-ink-muted tabular-num">
                    {tr(lang, `Дисциплин: ${courseCount}`, `Courses: ${courseCount}`)}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>

              <button type="button" className={TOOL_TILE} onClick={() => openDialog("retakes")}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-amber)] text-[var(--tint-amber-ink)] transition-transform duration-200 group-hover:scale-105">
                  <RotateCcw className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink group-hover:text-accent-text transition-colors">
                    {tr(lang, "Пересдачи", "Retakes")}
                  </span>
                  <span className="block text-[12px] text-ink-muted tabular-num">
                    {tr(lang, `Доступно слотов: ${RETAKE_SLOTS.length}`, `Available slots: ${RETAKE_SLOTS.length}`)}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>

              <Link href="/grades" className={TOOL_TILE}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)] transition-transform duration-200 group-hover:scale-105">
                  <GraduationCap className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink group-hover:text-accent-text transition-colors">
                    {tr(lang, "Успеваемость", "Academic progress")}
                  </span>
                  <span className="block text-[12px] text-ink-muted tabular-num">
                    {tr(
                      lang,
                      `Средний балл: ${gradesSummary.gpa.toFixed(2)} · ${gradesSummary.avgScore}/100`,
                      `GPA: ${gradesSummary.gpa.toFixed(2)} · ${gradesSummary.avgScore}/100`,
                    )}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </InteractiveCard>
        </aside>
      </div>
    </div>
  );
}

const STUDY_CATEGORY_COLOR: Record<TaskCategory, string> = {
  homework: "var(--kind-lecture-line)",
  prep: "var(--kind-online-line)",
  other: "var(--kind-seminar-line)",
};

function StudyWorkload({
  lang,
  day,
  lessons,
  events,
  placed,
  plannerPrefs,
  visibleTasks,
  pendingTasks,
  upcomingByDeadline,
  completed,
  totalTasks,
}: {
  lang: Language;
  day: string;
  lessons: Lesson[];
  events: CalendarEvent[];
  placed: PlanSlot[];
  plannerPrefs: PlannerPrefs;
  visibleTasks: PortalTask[];
  pendingTasks: PortalTask[];
  upcomingByDeadline: Map<string, PortalTask[]>;
  completed: number;
  totalTasks: number;
}) {
  const analytics = computeWorkloadAnalytics({
    referenceDay: day,
    lessons,
    visibleTasks,
    pendingTasks,
    events,
    placed,
    plannerPrefs,
  });
  const perDay = Array.from(upcomingByDeadline, ([d, tasks]) => ({
    day: d,
    minutes: tasks.reduce((sum, task) => sum + task.minutes, 0),
  }));
  const totalMinutes = perDay.reduce((sum, { minutes }) => sum + minutes, 0);
  const maxMinutes = perDay.reduce((max, { minutes }) => Math.max(max, minutes), 1);
  const completionLabel = tr(
    lang,
    `Выполнено ${completed} из ${totalTasks}`,
    `Completed ${completed} of ${totalTasks}`,
  );
  const completionPct = totalTasks ? (100 * completed) / totalTasks : 0;

  return (
    <InteractiveCard
      as="section"
      rim
      dotGrid
      tilt={false}
      accent="teal"
      aria-labelledby="study-workload-heading"
      className="overview-reveal overview-reveal-secondary grid gap-4"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <BarChart3 className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 id="study-workload-heading" className="text-lg font-bold tracking-tight text-ink">
              {tr(lang, "Распределение нагрузки", "Workload distribution")}
            </h2>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${intensityBadgeClass(
              analytics.intensity,
            )}`}
          >
            {intensityLabel(analytics.intensity, lang)}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="tabular-num text-3xl font-bold tracking-tight text-ink">
            {formatDuration(totalMinutes, lang)}
          </span>
          <span className="text-[13px] text-ink-muted">
            {tr(lang, "осталось по задачам", "remaining on tasks")}
          </span>
        </div>
      </div>

      {totalMinutes > 0 && (
        <div className="grid gap-2 border-t border-hairline pt-3">
          <h3 className="text-[13px] font-semibold text-ink-secondary">
            {tr(lang, "По типам задач", "By task type")}
          </h3>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-inset" aria-hidden="true">
            {analytics.taskCategories
              .filter((cat) => cat.pendingMinutes > 0)
              .map((cat) => (
                <span
                  key={cat.category}
                  style={{
                    width: `${Math.max(4, cat.sharePct)}%`,
                    backgroundColor: STUDY_CATEGORY_COLOR[cat.category],
                  }}
                  className="block h-full border-r border-canvas/50 last:border-r-0"
                />
              ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-muted tabular-num">
            {analytics.taskCategories.map((cat) => (
              <span key={cat.category} className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: STUDY_CATEGORY_COLOR[cat.category] }}
                  aria-hidden="true"
                />
                <span>{categoryLabel(cat.category, lang)}</span>
                <strong className="text-ink">{cat.pendingCount}</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {perDay.length > 0 && (
        <div className="grid gap-2.5 border-t border-hairline pt-3">
          <h3 className="text-[13px] font-semibold text-ink-secondary">
            {tr(lang, "По дням сдачи", "By due date")}
          </h3>
          <ul role="list" className="grid gap-2">
            {perDay.map(({ day, minutes }) => (
              <li
                key={day}
                className="tabular-num grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 text-xs"
              >
                <time dateTime={day} className="text-ink-muted">
                  {dateShort(day, lang)}
                </time>
                <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                  <motion.span
                    initial={{ width: 0 }}
                    animate={{ width: `${(100 * minutes) / maxMinutes}%` }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="block h-full rounded-full bg-accent"
                  />
                </div>
                <span className="min-w-[4rem] text-right font-medium text-ink">
                  {formatDuration(minutes, lang)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2 border-t border-hairline pt-3">
        <p className="tabular-num text-[13px] text-ink-muted">{completionLabel}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
          <motion.span
            initial={{ width: 0 }}
            animate={{ width: `${completionPct}%` }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="block h-full rounded-full bg-accent"
          />
        </div>
      </div>

      <Link
        href="/planner"
        className="group flex min-h-10 items-center justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent-text transition-colors hover:bg-selected"
      >
        {tr(lang, "Открыть планировщик", "Open planner")}
        <ArrowRight
          className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </InteractiveCard>
  );
}
