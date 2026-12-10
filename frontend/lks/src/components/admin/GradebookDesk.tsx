"use client";

import { useState } from "react";
import { LessonGradebook } from "@/components/gradebook/LessonGradebook";
import { StateBlock } from "@/components/ui/StateBlock";
import { academicZone, readGradebookLessons } from "@/lib/api/grades";
import { academicTime } from "@/lib/domain/grades";
import { dateInZone } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import { fieldClass, headingClass, panelClass, Source, useAdminSource } from "./shared";

export function GradebookDesk({ lang, refresh, retry }: { lang: Language; refresh: number; retry: () => void }) {
  const [day, setDay] = useState(() => dateInZone(new Date(), academicZone));
  const [selected, setSelected] = useState("");
  const data = useAdminSource(day, lang, refresh, readGradebookLessons);

  return <section className={panelClass}>
    <h2 className={headingClass}>{tr(lang, "Расписание и оценки", "Schedule and grades")}</h2>
    <label className="grid gap-1 text-sm sm:max-w-xs">
      {tr(lang, "Дата пары (Москва)", "Class date (Moscow)")}
      <input type="date" value={day} className={fieldClass}
        onChange={event => { setSelected(""); setDay(event.target.value); }} />
    </label>
    {day && <Source result={data} lang={lang} retry={retry}>{lessons => {
      if (lessons.length === 0) return <StateBlock variant="empty" message={tr(lang, "На эту дату нет пар в расписании.", "No classes scheduled for this date.")} />;
      const current = lessons.find(lesson => lesson.id === selected);
      return <>
        <label className="grid gap-1 text-sm sm:max-w-lg">
          {tr(lang, "Пара", "Class")}
          <select className={fieldClass} value={current?.id ?? ""} onChange={event => setSelected(event.target.value)}>
            <option value="">{tr(lang, "Выберите пару", "Select a class")}</option>
            {lessons.map(lesson => <option key={lesson.id} value={lesson.id}>
              {academicTime(lang, lesson.startsAt)} · {lesson.title} · {lesson.groupIds.join(", ")}
              {!lesson.offeringId && tr(lang, " · Курс не указан", " · No course linked")}
            </option>)}
          </select>
        </label>
        {current && <LessonGradebook key={current.id} lessonId={current.id} lang={lang} canDelete />}
      </>;
    }}</Source>}
  </section>;
}
