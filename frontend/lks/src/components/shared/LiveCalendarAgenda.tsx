"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CalendarEntryDialog, scheduledLessonFacts, type CalendarFacts } from "@/components/shared/CalendarEntryDialog";
import { LiveEventEditor } from "@/components/shared/LiveEventEditor";
import { GlassPill } from "@/components/ui/Buttons";
import { fetchGroupSchedule } from "@/lib/api/portal";
import { readPersonalCalendar, removeStudyBlock, type PersonalCalendarItem, type UndatedCalendarTask } from "@/lib/api/planner";
import { calendarItemsOn, localDate, localInstant, localTime, planningError } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateLabel, formatTimeRange, weekStart } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";
import type { Lesson } from "@/lib/schemas/portal";

type CalendarSelection =
  | { title: string; facts: CalendarFacts; lessonId?: string; showLessonPage?: boolean }
  | { title: string; personalEventId: string };

const entryStyle = "cal-agenda-card w-full cursor-pointer rounded-xl px-3 py-2 grid text-left wrap-anywhere transition-shadow hover:ring-1 hover:ring-[var(--kind-line)]";

type Load = { key: string; items: PersonalCalendarItem[]; lessons: Lesson[]; undated: UndatedCalendarTask[]; partial: boolean; error: string };

export function LiveCalendarAgenda({ account, day, week, groupId, teachers, today, onSelectDay }: {
  account: string;
  day: string;
  week: boolean;
  groupId: string;
  teachers: Array<{ id: string; name: string }>;
  today?: string;
  onSelectDay?: (day: string) => void;
}) {
  const { lang, openDialog, events, retakes, group, lessons: portalLessons, personalCalendarRevision, refreshPersonalCalendar } = usePortal();
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const [load, setLoad] = useState<Load | null>(null);
  const [selectedBlock, setSelectedBlock] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [removing, setRemoving] = useState(false);
  const command = useRef<AbortController | null>(null);
  const first = week ? weekStart(day) : day;
  const days = Array.from({ length: week ? 7 : 1 }, (_, index) => addDays(first, index));
  const last = days[days.length - 1] ?? first;
  const rangeStart = addDays(first, -1);
  const rangeEnd = addDays(last, 2);
  const key = `${account}:${groupId}:${rangeStart}:${rangeEnd}:${lang}:${personalCalendarRevision}`;
  const fallback = tr(lang, "Календарь недоступен.", "The calendar is unavailable.");
  useEffect(() => {
    const request = new AbortController();
    void Promise.allSettled([
      readPersonalCalendar(localInstant(rangeStart), localInstant(rangeEnd), lang, request.signal, true),
      groupId ? fetchGroupSchedule(groupId, `${first}T00:00:00+03:00`, `${addDays(last, 1)}T00:00:00+03:00`, lang, request.signal)
        : Promise.resolve([]),
    ]).then(([personal, schedule]) => {
        if (request.signal.aborted) return;
        const personalItems = personal.status === "fulfilled" ? personal.value.items : [];
        const lessons = schedule.status === "fulfilled" ? schedule.value : [];
        setLoad({
          key,
          items: personalItems,
          undated: personal.status === "fulfilled" ? personal.value.undatedTasks : [],
          lessons,
          error: personal.status === "rejected" && (schedule.status === "rejected" || !groupId)
            ? planningError(personal.reason, fallback)
            : "",
          partial: personal.status === "rejected" || schedule.status === "rejected"
            || (personal.status === "fulfilled" && Object.values(personal.value.sources).some(source => source !== "available")),
        });
      });
    return () => request.abort();
  }, [key, lang, rangeStart, rangeEnd, fallback, groupId, first, last]);
  useEffect(() => () => command.current?.abort(), []);

  async function removeBlock(item: PersonalCalendarItem) {
    if (item.revision === undefined || command.current) return;
    if (item.sourceId !== selectedBlock) {
      setSelectedBlock(item.sourceId);
      setRemoveError("");
      return;
    }
    const request = new AbortController();
    command.current = request;
    setRemoving(true);
    try {
      await removeStudyBlock(item.sourceId, item.revision, lang, request.signal);
      if (!request.signal.aborted) {
        setSelectedBlock("");
        refreshPersonalCalendar();
      }
    } catch (error) {
      if (!request.signal.aborted) setRemoveError(planningError(error, tr(lang, "Не удалось снять блок.", "The block could not be removed.")));
    } finally {
      command.current = null;
      if (!request.signal.aborted) setRemoving(false);
    }
  }

  if (load?.key !== key) return <p role="status" className="p-4">{tr(lang, "Загрузка календаря…", "Loading calendar…")}</p>;
  if (load.error) return <div className="grid gap-2 p-4">
    <p role="alert">{load.error}</p>
    <GlassPill onClick={refreshPersonalCalendar}>{tr(lang, "Повторить", "Retry")}</GlassPill>
  </div>;

  const labels = {
    personalEvent: tr(lang, "Личное событие", "Personal event"),
    lesson: tr(lang, "Занятие", "Class"),
    studyBlock: tr(lang, "Блок подготовки", "Study block"),
    deadline: tr(lang, "Срок", "Deadline"),
  };
  const fields = {
    topic: tr(lang, "Тема занятия", "Class topic"),
    description: tr(lang, "Описание занятия", "Class description"),
    homework: tr(lang, "Домашнее задание", "Homework"),
  };
  const noSubject = tr(lang, "Без дисциплины", "No subject");

  function materialFacts(materials: PersonalCalendarItem["materials"], topic?: string | null): CalendarFacts {
    return [
      [fields.topic, materials?.topic ?? topic],
      [fields.description, materials?.description],
      [fields.homework, materials?.homework],
    ];
  }

  function selectItem(item: PersonalCalendarItem, title: string, subject: string | null) {
    if (item.kind === "personalEvent") {
      setSelection({ title, personalEventId: item.sourceId });
      return;
    }
    const startDate = localDate(item.startsAt);
    const endDate = localDate(item.endsAt);
    const startTime = localTime(item.startsAt);
    const endTime = localTime(item.endsAt);
    const time = item.kind === "deadline"
      ? item.due?.kind === "date" ? dateLabel(item.due.date, lang) : `${dateLabel(startDate, lang)} · ${startTime}`
      : startDate === endDate
        ? formatTimeRange({ day: startDate, start: startTime, end: endTime }, lang)
        : `${dateLabel(startDate, lang)} · ${startTime} – ${dateLabel(endDate, lang)} · ${endTime}`;
    setSelection({
      title,
      lessonId: item.kind === "lesson" ? item.sourceId : undefined,
      showLessonPage: item.kind === "lesson" && portalLessons.some(lesson => lesson.id === item.sourceId),
      facts: [
        [tr(lang, "Тип записи", "Entry type"), labels[item.kind]],
        [item.kind === "deadline" ? labels.deadline : tr(lang, "Дата и время", "Date and time"), time],
        [tr(lang, "Дисциплина", "Subject"), subject],
        [tr(lang, "Аудитория", "Room"), item.room],
        [tr(lang, "Статус", "Status"), item.conflict ? tr(lang, "Пересекается с другой записью", "Overlaps another entry") : null],
        ...materialFacts(item.materials),
      ],
    });
  }

  return <div className="mt-3 grid gap-3">
    {removeError && <p role="alert">{removeError}</p>}
    {load.partial && <p role="status" className="p-2 text-ink-muted">{tr(lang, "Часть учебного расписания временно недоступна.", "Part of the academic schedule is temporarily unavailable.")}</p>}
    {days.map(date => {
      const lessons = load.lessons.filter(item => item.day === date);
      const lessonIds = new Set(lessons.map(lesson => lesson.id));
      const items = calendarItemsOn(load.items, date).filter(item => item.kind !== "lesson" || !lessonIds.has(item.sourceId));
      const workspaceEvents = events.filter(event => event.day === date && (!event.group || event.group === group));
      const approvedRetakes = retakes.filter(item => item.group === group && item.status === "approved" && item.details.day === date);
      const isSelected = week && date === day;
      const isToday = Boolean(today && date === today);
      return <section key={date} aria-label={dateLabel(date, lang)} className={`grid gap-2 border-t border-hairline pt-2.5 ${isSelected ? "rounded-2xl bg-selected/35 p-3 ring-1 ring-accent/25 border-t-transparent" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          {week && onSelectDay ? (
            <button type="button" onClick={() => onSelectDay(date)} className="font-semibold text-left text-ink hover:text-accent-text transition-colors cursor-pointer">
              {dateLabel(date, lang)}
            </button>
          ) : (
            <h3 className="font-semibold">{dateLabel(date, lang)}</h3>
          )}
          {isToday && (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
              {tr(lang, "Сегодня", "Today")}
            </span>
          )}
        </div>
        {items.length + lessons.length + workspaceEvents.length + approvedRetakes.length === 0 && <p className="text-sm text-ink-muted">{tr(lang, "Нет записей", "No calendar entries")}</p>}
        {lessons.map(lesson => <button key={lesson.id} type="button" aria-haspopup="dialog"
          className={`${entryStyle} kind-${lesson.kind}`}
          onClick={() => {
            const instructor = lesson.teacher?.split(", ").map((name, index) => {
              const teacher = teachers.find(candidate => candidate.name === name);
              return <span key={`${name}-${index}`}>
                {index > 0 && " · "}
                {teacher ? <Link className="text-accent-text hover:underline"
                  href={`/calendar?teacher=${encodeURIComponent(teacher.id)}`}>{name}</Link> : name}
              </span>;
            });
            const materials = load.items.find(item => item.kind === "lesson" && item.sourceId === lesson.id)?.materials;
            setSelection({ title: lesson.title, lessonId: lesson.id, facts: [
              ...scheduledLessonFacts(lesson, lang, instructor),
              ...materialFacts(materials, lesson.topic),
            ] });
          }}>
          <strong>{lesson.title}</strong>
          <span className="text-sm text-ink-muted">
            {[`${lesson.start} – ${lesson.end}`, lesson.room, lesson.teacher].filter(Boolean).join(" · ")}
          </span>
        </button>)}
        {workspaceEvents.map(event => <button key={event.id} type="button" aria-haspopup="dialog"
          className={`${entryStyle} kind-${event.kind}`}
          onClick={() => openDialog("event-details", event.id)}>
          <strong>{event.title}</strong>
          <span className="text-sm text-ink-muted">{event.start} – {event.end}</span>
        </button>)}
        {approvedRetakes.map(({ id, details }) => <button key={id} type="button" aria-haspopup="dialog"
          className={`${entryStyle} kind-retake`}
          onClick={() => openDialog("retakes", details.id)}>
          <strong>{details.title}</strong>
          <span className="text-sm text-ink-muted">{details.start} – {details.end} · {details.room}</span>
        </button>)}
        {items.map(item => {
          const meta = item.interval?.kind === "allDay"
            ? tr(lang, "Весь день", "All day")
            : item.kind === "deadline" ? item.due?.kind === "date" ? "" : localTime(item.startsAt)
            : `${localTime(item.startsAt)} – ${localTime(item.endsAt)}`;
          const subject = item.kind === "deadline" || item.kind === "studyBlock" ? item.taskSubject ?? noSubject : null;
          const details = [labels[item.kind], meta, subject, item.room].filter(Boolean).join(" · ");
          const title = item.title || labels[item.kind];
          const kindClass = item.kind === "lesson" ? item.room ? "kind-lecture" : "kind-online is-online"
            : item.kind === "studyBlock" ? "kind-planned is-planned"
            : item.kind === "personalEvent" ? "kind-personal" : "kind-retake";
          return <div key={`${item.kind}:${item.sourceId}`} className="grid gap-1">
            <button type="button" aria-haspopup="dialog" className={`${entryStyle} ${kindClass}`}
              onClick={() => selectItem(item, title, subject)}>
              <strong>{title}</strong>
              <span className="text-sm text-ink-muted">{details}{item.conflict ? tr(lang, " · конфликт", " · conflict") : ""}</span>
            </button>
            {item.kind === "studyBlock" && item.revision !== undefined && <div>
              <GlassPill type="button" disabled={removing} onClick={() => void removeBlock(item)}>
                {selectedBlock === item.sourceId ? tr(lang, "Подтвердить снятие", "Confirm removal") : tr(lang, "Снять блок", "Remove block")}
              </GlassPill>
            </div>}
          </div>;
        })}
      </section>;
    })}
    {load.undated.length > 0 && <section aria-labelledby="calendar-undated-tasks" className="grid gap-2 border-t border-hairline pt-2">
      <h3 id="calendar-undated-tasks" className="font-semibold">{tr(lang, "Задачи без срока", "Tasks without a deadline")}</h3>
      <ul className="grid gap-2">
        {load.undated.map(task => <li key={task.id} className="grid rounded-xl bg-inset px-3 py-2">
          <strong>{task.title}</strong>
          <span className="text-sm text-ink-muted">{task.taskSubject ?? noSubject}</span>
        </li>)}
      </ul>
    </section>}
    {selection && <CalendarEntryDialog title={selection.title} lang={lang} onClose={() => setSelection(null)}
      lessonId={"lessonId" in selection ? selection.lessonId : undefined}
      facts={"facts" in selection ? selection.facts : undefined}>
      {"personalEventId" in selection && <LiveEventEditor id={selection.personalEventId} onClose={() => setSelection(null)} />}
      {"facts" in selection && selection.showLessonPage && selection.lessonId && (
        <Link href={`/lesson/${encodeURIComponent(selection.lessonId)}`} className="btn-glass-pill w-fit" onClick={() => setSelection(null)}>
          {tr(lang, "Открыть страницу занятия", "Open class page")}
        </Link>
      )}
    </CalendarEntryDialog>}
  </div>;
}
