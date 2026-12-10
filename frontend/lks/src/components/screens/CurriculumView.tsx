"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  GraduationCap,
  RotateCcw,
  Search,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill } from "@/components/ui/Buttons";
import { InteractiveCard, type CardAccent } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { RETAKE_SLOTS } from "@/lib/domain/demo-data";
import { downloadBuiltinDocument } from "@/lib/domain/exchange";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { dateLabel, formatDuration, formatTimeRange, mins } from "@/lib/i18n/format";
import type { LessonKind } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

type CurriculumFilter = "all" | "practice" | "deadlines";

const CARD_ACCENTS: CardAccent[] = ["blue", "teal", "violet", "amber", "emerald"];

export function CurriculumView() {
  const {
    lang,
    group,
    selectedGroupName,
    lessons,
    visibleTasks,
    openDialog,
  } = usePortal();

  const [filter, setFilter] = useState<CurriculumFilter>("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const disciplines = useMemo(() => {
    const map = new Map<string, typeof lessons>();
    for (const lesson of lessons) {
      const list = map.get(lesson.title) ?? [];
      list.push(lesson);
      map.set(lesson.title, list);
    }

    return Array.from(map, ([subject, rawEntries], idx) => {
      const entries = [...rawEntries].sort(
        (a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start),
      );
      const teachers = Array.from(
        new Set(
          entries
            .map((e) => e.teacher)
            .filter((t): t is string => Boolean(t && !entries.some((e) => e.room === t))),
        ),
      );
      const kinds = Array.from(new Set(entries.map((e) => e.kind))) as LessonKind[];
      const weeklyMinutes = entries.reduce(
        (sum, e) => sum + Math.max(0, mins(e.end) - mins(e.start)),
        0,
      );
      const relevantTasks = visibleTasks.filter(
        (task) =>
          task.subject === subject ||
          (task.id === "program" && entries.some((e) => e.id === "programming")),
      );
      const doneCount = relevantTasks.filter((t) => t.done).length;
      const hasPractice = entries.some((e) => e.kind !== "lecture");
      const hasRetake = RETAKE_SLOTS.some((s) => s.title === subject);

      return {
        subject,
        accent: CARD_ACCENTS[idx % CARD_ACCENTS.length],
        entries,
        teachers,
        kinds,
        weeklyMinutes,
        relevantTasks,
        doneCount,
        hasPractice,
        hasRetake,
      };
    });
  }, [lessons, visibleTasks]);

  const totalWeeklyMinutes = disciplines.reduce((sum, d) => sum + d.weeklyMinutes, 0);
  const allLinkedTasks = disciplines.reduce((sum, d) => sum + d.relevantTasks.length, 0);
  const doneLinkedTasks = disciplines.reduce((sum, d) => sum + d.doneCount, 0);
  const completionPct = allLinkedTasks ? Math.round((100 * doneLinkedTasks) / allLinkedTasks) : 100;

  const needle = query.trim().toLowerCase();
  const filtered = disciplines.filter((d) => {
    if (filter === "practice" && !d.hasPractice) return false;
    if (filter === "deadlines" && d.relevantTasks.length === 0) return false;
    if (!needle) return true;
    return (
      d.subject.toLowerCase().includes(needle) ||
      d.teachers.some((t) => t.toLowerCase().includes(needle)) ||
      d.entries.some((e) => e.topic?.toLowerCase().includes(needle))
    );
  });

  const toggleExpanded = (subject: string, index: number) => {
    setCollapsed((prev) => {
      const currentExpanded = prev[subject] !== undefined ? !prev[subject] : index < 2;
      return { ...prev, [subject]: currentExpanded };
    });
  };

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Учебный план", "Curriculum")}
        subtitle={
          selectedGroupName
            ? tr(
                lang,
                `Группа ${selectedGroupName} · дисциплины, занятия и дедлайны`,
                `Group ${selectedGroupName} · courses, classes and deadlines`,
              )
            : tr(
                lang,
                "Дисциплины, занятия, материалы и дедлайны",
                "Courses, classes, materials and deadlines",
              )
        }
        backHref="/study"
        backLabel={tr(lang, "Учёба", "Study")}
        actions={
          <GlassPill onClick={() => openDialog("retakes")}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Пересдачи", "Retakes")}</span>
          </GlassPill>
        }
      />

      <div className="overview-reveal grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <InteractiveCard accent="blue" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Дисциплин", "Courses")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {disciplines.length}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="teal" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Занятий в плане", "Planned classes")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {lessons.length}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="emerald" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Прогресс задач", "Task progress")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="grid gap-1.5">
            <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
              {allLinkedTasks ? `${doneLinkedTasks}/${allLinkedTasks}` : "100%"}
            </strong>
            <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${completionPct}%` }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="block h-full rounded-full bg-accent"
              />
            </div>
          </div>
        </InteractiveCard>

        <InteractiveCard accent="violet" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Учебная нагрузка", "Study load")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {formatDuration(totalWeeklyMinutes, lang)}
          </strong>
        </InteractiveCard>
      </div>

      <InteractiveCard
        rim
        tilt={false}
        accent="blue"
        className="overview-reveal flex flex-wrap items-center justify-between gap-3"
      >
        <SegmentedControl<CurriculumFilter>
          layoutId="curriculum-filter"
          ariaLabel={tr(lang, "Фильтр дисциплин", "Course filter")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: tr(lang, "Все", "All"), count: disciplines.length },
            {
              value: "practice",
              label: tr(lang, "С практикой", "Practice"),
              count: disciplines.filter((d) => d.hasPractice).length,
            },
            {
              value: "deadlines",
              label: tr(lang, "С дедлайнами", "Deadlines"),
              count: disciplines.filter((d) => d.relevantTasks.length > 0).length,
            },
          ]}
        />

        <label className="glass-inset flex min-w-[220px] flex-1 sm:flex-initial sm:w-[280px] items-center gap-2 rounded-full px-3.5 py-2">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(lang, "Предмет или преподаватель", "Course or instructor")}
            aria-label={tr(lang, "Поиск по учебному плану", "Search curriculum")}
            className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none"
          />
        </label>
      </InteractiveCard>

      {filtered.length === 0 ? (
        <StateBlock
          variant="empty"
          icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
          title={tr(lang, "Дисциплины не найдены", "No courses found")}
          message={tr(
            lang,
            "Измените фильтр или поисковый запрос.",
            "Try changing the filter or search query.",
          )}
        />
      ) : (
        <div className="overview-reveal overview-reveal-secondary grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {filtered.map((course, idx) => {
            const isExpanded =
              collapsed[course.subject] !== undefined ? !collapsed[course.subject] : idx < 2;
            const taskPct = course.relevantTasks.length
              ? Math.round((100 * course.doneCount) / course.relevantTasks.length)
              : 0;

            return (
              <InteractiveCard
                key={course.subject}
                as="article"
                rim
                dotGrid
                tilt={false}
                accent={course.accent}
                className="grid gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25">
                      <GraduationCap className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 grid gap-0.5">
                      <h2 className="text-[17px] font-bold tracking-tight text-ink wrap-anywhere">
                        {course.subject}
                      </h2>
                      {course.teachers.length > 0 && (
                        <p className="text-[13px] text-ink-muted wrap-anywhere">
                          {course.teachers.join(", ")}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpanded(course.subject, idx)}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-inset text-ink-muted transition-colors hover:bg-selected hover:text-accent-text cursor-pointer"
                    aria-label={tr(
                      lang,
                      `${isExpanded ? "Свернуть" : "Развернуть"} ${course.subject}`,
                      `${isExpanded ? "Collapse" : "Expand"} ${course.subject}`,
                    )}
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {course.kinds.map((kind) => (
                    <span
                      key={kind}
                      className={`kind-${kind} glass-inset inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink-secondary`}
                    >
                      <span className="cal-swatch h-2 w-2 rounded-[3px]" aria-hidden="true" />
                      <span>{word(lang, KIND_LABELS[kind])}</span>
                    </span>
                  ))}
                  <Chip neutral className="tabular-num">
                    {formatDuration(course.weeklyMinutes, lang)}
                  </Chip>
                </div>

                {course.relevantTasks.length > 0 && (
                  <div className="grid gap-1.5">
                    <div className="flex items-center justify-between text-[12px] text-ink-muted tabular-num">
                      <span>{tr(lang, "Задачи по предмету", "Course tasks")}</span>
                      <span className="font-semibold text-ink">
                        {course.doneCount} / {course.relevantTasks.length}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                      <motion.span
                        initial={{ width: 0 }}
                        animate={{ width: `${taskPct}%` }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className="block h-full rounded-full bg-accent"
                      />
                    </div>
                  </div>
                )}

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="details"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="grid gap-3 border-t border-hairline pt-3">
                        <div className="grid divide-y divide-hairline">
                          {course.entries.map((item) => (
                            <Link
                              key={item.id}
                              href={`/lesson/${encodeURIComponent(item.id)}`}
                              className="group flex items-center justify-between gap-2 rounded-xl px-2 py-2 text-left transition-colors hover:bg-hover"
                            >
                              <span className="min-w-0 flex-1 wrap-anywhere">
                                <strong className="block text-[13px] font-semibold text-ink group-hover:text-accent-text transition-colors">
                                  {word(lang, KIND_LABELS[item.kind])}
                                  {item.topic ? ` · ${item.topic}` : ""}
                                </strong>
                                <small className="block text-[12px] text-ink-muted tabular-nums">
                                  {formatTimeRange(item, lang)}
                                  {item.room ? ` · ${item.room}` : ` · ${tr(lang, "Онлайн", "Online")}`}
                                </small>
                              </span>
                              <ChevronRight
                                className="h-4 w-4 text-ink-muted shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </Link>
                          ))}
                        </div>

                        {course.relevantTasks.length > 0 && (
                          <div className="grid gap-1.5 rounded-2xl bg-inset p-3">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                              {tr(lang, "Дедлайны", "Deadlines")}
                            </span>
                            {course.relevantTasks.map((t) => (
                              <div
                                key={t.id}
                                className="flex items-center justify-between gap-2 text-[12px]"
                              >
                                <span
                                  className={`truncate ${
                                    t.done ? "line-through text-ink-muted" : "text-ink font-medium"
                                  }`}
                                >
                                  {t.title}
                                </span>
                                <span className="shrink-0 text-ink-muted tabular-nums">
                                  {dateLabel(t.date, lang)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {(course.hasPractice || course.hasRetake) && (
                          <div className="flex flex-wrap gap-2">
                            {course.hasPractice && (
                              <GlassPill
                                onClick={() =>
                                  downloadBuiltinDocument({ id: "assignment", lessons, group })
                                }
                              >
                                <Download className="h-4 w-4" aria-hidden="true" />
                                <span>
                                  {tr(lang, "Материалы к практическим", "Practice materials")}
                                </span>
                              </GlassPill>
                            )}
                            {course.hasRetake && (
                              <GlassPill onClick={() => openDialog("retakes")}>
                                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                                <span>
                                  {tr(lang, "Контроль и пересдача", "Assessment & retake")}
                                </span>
                              </GlassPill>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </InteractiveCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
