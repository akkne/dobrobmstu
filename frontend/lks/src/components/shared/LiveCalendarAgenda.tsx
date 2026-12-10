"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { readPersonalCalendar, removeStudyBlock, type PersonalCalendarItem } from "@/lib/api/planner";
import { calendarItemsOn, localInstant, localTime, planningError } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateLabel, weekStart } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

type Load = { key: string; items: PersonalCalendarItem[]; partial: boolean; error: string };

export function LiveCalendarAgenda({ account, day, week }: { account: string; day: string; week: boolean }) {
  const { lang, openDialog, personalCalendarRevision, refreshPersonalCalendar } = usePortal();
  const [load, setLoad] = useState<Load | null>(null);
  const [selectedBlock, setSelectedBlock] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [removing, setRemoving] = useState(false);
  const command = useRef<AbortController | null>(null);
  const first = week ? weekStart(day) : day;
  const days = Array.from({ length: week ? 7 : 1 }, (_, index) => addDays(first, index));
  const rangeStart = addDays(first, -1);
  const rangeEnd = addDays(first, days.length + 1);
  const key = `${account}:${rangeStart}:${rangeEnd}:${lang}:${personalCalendarRevision}`;
  const fallback = tr(lang, "Календарь недоступен.", "The calendar is unavailable.");
  useEffect(() => {
    const request = new AbortController();
    void readPersonalCalendar(localInstant(rangeStart), localInstant(rangeEnd), lang, request.signal)
      .then(result => {
        if (request.signal.aborted) return;
        setLoad({
          key, items: result.items, error: "",
          partial: Object.values(result.sources).some(source => source !== "available"),
        });
      })
      .catch(error => {
        if (!request.signal.aborted) setLoad({ key, items: [], partial: false, error: planningError(error, fallback) });
      });
    return () => request.abort();
  }, [key, lang, rangeStart, rangeEnd, fallback]);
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

  return <div className="mt-3 grid gap-3">
    {removeError && <p role="alert">{removeError}</p>}
    {load.partial && <p role="status" className="p-2 text-ink-muted">{tr(lang, "Часть учебного расписания временно недоступна.", "Part of the academic schedule is temporarily unavailable.")}</p>}
    {days.map(date => {
      const items = calendarItemsOn(load.items, date);
      return <section key={date} aria-label={dateLabel(date, lang)} className="grid gap-2 border-t border-hairline pt-2">
        <h3 className="font-semibold">{dateLabel(date, lang)}</h3>
        {items.length === 0 && <p className="text-sm text-ink-muted">{tr(lang, "Нет записей", "No calendar entries")}</p>}
        {items.map(item => {
          const meta = item.interval?.kind === "allDay"
            ? tr(lang, "Весь день", "All day")
            : item.kind === "deadline" ? localTime(item.startsAt) : `${localTime(item.startsAt)} – ${localTime(item.endsAt)}`;
          const contents = <><strong>{item.title || labels[item.kind]}</strong><span className="text-sm text-ink-muted">{labels[item.kind]} · {meta}{item.room ? ` · ${item.room}` : ""}{item.conflict ? tr(lang, " · конфликт", " · conflict") : ""}</span></>;
          const kindClass =
            item.kind === "lesson"
              ? item.room
                ? "kind-lecture"
                : "kind-online is-online"
              : item.kind === "studyBlock"
                ? "kind-planned is-planned"
                : item.kind === "personalEvent"
                  ? "kind-personal"
                  : "kind-retake";
          const style = `cal-agenda-card ${kindClass} rounded-xl px-3 py-2 grid text-left transition-shadow hover:ring-1 hover:ring-[var(--kind-line)]`;
          if (item.kind === "personalEvent") return <button key={item.sourceId} type="button" className={style} onClick={() => openDialog("event-details", item.sourceId)}>{contents}</button>;
          if (item.kind === "lesson") return (
            <div key={item.sourceId} className={style}>
              <Link className="grid" href={`/lesson/${encodeURIComponent(item.sourceId)}`}>{contents}</Link>
              {item.materials && <dl className="grid gap-2 text-sm">
                {(["topic", "description", "homework"] as const).map(field => item.materials?.[field] && (
                  <div key={field} className="mt-2">
                    <dt className="font-semibold">{fields[field]}</dt>
                    <dd className="whitespace-pre-wrap break-words">{item.materials[field]}</dd>
                  </div>
                ))}
              </dl>}
            </div>
          );
          return <div key={item.sourceId} className={style}>
            {contents}
            {item.kind === "studyBlock" && item.revision !== undefined && <div>
              <GlassPill type="button" disabled={removing} onClick={() => void removeBlock(item)}>
                {selectedBlock === item.sourceId ? tr(lang, "Подтвердить снятие", "Confirm removal") : tr(lang, "Снять блок", "Remove block")}
              </GlassPill>
            </div>}
          </div>;
        })}
      </section>;
    })}
  </div>;
}
