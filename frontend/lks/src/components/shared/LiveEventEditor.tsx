"use client";

import { useEffect, useRef, useState } from "react";
import { DangerPill, PrimaryPill } from "@/components/ui/Buttons";
import { readPersonalEvent, removePersonalEvent, writePersonalEvent, type PersonalEvent } from "@/lib/api/planner";
import { eventDate, localDate, localInstant, localTime, newCommandKey, planningError } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function LiveEventEditor({ id, onClose }: { id?: string; onClose: () => void }) {
  const { lang, day, refreshPersonalCalendar } = usePortal();
  const [current, setCurrent] = useState<PersonalEvent | null>(null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day);
  const [endDate, setEndDate] = useState(day);
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("18:00");
  const [allDay, setAllDay] = useState(false);
  const [busyTime, setBusyTime] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const receipt = useRef({ signature: "", key: "" });
  const fallback = tr(lang, "Не удалось сохранить событие.", "The event could not be saved.");

  useEffect(() => {
    const request = new AbortController();
    if (id) {
      void readPersonalEvent(id, lang, request.signal).then(event => {
        if (request.signal.aborted) return;
        setCurrent(event);
        setTitle(event.title);
        setDate(eventDate(event));
        setBusyTime(event.busy);
        setAllDay(event.interval.kind === "allDay");
        if (event.interval.kind === "timed") {
          setStart(localTime(event.interval.startsAt));
          setEnd(localTime(event.interval.endsAt));
          setEndDate(localDate(event.interval.endsAt));
        } else {
          setEndDate(addDays(event.interval.endDateExclusive, -1));
        }
      }).catch(reason => {
        if (!request.signal.aborted) setError(planningError(reason, fallback));
      });
    }
    return () => { request.abort(); active.current?.abort(); };
  }, [id, lang, fallback]);

  async function save(remove = false) {
    if (active.current || id && !current) return;
    const request = new AbortController();
    active.current = request;
    setPending(true);
    setError("");
    try {
      if (remove && current) {
        await removePersonalEvent(current.id, current.revision, lang, request.signal);
      } else {
        if (!title.trim()) throw new Error(tr(lang, "Укажите название.", "Enter a title."));
        const interval = allDay
          ? { kind: "allDay" as const, startDate: date, endDateExclusive: addDays(endDate, 1),
              timeZone: current?.interval.kind === "allDay" ? current.interval.timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone }
          : { kind: "timed" as const, startsAt: localInstant(date, start), endsAt: localInstant(endDate, end) };
        const body = { title: title.trim(), interval, busy: busyTime, revision: current?.revision };
        const signature = JSON.stringify(body);
        if (receipt.current.signature !== signature) receipt.current = { signature, key: newCommandKey() };
        await writePersonalEvent(body, lang, { id, key: receipt.current.key, signal: request.signal });
      }
      if (!request.signal.aborted) { refreshPersonalCalendar(); onClose(); }
    } catch (reason) {
      if (!request.signal.aborted) setError(planningError(reason, fallback));
    } finally {
      active.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  if (id && !current) return <p role="status">{error || tr(lang, "Загрузка события…", "Loading event…")}</p>;
  const input = "glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2";
  return (
    <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset disabled={pending} className="grid min-w-0 gap-2">
        <label className="grid min-w-0 gap-1">{tr(lang, "Название", "Title")}
          <input className={input} required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} /> {tr(lang, "Весь день", "All day")}</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="grid min-w-0 gap-1">{tr(lang, "Дата начала", "Start date")}
            <input className={input} required type="date" value={date} onChange={e => {
              setDate(e.target.value);
              if (endDate === date || endDate < e.target.value) setEndDate(e.target.value);
            }} />
          </label>
          <label className="grid min-w-0 gap-1">{tr(lang, "Дата окончания", "End date")}
            <input className={input} required type="date" min={date} value={endDate} onChange={e => setEndDate(e.target.value)} />
          </label>
          {!allDay && <>
            <label className="grid min-w-0 gap-1">{tr(lang, "Время начала", "Start time")}
              <input className={input} required type="time" value={start} onChange={e => setStart(e.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1">{tr(lang, "Время окончания", "End time")}
              <input className={input} required type="time" value={end} onChange={e => setEnd(e.target.value)} />
            </label>
          </>}
        </div>
        <label><input type="checkbox" checked={busyTime} onChange={e => setBusyTime(e.target.checked)} /> {tr(lang, "Отметить время занятым", "Mark time as busy")}</label>
        <div className="flex flex-wrap gap-2">
          <PrimaryPill type="submit">{pending ? tr(lang, "Сохраняю…", "Saving…") : tr(lang, "Сохранить", "Save")}</PrimaryPill>
          {current && <DangerPill type="button" onClick={() => void save(true)}>{tr(lang, "Удалить", "Delete")}</DangerPill>}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
