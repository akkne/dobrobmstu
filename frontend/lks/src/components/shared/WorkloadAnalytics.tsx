"use client";

import React, { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Flame,
  Layers,
  Pencil,
  PieChart,
  TrendingUp,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { DEMO_NOW_CLOCK, TODAY } from "@/lib/domain/demo-data";
import {
  computeWorkloadAnalytics,
  type ActivitySliceId,
  type DailyLoadPoint,
  type DeadlineUrgency,
  type LoadIntensity,
  type WorkloadSummary,
  type WorkloadTaskGroup,
} from "@/lib/domain/workload-analytics";
import { tr } from "@/lib/i18n/dictionaries";
import {
  capitalize,
  dateShort,
  formatDay,
  formatDuration,
  formatRemainingTime,
  mins,
} from "@/lib/i18n/format";
import type { Language, TaskPriority } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

type ChartMode = "stacked" | "trend";
type CategoryFilter = "all" | WorkloadTaskGroup;
type BreakdownMode = "subjects" | "deadlines";

const ACTIVITY_COLOR: Record<ActivitySliceId, string> = {
  lecture: "var(--kind-lecture-line)",
  seminar: "var(--kind-seminar-line)",
  practice: "var(--kind-practice-line)",
  online: "var(--kind-online-line)",
  unknown: "var(--text-muted)",
  homework: "var(--kind-lecture-line)",
  prep: "var(--kind-online-line)",
  other: "var(--kind-seminar-line)",
  personal: "var(--kind-personal-line)",
};

export const CATEGORY_COLOR: Record<WorkloadTaskGroup, string> = {
  homework: "var(--kind-lecture-line)",
  prep: "var(--kind-online-line)",
  other: "var(--kind-seminar-line)",
  noSubject: "var(--text-muted)",
};

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  high: "var(--status-danger)",
  normal: "var(--accent-primary)",
  low: "var(--kind-seminar-line)",
};

export function intensityLabel(intensity: LoadIntensity, lang: Language): string {
  switch (intensity) {
    case "light":
      return tr(lang, "Лёгкая", "Light");
    case "balanced":
      return tr(lang, "Сбалансированная", "Balanced");
    case "elevated":
      return tr(lang, "Повышенная", "Elevated");
    case "high":
      return tr(lang, "Высокая", "High");
  }
}

export function intensityBadgeClass(intensity: LoadIntensity): string {
  switch (intensity) {
    case "light":
      return "border border-success-border bg-success-bg text-success";
    case "balanced":
      return "border border-[var(--kind-lecture-line)]/30 bg-[var(--kind-lecture-bg)] text-[var(--kind-lecture-ink)]";
    case "elevated":
      return "border border-warning-border bg-warning-bg text-warning";
    case "high":
      return "border border-danger-border bg-danger-bg text-danger";
  }
}

function intensityColor(intensity: LoadIntensity): string {
  switch (intensity) {
    case "light":
      return "var(--status-success)";
    case "balanced":
      return "var(--kind-lecture-line)";
    case "elevated":
      return "var(--status-warning)";
    case "high":
      return "var(--status-danger)";
  }
}

function intensityHint(intensity: LoadIntensity, lang: Language): string {
  switch (intensity) {
    case "light":
      return tr(
        lang,
        "Есть запас времени для повторения и отдыха.",
        "Plenty of room left for review and rest.",
      );
    case "balanced":
      return tr(
        lang,
        "Ровный учебный ритм без перегрузки.",
        "Steady study rhythm without overload.",
      );
    case "elevated":
      return tr(
        lang,
        "Плотная неделя — распределите задачи заранее.",
        "Busy week — spread tasks out ahead of time.",
      );
    case "high":
      return tr(
        lang,
        "Высокая плотность — оставьте окна под отдых.",
        "High density — keep buffer slots for recovery.",
      );
  }
}

export function categoryLabel(category: WorkloadTaskGroup, lang: Language): string {
  switch (category) {
    case "homework":
      return tr(lang, "Домашние задания", "Homework");
    case "prep":
      return tr(lang, "Подготовка", "Preparation");
    case "other":
      return tr(lang, "Прочие задачи", "Other tasks");
    case "noSubject":
      return tr(lang, "Без дисциплины", "No subject");
  }
}

function activityLabel(id: ActivitySliceId, lang: Language): string {
  switch (id) {
    case "lecture":
      return tr(lang, "Лекции", "Lectures");
    case "seminar":
      return tr(lang, "Семинары", "Seminars");
    case "practice":
      return tr(lang, "Практика", "Practice");
    case "online":
      return tr(lang, "Онлайн-пары", "Online classes");
    case "unknown":
      return tr(lang, "Занятия без типа", "Classes without a type");
    case "homework":
      return tr(lang, "Домашние задания", "Homework");
    case "prep":
      return tr(lang, "Подготовка", "Preparation");
    case "other":
      return tr(lang, "Прочие задачи", "Other tasks");
    case "personal":
      return tr(lang, "Личные события", "Personal events");
  }
}

function priorityLabel(priority: TaskPriority, lang: Language): string {
  switch (priority) {
    case "high":
      return tr(lang, "Высокий", "High");
    case "normal":
      return tr(lang, "Обычный", "Normal");
    case "low":
      return tr(lang, "Низкий", "Low");
  }
}

function deadlineBarColor(urgency: DeadlineUrgency, highPriorityCount: number): string {
  if (urgency === "overdue" || urgency === "today" || highPriorityCount > 0) {
    return "var(--status-danger)";
  }
  if (urgency === "soon") {
    return "var(--status-warning)";
  }
  return "var(--kind-online-line)";
}

function deadlineTextClass(urgency: DeadlineUrgency): string {
  if (urgency === "overdue" || urgency === "today") {
    return "text-danger";
  }
  if (urgency === "soon") {
    return "text-warning";
  }
  return "text-ink";
}

function buildSmoothLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function DemoWorkloadAnalytics() {
  const { lang, day, lessons, visibleTasks, pendingTasks, events, placed, plannerPrefs, openDialog, toggleTask } = usePortal();
  const summary = useMemo(() => computeWorkloadAnalytics({
    referenceDay: day, lessons, visibleTasks, pendingTasks, events, placed, plannerPrefs,
    nowDay: TODAY, nowMinutes: mins(DEMO_NOW_CLOCK),
  }), [day, lessons, visibleTasks, pendingTasks, events, placed, plannerPrefs]);

  return <WorkloadAnalytics
    lang={lang}
    summary={summary}
    visibleTasks={visibleTasks}
    toggleTask={toggleTask}
    editTask={id => openDialog("edit-task", id)}
  />;
}

export interface WorkloadRow {
  id: string;
  title: string;
  group: WorkloadTaskGroup;
  date: string;
  minutes: number | null;
  done: boolean;
  canEdit?: boolean;
  subject?: string;
}

export function WorkloadAnalytics({ lang, summary, visibleTasks, toggleTask, editTask, pending = false }: {
  lang: Language;
  summary: WorkloadSummary;
  visibleTasks: WorkloadRow[];
  toggleTask: (id: string, done: boolean) => void;
  editTask: (id: string) => void;
  pending?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [chartMode, setChartMode] = useState<ChartMode>("stacked");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>("subjects");

  const activeDayPoint: DailyLoadPoint | null = useMemo(() => {
    if (selectedDay) {
      const found = summary.dailySeries.find((d) => d.day === selectedDay);
      if (found) return found;
    }
    return summary.peakDay ?? summary.dailySeries[0] ?? null;
  }, [selectedDay, summary]);

  const filteredTasks = useMemo(() => {
    const base =
      categoryFilter === "all"
        ? visibleTasks
        : visibleTasks.filter((t) => t.group === categoryFilter);
    return [...base].sort(
      (a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date),
    );
  }, [visibleTasks, categoryFilter]);

  const maxDayMinutes = useMemo(() => {
    const rawMax = summary.dailySeries.reduce((m, d) => Math.max(m, d.totalMin), 0);
    return Math.max(240, Math.ceil(rawMax / 60) * 60);
  }, [summary.dailySeries]);

  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutTotal = summary.taskCategories.reduce((s, c) => s + c.pendingMinutes, 0);
  const donutSegments = useMemo(() => {
    const segments: Array<{
      category: WorkloadTaskGroup;
      minutes: number;
      pct: number;
      dashLength: number;
      offset: number;
    }> = [];
    let accumulated = 0;
    for (const cat of summary.taskCategories) {
      if (cat.pendingMinutes <= 0 || donutTotal <= 0) continue;
      const fraction = cat.pendingMinutes / donutTotal;
      const dashLength = fraction * donutCircumference;
      segments.push({
        category: cat.category,
        minutes: cat.pendingMinutes,
        pct: cat.sharePct,
        dashLength,
        offset: -accumulated,
      });
      accumulated += dashLength;
    }
    return segments;
  }, [summary.taskCategories, donutTotal, donutCircumference]);

  const activeCategoryStats =
    categoryFilter === "all"
      ? null
      : summary.taskCategories.find((c) => c.category === categoryFilter) ?? null;

  const gaugeRadius = 38;
  const gaugeArcLength = Math.PI * gaugeRadius;
  const gaugeFillLength = (summary.intensityScore / 100) * gaugeArcLength;

  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringFill = (summary.completionPct / 100) * ringCircumference;

  const maxSubjectMinutes = summary.subjectLoads.reduce(
    (m, s) => Math.max(m, s.totalMinutes),
    1,
  );

  // Trend chart SVG geometry (viewBox 420 x 160)
  const trendW = 420;
  const trendH = 160;
  const trendPadX = 24;
  const trendPadTop = 16;
  const trendPadBottom = 28;
  const trendPlotH = trendH - trendPadTop - trendPadBottom;
  const trendPlotW = trendW - trendPadX * 2;
  const trendPoints = summary.dailySeries.map((d, idx) => {
    const x =
      summary.dailySeries.length > 1
        ? trendPadX + (idx * trendPlotW) / (summary.dailySeries.length - 1)
        : trendW / 2;
    const y = trendPadTop + trendPlotH - (d.totalMin / maxDayMinutes) * trendPlotH;
    return { x, y, point: d };
  });
  const trendLinePath = buildSmoothLinePath(trendPoints);
  const trendAreaPath =
    trendPoints.length > 0
      ? `${trendLinePath} L ${trendPoints[trendPoints.length - 1].x.toFixed(1)} ${(
          trendPadTop + trendPlotH
        ).toFixed(1)} L ${trendPoints[0].x.toFixed(1)} ${(trendPadTop + trendPlotH).toFixed(1)} Z`
      : "";
  const comfortLimitMin = Math.min(maxDayMinutes, Math.max(240, summary.dailyCapacityMinutes));
  const comfortLineY =
    trendPadTop + trendPlotH - (comfortLimitMin / maxDayMinutes) * trendPlotH;

  return (
    <div className="overview-reveal grid gap-4">
      {/* KPI & Load Type Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
        {/* Card 1: Load Type & Gauge */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="violet"
          aria-labelledby="kpi-load-type"
          className="flex flex-col justify-between gap-2.5 h-full"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <Activity className="size-3.5 text-[var(--tint-violet-ink)]" aria-hidden="true" />
              <span id="kpi-load-type">{tr(lang, "Тип нагрузки", "Load type")}</span>
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${intensityBadgeClass(
                summary.intensity,
              )}`}
            >
              {intensityLabel(summary.intensity, lang)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 96 56"
              className="h-14 w-24 shrink-0"
              role="img"
              aria-label={tr(
                lang,
                `Индекс нагрузки ${summary.intensityScore} из 100`,
                `Workload index ${summary.intensityScore} out of 100`,
              )}
            >
              <path
                d={`M 10 48 A ${gaugeRadius} ${gaugeRadius} 0 0 1 86 48`}
                fill="none"
                stroke="var(--surface-selected)"
                strokeWidth="9"
                strokeLinecap="round"
              />
              <motion.path
                d={`M 10 48 A ${gaugeRadius} ${gaugeRadius} 0 0 1 86 48`}
                fill="none"
                stroke={intensityColor(summary.intensity)}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={`${gaugeArcLength} ${gaugeArcLength}`}
                initial={reducedMotion ? false : { strokeDashoffset: gaugeArcLength }}
                animate={{ strokeDashoffset: gaugeArcLength - gaugeFillLength }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
              <text
                x="48"
                y="45"
                textAnchor="middle"
                className="tabular-num fill-ink text-[15px] font-bold"
              >
                {summary.intensityScore}%
              </text>
            </svg>
            <div className="min-w-0">
              <div className="tabular-num text-[18px] font-bold leading-tight text-ink">
                {formatDuration(summary.dailyAverageMinutes, lang)}
                <span className="text-[12px] font-normal text-ink-muted">
                  {" "}
                  / {tr(lang, "день", "day")}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-ink-muted">
                {intensityHint(summary.intensity, lang)}
              </p>
            </div>
          </div>
        </InteractiveCard>

        {/* Card 2: Weekly Total */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="blue"
          aria-labelledby="kpi-weekly-total"
          className="flex flex-col justify-between gap-2.5 h-full"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <BarChart3 className="size-3.5 text-accent" aria-hidden="true" />
              <span id="kpi-weekly-total">{tr(lang, "Суммарно за неделю", "Weekly total")}</span>
            </span>
            <Chip neutral className="!px-2 !py-0.5 !text-[11px]">
              {tr(lang, "7 дней", "7 days")}
            </Chip>
          </div>
          <div className="tabular-num text-[26px] font-bold leading-tight tracking-tight text-ink">
            {formatDuration(summary.weeklyTotalMinutes, lang)}
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-1 rounded-full bg-inset px-2 py-0.5 tabular-num">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: "var(--kind-lecture-line)" }}
                aria-hidden="true"
              />
              {tr(lang, "Пары", "Classes")}: {formatDuration(summary.classMinutes, lang)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-inset px-2 py-0.5 tabular-num">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: "var(--kind-online-line)" }}
                aria-hidden="true"
              />
              {tr(lang, "Задачи", "Tasks")}: {formatDuration(summary.weeklyTaskMinutes, lang)}
            </span>
            {summary.personalMinutes > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-inset px-2 py-0.5 tabular-num">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: "var(--kind-personal-line)" }}
                  aria-hidden="true"
                />
                {tr(lang, "Личное", "Personal")}: {formatDuration(summary.personalMinutes, lang)}
              </span>
            )}
          </div>
        </InteractiveCard>

        {/* Card 3: Task Completion */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="emerald"
          aria-labelledby="kpi-task-progress"
          className="flex flex-col justify-between gap-2.5 h-full"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <CheckCircle2 className="size-3.5 text-[var(--tint-emerald-ink)]" aria-hidden="true" />
              <span id="kpi-task-progress">{tr(lang, "Прогресс задач", "Task progress")}</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 60 60"
              className="size-14 shrink-0"
              role="img"
              aria-label={tr(
                lang,
                `Выполнено ${summary.completionPct}% задач`,
                `${summary.completionPct}% of tasks completed`,
              )}
            >
              <circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke="var(--surface-selected)"
                strokeWidth="6"
              />
              <motion.circle
                cx="30"
                cy="30"
                r={ringRadius}
                fill="none"
                stroke="var(--kind-seminar-line)"
                strokeWidth="6"
                strokeLinecap="round"
                transform="rotate(-90 30 30)"
                strokeDasharray={`${ringCircumference} ${ringCircumference}`}
                initial={reducedMotion ? false : { strokeDashoffset: ringCircumference }}
                animate={{ strokeDashoffset: ringCircumference - ringFill }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
              <text
                x="30"
                y="34"
                textAnchor="middle"
                className="tabular-num fill-ink text-[12px] font-bold"
              >
                {summary.completionPct}%
              </text>
            </svg>
            <div className="min-w-0">
              <div className="tabular-num text-[17px] font-bold text-ink">
                {tr(
                  lang,
                  `Выполнено ${summary.completedTasks} из ${summary.totalTasks}`,
                  `Completed ${summary.completedTasks} of ${summary.totalTasks}`,
                )}
              </div>
              <p className="mt-0.5 text-[12px] text-ink-muted tabular-num">
                {tr(
                  lang,
                  `Осталось: ${formatDuration(summary.taskPendingMinutes, lang)}`,
                  `Remaining: ${formatDuration(summary.taskPendingMinutes, lang)}`,
                )}
              </p>
            </div>
          </div>
        </InteractiveCard>

        {/* Card 4: Peak Day */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="amber"
          aria-labelledby="kpi-peak-day"
          className="flex flex-col justify-between gap-2.5 h-full"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <Flame className="size-3.5 text-[var(--tint-amber-ink)]" aria-hidden="true" />
              <span id="kpi-peak-day">{tr(lang, "Пиковый день", "Peak day")}</span>
            </span>
            {summary.peakDay && (
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${intensityBadgeClass(
                  summary.peakDay.intensity,
                )}`}
              >
                {intensityLabel(summary.peakDay.intensity, lang)}
              </span>
            )}
          </div>
          {summary.peakDay ? (
            <>
              <div className="tabular-num text-[24px] font-bold leading-tight text-ink">
                {formatDuration(summary.peakDay.totalMin, lang)}
              </div>
              <p className="text-[12px] text-ink-secondary tabular-num">
                {capitalize(
                  formatDay(summary.peakDay.day, lang, { weekday: "long" }),
                )}
                , {dateShort(summary.peakDay.day, lang)} ·{" "}
                {tr(
                  lang,
                  `пар: ${summary.peakDay.classesCount}, задач: ${summary.peakDay.tasksCount}`,
                  `classes: ${summary.peakDay.classesCount}, tasks: ${summary.peakDay.tasksCount}`,
                )}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-ink-muted">
              {tr(lang, "На этой неделе пока нет запланированной нагрузки.", "No workload scheduled this week yet.")}
            </p>
          )}
        </InteractiveCard>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left: Weekly Load Chart (Stacked Bar / Daily Trend) */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="blue"
          aria-labelledby="workload-weekly-chart-heading"
          className="xl:col-span-7 flex flex-col gap-4 h-full min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <TrendingUp className="size-[18px]" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="workload-weekly-chart-heading"
                  className="text-[18px] font-bold tracking-tight text-ink"
                >
                  {tr(lang, "Недельная нагрузка", "Weekly workload")}
                </h2>
                <p className="text-[12px] text-ink-muted">
                  {tr(
                    lang,
                    "Нажмите на день для детальной разбивки по видам занятий",
                    "Select a day to inspect the breakdown by activity type",
                  )}
                </p>
              </div>
            </div>

            <SegmentedControl<ChartMode>
              compact
              layoutId="workload-chart-mode"
              ariaLabel={tr(lang, "Тип графика нагрузки", "Workload chart type")}
              value={chartMode}
              onChange={setChartMode}
              options={[
                { value: "stacked", label: tr(lang, "По типам", "By type") },
                { value: "trend", label: tr(lang, "Кривая ритма", "Daily trend") },
              ]}
            />
          </div>

          {chartMode === "stacked" ? (
            <div className="flex-1 flex flex-col gap-3 min-h-[220px]">
              <div className="relative flex-1 flex flex-col rounded-2xl bg-inset/75 border border-hairline p-2 sm:p-4">
                <div className="grid flex-1 grid-cols-7 gap-1 sm:gap-3 items-end min-h-[190px] pt-5">
                  {summary.dailySeries.map((d) => {
                    const isActive = activeDayPoint?.day === d.day;
                    const segments = [
                      { key: "lecture", val: d.lectureMin, color: ACTIVITY_COLOR.lecture },
                      { key: "seminar", val: d.seminarMin, color: ACTIVITY_COLOR.seminar },
                      { key: "practice", val: d.practiceMin, color: ACTIVITY_COLOR.practice },
                      { key: "online", val: d.onlineMin, color: ACTIVITY_COLOR.online },
                      { key: "unknown", val: d.unknownMin ?? 0, color: ACTIVITY_COLOR.unknown },
                      { key: "task", val: d.scheduledTaskMinutes ?? d.taskMin, color: "var(--kind-planned-line)" },
                      { key: "forecast", val: d.forecastTaskMinutes ?? 0, color: "var(--kind-retake-line)" },
                      { key: "personal", val: d.personalMin, color: ACTIVITY_COLOR.personal },
                    ].filter((s) => s.val > 0);
                    const totalPct = Math.max(
                      d.totalMin > 0 ? 6 : 0,
                      Math.round((d.totalMin / maxDayMinutes) * 100),
                    );
                    const shortWeekday = capitalize(
                      formatDay(d.day, lang, { weekday: "short" }).replace(/\.$/, ""),
                    );
                    const hoursLabel =
                      d.totalMin > 0
                        ? `${(d.totalMin / 60).toFixed(d.totalMin % 60 === 0 ? 0 : 1)}${tr(lang, "ч", "h")}`
                        : "0";

                    return (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => setSelectedDay(d.day)}
                        aria-pressed={isActive}
                        aria-label={`${shortWeekday} ${dateShort(d.day, lang)}: ${formatDuration(
                          d.totalMin,
                          lang,
                        )}`}
                        className={`group flex h-full flex-col items-center justify-end gap-1.5 rounded-xl px-0.5 sm:px-1 py-1 transition-colors cursor-pointer ${
                          isActive ? "bg-selected/80 ring-1 ring-accent/40" : "hover:bg-hover"
                        }`}
                      >
                        <span className="tabular-num text-[10px] sm:text-[10.5px] font-semibold text-ink-muted">
                          {hoursLabel}
                        </span>
                        <div className="flex w-full max-w-[34px] flex-1 items-end">
                          <motion.div
                            initial={reducedMotion ? false : { height: 0 }}
                            animate={{ height: `${totalPct}%` }}
                            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                            className="flex w-full flex-col-reverse overflow-hidden rounded-lg bg-selected/40"
                          >
                            {segments.map((seg) => (
                              <span
                                key={seg.key}
                                style={{
                                  height: `${(seg.val / d.totalMin) * 100}%`,
                                  backgroundColor: seg.color,
                                }}
                                className="block w-full border-t border-canvas/40 first:border-t-0"
                              />
                            ))}
                          </motion.div>
                        </div>
                        <span
                          className={`text-[10.5px] sm:text-[11.5px] font-semibold ${
                            isActive ? "text-accent-text" : "text-ink-secondary"
                          }`}
                        >
                          {shortWeekday}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 grid place-items-center rounded-2xl bg-inset/75 border border-hairline p-3 sm:p-4 min-h-[220px]">
              <svg
                viewBox={`0 0 ${trendW} ${trendH}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label={tr(
                  lang,
                  "Кривая ежедневной нагрузки за неделю",
                  "Daily workload trend curve for the week",
                )}
              >
                <defs>
                  <linearGradient id="workload-trend-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Comfort limit dashed line */}
                <line
                  x1={trendPadX}
                  x2={trendW - trendPadX}
                  y1={comfortLineY}
                  y2={comfortLineY}
                  stroke="var(--status-warning)"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                />
                <text
                  x={trendW - trendPadX}
                  y={Math.max(12, comfortLineY - 5)}
                  textAnchor="end"
                  className="tabular-num fill-[var(--status-warning)] text-[9.5px] font-semibold"
                >
                  {tr(lang, "Лимит", "Target")}: {formatDuration(comfortLimitMin, lang)}
                </text>

                {trendAreaPath && <path d={trendAreaPath} fill="url(#workload-trend-fill)" />}
                {trendLinePath && (
                  <motion.path
                    d={trendLinePath}
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    initial={reducedMotion ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}

                {trendPoints.map(({ x, y, point }, idx) => {
                  const isActive = activeDayPoint?.day === point.day;
                  const shortWeekday = capitalize(
                    formatDay(point.day, lang, { weekday: "short" }).replace(/\.$/, ""),
                  );
                  const colStep =
                    trendPoints.length > 1 ? trendPlotW / (trendPoints.length - 1) : trendPlotW;
                  const hitX = idx === 0 ? 0 : x - colStep / 2;
                  const hitW =
                    idx === 0 || idx === trendPoints.length - 1 ? colStep / 2 + trendPadX : colStep;
                  return (
                    <g
                      key={point.day}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isActive}
                      aria-label={`${shortWeekday} ${dateShort(point.day, lang)}: ${formatDuration(
                        point.totalMin,
                        lang,
                      )}`}
                      className="cursor-pointer focus:outline-none"
                      onClick={() => setSelectedDay(point.day)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedDay(point.day);
                        }
                      }}
                    >
                      <rect
                        x={hitX}
                        y={0}
                        width={hitW}
                        height={trendH}
                        fill="transparent"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={isActive ? 6.5 : 4.5}
                        fill={isActive ? "var(--accent-cta)" : "var(--bg-canvas)"}
                        stroke={intensityColor(point.intensity)}
                        strokeWidth="2.5"
                      />
                      <text
                        x={x}
                        y={trendH - 6}
                        textAnchor="middle"
                        className={`text-[10.5px] font-semibold ${
                          isActive ? "fill-[var(--accent-primary-text)]" : "fill-[var(--text-muted)]"
                        }`}
                      >
                        {shortWeekday}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* Selected Day Detail Bar */}
          {activeDayPoint && (
            <div className="glass-subpanel flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-[12px]">
              <div className="flex items-center gap-2">
                <strong className="text-ink">
                  {capitalize(formatDay(activeDayPoint.day, lang, { weekday: "long" }))},{" "}
                  {dateShort(activeDayPoint.day, lang)}
                </strong>
                <span className="tabular-num font-bold text-accent-text">
                  {formatDuration(activeDayPoint.totalMin, lang)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-ink-secondary tabular-num">
                {activeDayPoint.lectureMin > 0 && (
                  <span>
                    {tr(lang, "Лекции", "Lectures")}: {formatDuration(activeDayPoint.lectureMin, lang)}
                  </span>
                )}
                {activeDayPoint.seminarMin > 0 && (
                  <span>
                    {tr(lang, "Семинары", "Seminars")}: {formatDuration(activeDayPoint.seminarMin, lang)}
                  </span>
                )}
                {activeDayPoint.practiceMin > 0 && (
                  <span>
                    {tr(lang, "Практика", "Practice")}: {formatDuration(activeDayPoint.practiceMin, lang)}
                  </span>
                )}
                {activeDayPoint.onlineMin > 0 && (
                  <span>
                    {tr(lang, "Онлайн", "Online")}: {formatDuration(activeDayPoint.onlineMin, lang)}
                  </span>
                )}
                {(activeDayPoint.unknownMin ?? 0) > 0 && (
                  <span>{activityLabel("unknown", lang)} · {formatDuration(activeDayPoint.unknownMin ?? 0, lang)}</span>
                )}
                {(activeDayPoint.forecastTaskMinutes ?? 0) > 0 && (
                  <span>{tr(lang, "Прогноз", "Forecast")} · {formatDuration(activeDayPoint.forecastTaskMinutes ?? 0, lang)}</span>
                )}
                {(activeDayPoint.scheduledTaskMinutes ?? activeDayPoint.taskMin) > 0 && (
                  <span>
                    {activeDayPoint.scheduledTaskMinutes === undefined
                      ? tr(lang, "Задачи", "Tasks")
                      : tr(lang, "Подтверждённые блоки", "Confirmed blocks")} · {formatDuration(activeDayPoint.scheduledTaskMinutes ?? activeDayPoint.taskMin, lang)}
                  </span>
                )}
                {activeDayPoint.personalMin > 0 && (
                  <span>
                    {tr(lang, "Личное", "Personal")}: {formatDuration(activeDayPoint.personalMin, lang)}
                  </span>
                )}
                {activeDayPoint.totalMin === 0 && (
                  <span className="text-ink-muted">
                    {tr(lang, "Свободный день", "Free day")}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Color Legend */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11.5px] text-ink-muted">
            {(
              [
                ["var(--kind-lecture-line)", tr(lang, "Лекции", "Lectures")],
                ["var(--kind-seminar-line)", tr(lang, "Семинары", "Seminars")],
                ["var(--kind-practice-line)", tr(lang, "Практика", "Practice")],
                ["var(--kind-online-line)", tr(lang, "Онлайн", "Online")],
                ["var(--kind-planned-line)", tr(lang, "Задачи", "Tasks")],
                ["var(--kind-personal-line)", tr(lang, "Личное", "Personal")],
              ] as const
            ).map(([color, label]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                {label}
              </span>
            ))}
          </div>
        </InteractiveCard>

        {/* Right: Task Distribution by Type (Donut Chart + Filter + Task List) */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="teal"
          aria-labelledby="workload-task-types-heading"
          className="xl:col-span-5 flex flex-col gap-4 h-full min-w-0"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <PieChart className="size-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="workload-task-types-heading"
                className="text-[18px] font-bold tracking-tight text-ink"
              >
                {tr(lang, "Распределение задач по типам", "Task distribution by type")}
              </h2>
              <p className="text-[12px] text-ink-muted">
                {tr(
                  lang,
                  "Доля времени и список задач по категориям",
                  "Time share and task list by category",
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            {/* SVG Donut Chart */}
            <div className="relative grid size-[132px] shrink-0 place-items-center">
              <svg
                viewBox="0 0 120 120"
                className="size-full -rotate-90"
                role="img"
                aria-label={tr(
                  lang,
                  "Диаграмма распределения задач по типам",
                  "Task type distribution donut chart",
                )}
              >
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="var(--surface-selected)"
                  strokeWidth="14"
                />
                {donutSegments.map((seg) => {
                  const dimmed =
                    categoryFilter !== "all" && categoryFilter !== seg.category;
                  return (
                    <motion.circle
                      key={seg.category}
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      fill="none"
                      stroke={CATEGORY_COLOR[seg.category]}
                      strokeWidth={categoryFilter === seg.category ? "16" : "14"}
                      strokeDasharray={`${seg.dashLength} ${donutCircumference}`}
                      strokeDashoffset={seg.offset}
                      opacity={dimmed ? 0.3 : 1}
                      className="cursor-pointer transition-opacity duration-200"
                      onClick={() =>
                        setCategoryFilter((prev) =>
                          prev === seg.category ? "all" : seg.category,
                        )
                      }
                      initial={reducedMotion ? false : { opacity: 0 }}
                      animate={{ opacity: dimmed ? 0.3 : 1 }}
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 grid place-content-center text-center px-3">
                <strong className="tabular-num text-[14px] font-bold leading-tight text-ink">
                  {formatDuration(
                    activeCategoryStats
                      ? activeCategoryStats.pendingMinutes
                      : summary.taskPendingMinutes,
                    lang,
                  )}
                </strong>
                <span className="text-[10.5px] text-ink-muted tabular-num">
                  {activeCategoryStats
                    ? `${activeCategoryStats.sharePct}%`
                    : tr(lang, "все типы", "all types")}
                </span>
              </div>
            </div>

            {/* Category Selector List */}
            <div className="grid w-full min-w-0 gap-1.5">
              <button
                type="button"
                aria-pressed={categoryFilter === "all"}
                onClick={() => setCategoryFilter("all")}
                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                  categoryFilter === "all"
                    ? "bg-selected text-accent-text font-semibold"
                    : "bg-inset/70 text-ink-secondary hover:bg-hover"
                }`}
              >
                <span>{tr(lang, "Все типы", "All types")}</span>
                <span className="tabular-num text-[12px]">
                  {summary.totalTasks} · {formatDuration(summary.taskPendingMinutes, lang)}
                </span>
              </button>

              {summary.taskCategories.map((cat) => {
                const active = categoryFilter === cat.category;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setCategoryFilter((prev) =>
                        prev === cat.category ? "all" : cat.category,
                      )
                    }
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                      active
                        ? "bg-selected text-accent-text font-semibold"
                        : "bg-inset/70 text-ink-secondary hover:bg-hover"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLOR[cat.category] }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{categoryLabel(cat.category, lang)}</span>
                    </span>
                    <span className="tabular-num shrink-0 text-[12px]">
                      {cat.pendingCount}/{cat.count} · {cat.sharePct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filtered Tasks List */}
          <div className="flex-1 flex flex-col gap-1.5 border-t border-hairline pt-3">
            {filteredTasks.length > 0 ? (
              <ul role="list" className="grid max-h-[210px] gap-1.5 overflow-y-auto pr-0.5">
                {filteredTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center gap-2 rounded-xl bg-inset/70 px-2.5 py-2 text-[12.5px]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTask(task.id, !task.done)}
                      disabled={pending}
                      aria-label={task.title}
                      aria-pressed={task.done}
                      className={`grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors cursor-pointer ${
                        task.done
                          ? "border-accent-cta bg-accent-cta text-accent-cta-ink"
                          : "border-placeholder bg-transparent"
                      }`}
                    >
                      {task.done && <Check className="size-3 stroke-[2.6]" aria-hidden="true" />}
                    </button>
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: CATEGORY_COLOR[task.group] }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate font-medium ${
                          task.done ? "line-through text-ink-muted" : "text-ink"
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="tabular-num block text-[11px] text-ink-muted">
                        {categoryLabel(task.group, lang)} · {task.date ? dateShort(task.date, lang) : tr(lang, "Без срока", "No deadline")} ·{" "}
                        {task.minutes === null ? tr(lang, "Без оценки", "No estimate") : formatDuration(task.minutes, lang)}
                        {task.subject && <> · {task.subject}</>}
                      </span>
                    </span>
                    {task.canEdit !== false && <button
                      type="button"
                      onClick={() => editTask(task.id)}
                      disabled={pending}
                      aria-label={tr(
                        lang,
                        `Редактировать задачу «${task.title}»`,
                        `Edit task “${task.title}”`,
                      )}
                      className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>}
                  </li>
                ))}
              </ul>
            ) : (
              <StateBlock
                variant="empty"
                message={tr(
                  lang,
                  "В выбранной категории пока нет задач",
                  "No tasks in this category yet",
                )}
              />
            )}
          </div>
        </InteractiveCard>
      </div>

      {/* Secondary Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Left: Activity Composition & Priorities */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="violet"
          aria-labelledby="workload-composition-heading"
          className="flex flex-col gap-4 h-full min-w-0"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
              <Layers className="size-[18px]" aria-hidden="true" />
            </span>
            <h2
              id="workload-composition-heading"
              className="text-[18px] font-bold tracking-tight text-ink"
            >
              {tr(lang, "Структура нагрузки и приоритеты", "Load composition & priorities")}
            </h2>
          </div>

          {summary.activityMix.length > 0 ? (
            <>
              <div
                className="flex h-3.5 w-full overflow-hidden rounded-full bg-inset"
                aria-hidden="true"
              >
                {summary.activityMix.map((slice) => (
                  <span
                    key={slice.id}
                    style={{
                      width: `${Math.max(3, slice.sharePct)}%`,
                      backgroundColor: ACTIVITY_COLOR[slice.id],
                    }}
                    className="block h-full border-r border-canvas/50 last:border-r-0"
                  />
                ))}
              </div>
              <ul role="list" className="grid sm:grid-cols-2 gap-2">
                {summary.activityMix.map((slice) => (
                  <li
                    key={slice.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-inset/70 px-2.5 py-2 text-[12px]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ACTIVITY_COLOR[slice.id] }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-ink">
                        {activityLabel(slice.id, lang)}
                      </span>
                    </span>
                    <span className="tabular-num shrink-0 text-ink-secondary">
                      {formatDuration(slice.minutes, lang)} · {slice.sharePct}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <StateBlock
              variant="empty"
              message={tr(lang, "Пока нет данных для структуры нагрузки", "No workload data yet")}
            />
          )}

          {/* Priorities Breakdown */}
          <div className="mt-auto grid gap-2.5 border-t border-hairline pt-3">
            <h3 className="text-[13px] font-semibold text-ink-secondary">
              {tr(lang, "Задачи по приоритету", "Tasks by priority")}
            </h3>
            <div className="grid gap-2">
              {summary.priorities.map((pr) => (
                <div
                  key={pr.priority}
                  className="tabular-num grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-2.5 text-[12px]"
                >
                  <span className="font-medium text-ink-secondary">
                    {priorityLabel(pr.priority, lang)}
                  </span>
                  <div className="h-2 overflow-hidden rounded-full bg-inset" aria-hidden="true">
                    <motion.span
                      initial={reducedMotion ? false : { width: 0 }}
                      animate={{ width: `${pr.sharePct}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{ backgroundColor: PRIORITY_COLOR[pr.priority] }}
                      className="block h-full rounded-full"
                    />
                  </div>
                  <span className="text-right text-ink">
                    {pr.count} · {formatDuration(pr.pendingMinutes, lang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </InteractiveCard>

        {/* Right: Subject & Deadline Breakdown */}
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="rose"
          aria-labelledby="workload-subjects-heading"
          className="flex flex-col gap-4 h-full min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-rose)] text-[var(--tint-rose-ink)]">
                {breakdownMode === "subjects" ? (
                  <BookOpen className="size-[18px]" aria-hidden="true" />
                ) : (
                  <CalendarClock className="size-[18px]" aria-hidden="true" />
                )}
              </span>
              <h2
                id="workload-subjects-heading"
                className="text-[18px] font-bold tracking-tight text-ink"
              >
                {tr(lang, "По дисциплинам и срокам", "By subject & deadlines")}
              </h2>
            </div>

            <SegmentedControl<BreakdownMode>
              compact
              layoutId="workload-breakdown-mode"
              ariaLabel={tr(lang, "Разбивка по предметам или дедлайнам", "Subject or deadline breakdown")}
              value={breakdownMode}
              onChange={setBreakdownMode}
              options={[
                { value: "subjects", label: tr(lang, "Дисциплины", "Subjects") },
                { value: "deadlines", label: tr(lang, "Дедлайны", "Deadlines") },
              ]}
            />
          </div>

          {breakdownMode === "subjects" ? (
            summary.subjectLoads.length > 0 ? (
              <ul role="list" className="grid gap-2.5">
                {summary.subjectLoads.slice(0, 7).map((item) => {
                  const title =
                    item.subject || tr(lang, "Без дисциплины", "No subject");
                  const barPct = Math.round((item.totalMinutes / maxSubjectMinutes) * 100);
                  const classPartPct =
                    item.totalMinutes > 0
                      ? Math.round((item.classMinutes / item.totalMinutes) * 100)
                      : 0;
                  const taskPartPct = 100 - classPartPct;
                  return (
                    <li key={item.offeringId ?? title} className="grid gap-1">
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="truncate font-medium text-ink">{title}</span>
                        <span className="tabular-num shrink-0 text-ink-secondary">
                          {formatDuration(item.totalMinutes, lang)} · {item.sharePct}%
                        </span>
                      </div>
                      <div
                        className="flex h-2 w-full overflow-hidden rounded-full bg-inset"
                        aria-hidden="true"
                      >
                        <div style={{ width: `${barPct}%` }} className="flex h-full">
                          {item.classMinutes > 0 && (
                            <span
                              style={{
                                width: `${classPartPct}%`,
                                backgroundColor: "var(--kind-lecture-line)",
                              }}
                              className="block h-full"
                            />
                          )}
                          {item.taskMinutes > 0 && (
                            <span
                              style={{
                                width: `${taskPartPct}%`,
                                backgroundColor: "var(--kind-online-line)",
                              }}
                              className="block h-full"
                            />
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <StateBlock
                variant="empty"
                message={tr(
                  lang,
                  "Нет дисциплин и задач за текущую неделю",
                  "No subjects or tasks for this week",
                )}
              />
            )
          ) : summary.deadlineLoads.length > 0 ? (
            <ul role="list" className="grid gap-2.5">
              {summary.deadlineLoads.map((dl) => (
                <li key={dl.day} className="grid gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                      <time dateTime={dl.day}>{dateShort(dl.day, lang)}</time>
                      <span className="text-[11.5px] text-ink-muted tabular-num">
                        {tr(lang, `задач: ${dl.count}`, `tasks: ${dl.count}`)}
                      </span>
                      {dl.highPriorityCount > 0 && (
                        <span className="rounded-full bg-danger-bg px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                          {tr(lang, "срочно", "urgent")}
                        </span>
                      )}
                    </span>
                    <span
                      className={`tabular-num shrink-0 font-semibold ${deadlineTextClass(dl.urgency)}`}
                    >
                      {formatRemainingTime(dl.remainingMinutes, lang)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-inset" aria-hidden="true">
                    <motion.span
                      initial={reducedMotion ? false : { width: 0 }}
                      animate={{ width: `${dl.urgencyPct}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        backgroundColor: deadlineBarColor(dl.urgency, dl.highPriorityCount),
                      }}
                      className="block h-full rounded-full"
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <StateBlock
              variant="empty"
              message={tr(lang, "Открытых дедлайнов нет", "No open deadlines")}
            />
          )}
        </InteractiveCard>
      </div>
    </div>
  );
}
