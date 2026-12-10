"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Layers,
  RotateCcw,
  Search,
  TrendingUp,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { fetchStudentGrades } from "@/lib/api/portal";
import {
  computeGradesSummary,
  controlTypeLabel,
  DEMO_SUBJECT_GRADES,
  gradeBadgeInfo,
  mergeLiveGrades,
  subjectTeacher,
  subjectTitle,
  type AssessmentStatus,
  type SemesterId,
  type SubjectGrade,
} from "@/lib/domain/grades-data";
import { tr } from "@/lib/i18n/dictionaries";
import { dateLabel } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

type SemesterFilter = SemesterId | "all";
type TypeFilter = "all" | "exam" | "credit" | "attention";

function toneChipClass(tone: "success" | "accent" | "warning" | "danger"): string {
  switch (tone) {
    case "success":
      return "border border-success-border bg-success-bg text-success";
    case "warning":
      return "border border-warning-border bg-warning-bg text-warning";
    case "danger":
      return "border border-danger-border bg-danger-bg text-danger";
    default:
      return "bg-selected text-accent-text";
  }
}

function assessmentStatusInfo(
  status: AssessmentStatus,
  lang: Language,
): { label: string; tone: "success" | "accent" | "warning" | "danger" } {
  switch (status) {
    case "graded":
      return { label: tr(lang, "Сдано", "Graded"), tone: "success" };
    case "in_progress":
      return { label: tr(lang, "В процессе", "In progress"), tone: "accent" };
    case "upcoming":
      return { label: tr(lang, "Ожидается", "Upcoming"), tone: "warning" };
    case "attention":
      return { label: tr(lang, "Нужно добрать", "Needs work"), tone: "danger" };
  }
}

export function GradesView() {
  const params = useSearchParams();
  const focusSubject = params.get("subject");
  const { lang, authMode, ssoUser, selectedGroupName, openDialog } = usePortal();

  const [liveGrades, setLiveGrades] = useState<SubjectGrade[] | null>(null);
  const [semester, setSemester] = useState<SemesterFilter>("fall-2026");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (authMode !== "live" || !ssoUser) return;
    let active = true;
    void fetchStudentGrades(lang)
      .then((res) => {
        if (active && res.items.length > 0) {
          setLiveGrades(mergeLiveGrades(res.items));
        }
      })
      .catch(() => {
        // Keep demo fallback when academic grades endpoint has no records or is unavailable
      });
    return () => {
      active = false;
    };
  }, [authMode, ssoUser, lang]);

  const isLiveData = authMode === "live" && liveGrades !== null;
  const sourceSubjects = useMemo(
    () => (isLiveData ? liveGrades : DEMO_SUBJECT_GRADES),
    [isLiveData, liveGrades],
  );

  const semesterSubjects = useMemo(
    () =>
      semester === "all"
        ? sourceSubjects
        : sourceSubjects.filter((s) => s.semester === semester),
    [sourceSubjects, semester],
  );

  const summary = useMemo(() => computeGradesSummary(semesterSubjects), [semesterSubjects]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return semesterSubjects.filter((subject) => {
      if (typeFilter === "exam" && subject.controlType !== "exam") return false;
      if (typeFilter === "credit" && subject.controlType === "exam") return false;
      if (
        typeFilter === "attention" &&
        subject.score >= 60 &&
        subject.grade5 !== "pending" &&
        !subject.assessments.some((a) => a.status === "attention")
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        subject.subjectRu.toLowerCase().includes(needle) ||
        subject.subjectEn.toLowerCase().includes(needle) ||
        subject.teacherRu.toLowerCase().includes(needle) ||
        subject.teacherEn.toLowerCase().includes(needle)
      );
    });
  }, [semesterSubjects, typeFilter, needle]);

  const toggleExpanded = (id: string, idx: number) => {
    setCollapsed((prev) => {
      const current =
        prev[id] !== undefined ? !prev[id] : focusSubject ? focusSubject === id : idx < 2;
      return { ...prev, [id]: current };
    });
  };

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Успеваемость", "Academic progress")}
        subtitle={
          selectedGroupName
            ? tr(
                lang,
                `Группа ${selectedGroupName} · балльно-рейтинговая система (100 баллов)`,
                `Group ${selectedGroupName} · 100-point academic rating`,
              )
            : tr(
                lang,
                "Балльно-рейтинговая система, модули и контрольные точки",
                "100-point rating, course modules and checkpoints",
              )
        }
        eyebrow={
          <Chip neutral>
            {isLiveData ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
          </Chip>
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
            <span className="text-[12px] font-medium text-ink-muted">
              {tr(lang, "Средний балл (GPA)", "Grade point average")}
            </span>
            <span className="grid size-8 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <strong className="tabular-num text-[26px] font-bold tracking-tight text-ink">
              {summary.gpa > 0 ? summary.gpa.toFixed(2) : "—"}
            </strong>
            <span className="text-[12px] text-ink-muted tabular-num">/ 5.0</span>
          </div>
        </InteractiveCard>

        <InteractiveCard accent="emerald" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-ink-muted">
              {tr(lang, "Средний рейтинг БРС", "Average BRS score")}
            </span>
            <span className="grid size-8 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)]">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-baseline gap-1.5">
              <strong className="tabular-num text-[26px] font-bold tracking-tight text-ink">
                {summary.avgScore}
              </strong>
              <span className="text-[12px] text-ink-muted tabular-num">/ 100</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-selected" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${summary.avgScore}%` }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="block h-full rounded-full bg-accent"
              />
            </div>
          </div>
        </InteractiveCard>

        <InteractiveCard accent="teal" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-ink-muted">
              {tr(lang, "Аттестовано предметов", "Cleared courses")}
            </span>
            <span className="grid size-8 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[26px] font-bold tracking-tight text-ink">
            {summary.passedCount} / {summary.totalCount}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="violet" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-ink-muted">
              {tr(lang, "Зачётные единицы", "Academic credits")}
            </span>
            <span className="grid size-8 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <strong className="tabular-num text-[26px] font-bold tracking-tight text-ink">
              {summary.earnedCredits}
            </strong>
            <span className="text-[12px] text-ink-muted tabular-num">
              / {summary.totalCredits} {tr(lang, "з.е.", "cr")}
            </span>
          </div>
        </InteractiveCard>
      </div>

      <InteractiveCard
        rim
        tilt={false}
        accent="blue"
        className="overview-reveal grid gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl<SemesterFilter>
            layoutId="grades-semester-filter"
            ariaLabel={tr(lang, "Выбор семестра", "Semester selector")}
            value={semester}
            onChange={setSemester}
            options={[
              { value: "fall-2026", label: tr(lang, "Осень 2026", "Fall 2026") },
              { value: "spring-2026", label: tr(lang, "Весна 2026", "Spring 2026") },
              { value: "all", label: tr(lang, "Все семестры", "All terms") },
            ]}
          />

          <label className="glass-inset flex min-w-[220px] flex-1 sm:flex-initial sm:w-[280px] items-center gap-2 rounded-full px-3.5 py-2">
            <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(lang, "Предмет или преподаватель", "Subject or instructor")}
              aria-label={tr(lang, "Поиск по предметам", "Search subjects")}
              className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
          <SegmentedControl<TypeFilter>
            compact
            layoutId="grades-type-filter"
            ariaLabel={tr(lang, "Фильтр по виду контроля", "Filter by assessment type")}
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: "all", label: tr(lang, "Все", "All"), count: semesterSubjects.length },
              {
                value: "exam",
                label: tr(lang, "Экзамены", "Exams"),
                count: semesterSubjects.filter((s) => s.controlType === "exam").length,
              },
              {
                value: "credit",
                label: tr(lang, "Зачёты", "Credits"),
                count: semesterSubjects.filter((s) => s.controlType !== "exam").length,
              },
              {
                value: "attention",
                label: tr(lang, "Внимание", "Attention"),
                count: summary.attentionCount,
              },
            ]}
          />
          <span className="text-[12px] text-ink-muted tabular-num">
            {tr(lang, "Порог зачёта: 60 баллов", "Passing threshold: 60 pts")}
          </span>
        </div>
      </InteractiveCard>

      {filtered.length === 0 ? (
        <StateBlock
          variant="empty"
          icon={<GraduationCap className="h-4 w-4" aria-hidden="true" />}
          title={tr(lang, "Дисциплины не найдены", "No subjects found")}
          message={tr(
            lang,
            "Измените семестр, фильтр или поисковый запрос.",
            "Try changing the semester, filter or search query.",
          )}
        />
      ) : (
        <div className="overview-reveal overview-reveal-secondary grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {filtered.map((subject, idx) => {
            const isExpanded =
              collapsed[subject.id] !== undefined
                ? !collapsed[subject.id]
                : focusSubject
                  ? focusSubject === subject.id
                  : idx < 2;
            const badge = gradeBadgeInfo(subject, lang);
            const lowScore = subject.score < 60;

            return (
              <InteractiveCard
                key={subject.id}
                as="article"
                rim
                dotGrid
                tilt={false}
                accent={subject.accent}
                className="grid gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25">
                      {lowScore ? (
                        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <GraduationCap className="h-5 w-5" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 grid gap-0.5">
                      <h2 className="text-[17px] font-bold tracking-tight text-ink wrap-anywhere">
                        {subjectTitle(subject, lang)}
                      </h2>
                      <p className="text-[13px] text-ink-muted wrap-anywhere">
                        {subjectTeacher(subject, lang)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpanded(subject.id, idx)}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-inset text-ink-muted transition-colors hover:bg-selected hover:text-accent-text cursor-pointer"
                    aria-label={tr(
                      lang,
                      `${isExpanded ? "Свернуть" : "Развернуть"} ${subjectTitle(subject, lang)}`,
                      `${isExpanded ? "Collapse" : "Expand"} ${subjectTitle(subject, lang)}`,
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

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip neutral>{controlTypeLabel(subject.controlType, lang)}</Chip>
                    <Chip neutral className="tabular-num">
                      {subject.credits} {tr(lang, "з.е.", "cr")}
                    </Chip>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${toneChipClass(badge.tone)}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between text-[13px] tabular-num">
                    <span className="text-ink-muted">{tr(lang, "Текущий балл", "Current score")}</span>
                    <strong className="text-ink">
                      {subject.score} / {subject.maxScore}
                    </strong>
                  </div>
                  <div className="relative h-2 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                    <motion.span
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (100 * subject.score) / subject.maxScore)}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className={`block h-full rounded-full ${
                        lowScore ? "bg-warning" : "bg-accent"
                      }`}
                    />
                  </div>
                </div>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="grade-details"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="grid gap-3 border-t border-hairline pt-3">
                        <div className="grid gap-2">
                          {subject.assessments.map((item) => {
                            const statusInfo = assessmentStatusInfo(item.status, lang);
                            const pct = item.max ? Math.round((100 * item.earned) / item.max) : 0;
                            return (
                              <div
                                key={item.id}
                                className="glass-inset grid gap-1.5 rounded-[14px] px-3 py-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <strong className="block text-[13px] font-semibold text-ink wrap-anywhere">
                                      {lang === "en" ? item.titleEn : item.titleRu}
                                    </strong>
                                    <span className="tabular-num text-[11px] text-ink-muted">
                                      {dateLabel(item.date, lang)}
                                    </span>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${toneChipClass(statusInfo.tone)}`}
                                  >
                                    {statusInfo.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2.5">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-selected" aria-hidden="true">
                                    <span
                                      style={{ width: `${pct}%` }}
                                      className="block h-full rounded-full bg-accent"
                                    />
                                  </div>
                                  <span className="tabular-num text-[12px] font-semibold text-ink">
                                    {item.earned} / {item.max}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Link href="/curriculum" className="btn-glass-pill">
                            <BookOpen className="h-4 w-4" aria-hidden="true" />
                            <span>{tr(lang, "К учебному плану", "Open curriculum")}</span>
                          </Link>
                          {(subject.hasRetake || lowScore) && (
                            <GlassPill onClick={() => openDialog("retakes")}>
                              <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              <span>{tr(lang, "Пересдача / контроль", "Retakes")}</span>
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </GlassPill>
                          )}
                        </div>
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
