"use client";

import { useEffect, useState } from "react";
import { fetchTeacherSchedule } from "@/lib/api/portal";
import type { Lesson } from "@/lib/schemas/portal";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateLabel, weekStart } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

type ScheduleLoad = { key: string; lessons: Lesson[]; error: boolean };

export function LiveTeacherAgenda({ teacherId, day, week }: { teacherId: string; day: string; week: boolean }) {
  const { lang } = usePortal();
  const first = week ? weekStart(day) : day;
  const days = Array.from({ length: week ? 7 : 1 }, (_, index) => addDays(first, index));
  const last = days[days.length - 1] ?? first;
  const key = `${teacherId}:${first}:${last}`;
  const [load, setLoad] = useState<ScheduleLoad | null>(null);

  useEffect(() => {
    const request = new AbortController();
    const from = `${first}T00:00:00+03:00`;
    const to = `${addDays(last, 1)}T00:00:00+03:00`;
    void fetchTeacherSchedule(teacherId, from, to, lang, request.signal)
      .then(lessons => {
        if (!request.signal.aborted) setLoad({ key, lessons, error: false });
      })
      .catch(() => {
        if (!request.signal.aborted) setLoad({ key, lessons: [], error: true });
      });
    return () => request.abort();
  }, [teacherId, first, last, key, lang]);

  if (load?.key !== key) return <p role="status" className="p-4">{tr(lang, "Загрузка расписания…", "Loading schedule…")}</p>;
  if (load.error) return <p role="alert" className="p-4 text-danger">{tr(lang, "Не удалось загрузить расписание преподавателя.", "Could not load the instructor schedule.")}</p>;

  return <div className="mt-3 grid gap-3">
    {days.map(date => {
      const lessons = load.lessons.filter(item => item.day === date);
      return <section key={date} aria-label={dateLabel(date, lang)} className="grid gap-2 border-t border-hairline pt-2">
        <h3 className="font-semibold">{dateLabel(date, lang)}</h3>
        {lessons.length === 0 && <p className="text-sm text-ink-muted">{tr(lang, "Занятий нет", "No classes")}</p>}
        {lessons.map(item => <article key={item.id} className="cal-agenda-card kind-lecture rounded-xl px-3 py-2 grid gap-1">
          <strong>{item.title}</strong>
          <span className="text-sm text-ink-muted">
            {item.start}–{item.end} · {item.groupId ?? ""}{item.room ? ` · ${item.room}` : ""}
          </span>
        </article>)}
      </section>;
    })}
  </div>;
}
