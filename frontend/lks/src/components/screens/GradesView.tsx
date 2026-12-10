"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { ErrorBlock } from "@/components/admin/shared";
import { openAuth } from "@/lib/auth-navigation";
import type { PersonalGrade } from "@/lib/api/grades";
import { usePersonalGrades } from "@/lib/api/usePersonalGrades";
import { academicDate, assessmentLabel, gradeValueLabel } from "@/lib/domain/grades";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

function GradeList({ lang, items, selected }: { lang: Language; items: PersonalGrade[]; selected: string }) {
  const [subject, setSubject] = useState(selected);
  const [term, setTerm] = useState("");
  const terms = [...new Set(items.map(item => item.termId))].sort();
  const search = subject.trim().toLocaleLowerCase(lang);
  const courses = new Map<string, PersonalGrade[]>();
  for (const item of items) {
    if (term && item.termId !== term) continue;
    if (search && item.offeringId !== search && !item.subject.toLocaleLowerCase(lang).includes(search)) continue;
    const course = courses.get(item.offeringId);
    if (course) course.push(item);
    else courses.set(item.offeringId, [item]);
  }

  return <>
    <div className="glass-panel flex flex-wrap items-end gap-3 rounded-2xl p-4">
      <label className="glass-inset flex min-h-10 w-full sm:w-auto sm:flex-1 min-w-0 items-center gap-2 rounded-xl px-3">
        <Search className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
        <input type="search" value={subject} onChange={event => setSubject(event.target.value)}
          aria-label={tr(lang, "Поиск по предметам", "Search subjects")}
          placeholder={tr(lang, "Название предмета", "Subject name")}
          className="w-full min-w-0 bg-transparent py-2 text-sm text-ink" />
      </label>
      <label className="grid w-full sm:w-auto min-w-0 gap-1 text-sm">
        {tr(lang, "Учебный период", "Academic term")}
        <select value={term} onChange={event => setTerm(event.target.value)}
          className="glass-inset min-h-10 w-full min-w-0 rounded-xl px-3 text-ink">
          <option value="">{tr(lang, "Все периоды", "All terms")}</option>
          {terms.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
    </div>
    {courses.size === 0 && <StateBlock variant="empty" message={tr(lang, "Предметы не найдены.", "No subjects found.")} />}
    {[...courses].map(([id, entries]) => (
      <InteractiveCard key={id} tilt={false} rim accent="blue" className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{entries[0].subject}</h2>
        <ul className="divide-y divide-hairline">
          {entries.map(grade => <li key={grade.gradeId} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="break-words font-medium">{grade.assessmentKind ? assessmentLabel(lang, grade.assessmentKind) : grade.assessmentId}</p>
              <time className="text-sm text-ink-muted" dateTime={grade.assessedAt}>{academicDate(lang, grade.assessedAt)}</time>
            </div>
            <strong className="text-right tabular-nums">{gradeValueLabel(lang, grade)}</strong>
          </li>)}
        </ul>
      </InteractiveCard>
    ))}
  </>;
}

export function GradesView() {
  const { lang, ssoUser } = usePortal();
  const [attempt, setAttempt] = useState(0);
  const selected = useSearchParams().get("subject") ?? "";
  const result = usePersonalGrades(attempt);
  const initialSubject = result.state === "ready" ? result.items.find(item => item.offeringId === selected)?.subject ?? "" : "";

  return (
    <div className="grid gap-5">
      <PageHeader title={tr(lang, "Успеваемость", "Academic progress")}
        backHref="/study" backLabel={tr(lang, "Учёба", "Study")} />
      {result.state === "signed-out" && <StateBlock variant="empty"
        message={tr(lang, "Войдите, чтобы посмотреть свои оценки.", "Sign in to see your grades.")}
        action={<button type="button" className="btn-glass-pill" onClick={() => openAuth("signin")}>
          {tr(lang, "Войти", "Sign in")}
        </button>} />}
      {result.state === "loading" && <StateBlock variant="loading" message={tr(lang, "Загрузка оценок…", "Loading grades…")} />}
      {result.state === "error" && <ErrorBlock lang={lang} error={result.error} retry={() => setAttempt(value => value + 1)} />}
      {result.state === "ready" && (result.items.length > 0
        ? <GradeList key={`${ssoUser?.id}:${selected}`} lang={lang} items={result.items} selected={initialSubject} />
        : <StateBlock variant="empty" message={tr(lang, "Оценок пока нет.", "No grades yet.")} />)}
    </div>
  );
}
