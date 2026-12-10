"use client";

import { useCallback, useState, type FormEvent } from "react";
import { CalendarEntryDialog } from "@/components/shared/CalendarEntryDialog";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { useIntegrationQuery } from "@/components/integrations/useIntegrationQuery";
import { deleteIntegrationEvent, listIntegrationEvents, saveIntegrationEvent,
  type IntegrationCalendarEvent, type SyncEvent } from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateLabel } from "@/lib/i18n/format";
import { integrationDate, integrationError } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

export function IntegrationDayEvents({ day, lang }: { day: string; lang: Language }) {
  const [selected, setSelected] = useState<SyncEvent | null>(null);
  const load = useCallback((signal: AbortSignal) => listIntegrationEvents({ lang, signal }),
    [lang]);
  const events = useIntegrationQuery(load);
  if (events.state !== "ready") return null;
  const items = events.data.items.filter(({ event }) => {
    const start = event.time.startDate ?? event.time.startDateTime?.slice(0, 10) ?? event.time.floatingStart?.slice(0, 10);
    if (!start || event.status === "cancelled") return false;
    const end = event.time.endDateExclusive;
    return end ? start <= day && day < end : start === day;
  });
  if (items.length === 0) return null;
  const untitled = tr(lang, "Без названия", "Untitled");
  return <GlassPanel className="grid gap-2">
    <h2 className="text-base font-semibold text-ink">{tr(lang, "События интеграций", "Events from integrations")}</h2>
    <ul className="grid gap-2 text-sm text-ink">
      {items.map(({ id, event }) => <li key={id}>
        <button type="button" aria-haspopup="dialog" onClick={() => setSelected(event)}
          className="glass-inset grid w-full cursor-pointer gap-0.5 rounded-xl px-3 py-2 text-left wrap-anywhere transition-colors hover:bg-hover">
          <strong>{event.title || untitled}</strong>
          <span className="text-ink-secondary">{eventTime(event, lang)}</span>
        </button>
      </li>)}
    </ul>
    {selected && <CalendarEntryDialog title={selected.title || untitled} lang={lang} onClose={() => setSelected(null)}
      facts={[
        [tr(lang, "Дата и время", "Date and time"), eventTimeRange(selected, lang)],
        [tr(lang, "Место", "Location"), selected.location],
        [tr(lang, "Описание", "Description"), selected.description],
      ]} />}
  </GlassPanel>;
}

export function IntegrationEvents({ id, lang, writable }: { id: string; lang: Language; writable: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return <div className="mt-3 border-t border-hairline pt-3">
    <GlassPill aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {tr(lang, "События календаря", "Calendar events")}
    </GlassPill>
    {expanded && <EventList id={id} lang={lang} writable={writable} />}
  </div>;
}

function EventList({ id, lang, writable }: { id: string; lang: Language; writable: boolean }) {
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<IntegrationCalendarEvent | "new" | null>(null);
  const [cursor, setCursor] = useState<string>();
  const load = useCallback((signal: AbortSignal) => listIntegrationEvents({ lang, signal }, cursor, id)
    .then((result) => ({ ...result, revision })), [lang, cursor, revision, id]);
  const events = useIntegrationQuery(load);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => setRevision((value) => value + 1);

  async function remove(item: IntegrationCalendarEvent) {
    if (!window.confirm(tr(lang, "Удалить событие? При синхронизации оно будет удалено и у провайдера.",
      "Delete this event? Sync will also delete it from the provider."))) return;
    setError(null);
    setBusy(true);
    try {
      await deleteIntegrationEvent(id, item, lang);
      refresh();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-3 grid gap-2">
    {writable && <div><PrimaryPill onClick={() => setSelected("new")}>
      {tr(lang, "Создать синхронизируемое событие", "Create a synced event")}
    </PrimaryPill></div>}
    {selected && <EventForm key={selected === "new" ? "new" : selected.id} config={id} lang={lang}
      item={selected === "new" ? undefined : selected} onCancel={() => setSelected(null)}
      onSave={() => { setSelected(null); refresh(); }} />}
    {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
    {events.state === "loading" && <p role="status">{tr(lang, "Загружаем события…", "Loading events…")}</p>}
    {events.state === "error" && <p role="alert" className="text-danger">{integrationError(events.error, lang)}</p>}
    {events.state === "ready" && <>
      {events.data.items.length === 0 && <p className="text-sm text-ink-secondary">{tr(lang, "Событий пока нет.", "No events yet.")}</p>}
      <ul className="divide-y divide-hairline">
        {events.data.items.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm text-ink">
          <div className="min-w-0">
            <p className="break-words font-semibold">{item.event.title || tr(lang, "Без названия", "Untitled")}</p>
            <p className="text-ink-secondary">{eventTime(item.event, lang)}</p>
          </div>
          {writable && <div className="flex flex-wrap gap-2">
            <GlassPill onClick={() => setSelected(item)}>{tr(lang, "Изменить", "Edit")}</GlassPill>
            <DangerPill disabled={busy} onClick={() => void remove(item)}>{tr(lang, "Удалить событие", "Delete event")}</DangerPill>
          </div>}
        </li>)}
      </ul>
      {cursor && <GlassPill onClick={() => setCursor(undefined)}>{tr(lang, "К началу списка", "First page")}</GlassPill>}
      {events.data.nextCursor && <GlassPill onClick={() => setCursor(events.data.nextCursor ?? undefined)}>
        {tr(lang, "Следующая страница", "Next page")}
      </GlassPill>}
    </>}
  </div>;
}

function EventForm({ config, item, lang, onSave, onCancel }: {
  config: string; item?: IntegrationCalendarEvent; lang: Language; onSave: () => void; onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [invalidTime, setInvalidTime] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const start = new Date(String(values.get("start")));
    const end = new Date(String(values.get("end")));
    if (!item && (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start)) {
      setInvalidTime(true);
      return;
    }
    setInvalidTime(false);
    setError(null);
    setBusy(true);
    const base: SyncEvent = item?.event ?? {
      title: "", description: null, location: null, status: "confirmed",
      time: { startDate: null, endDateExclusive: null, startDateTime: start.toISOString(), endDateTime: end.toISOString(),
        floatingStart: null, floatingEnd: null, ianaTimeZone: null },
      recurrence: null, recurringMasterExternalId: null, originalOccurrence: null,
    };
    try {
      await saveIntegrationEvent(config, { ...base, title: String(values.get("title")).trim(),
        description: String(values.get("description")).trim() || null, location: String(values.get("location")).trim() || null },
        lang, item);
      onSave();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="grid gap-2 rounded-xl border border-hairline p-3 text-sm text-ink">
    <label className="grid gap-1">{tr(lang, "Название события", "Event title")}
      <input name="title" defaultValue={item?.event.title} required maxLength={255} className="glass-inset rounded-lg px-3 py-2" />
    </label>
    {!item && <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1">{tr(lang, "Начало", "Starts")}
        <input name="start" type="datetime-local" required className="glass-inset min-w-0 rounded-lg px-3 py-2" />
      </label>
      <label className="grid gap-1">{tr(lang, "Конец", "Ends")}
        <input name="end" type="datetime-local" required className="glass-inset min-w-0 rounded-lg px-3 py-2" />
      </label>
    </div>}
    <label className="grid gap-1">{tr(lang, "Описание", "Description")}
      <textarea name="description" defaultValue={item?.event.description ?? ""} maxLength={4096} className="glass-inset rounded-lg px-3 py-2" />
    </label>
    <label className="grid gap-1">{tr(lang, "Место", "Location")}
      <input name="location" defaultValue={item?.event.location ?? ""} maxLength={512} className="glass-inset rounded-lg px-3 py-2" />
    </label>
    {invalidTime && <p role="alert" className="text-danger">{tr(lang, "Конец должен быть позже начала.", "End must be after start.")}</p>}
    {error !== null && <p role="alert" className="text-danger">{integrationError(error, lang)}</p>}
    <div className="flex flex-wrap gap-2">
      <PrimaryPill type="submit" loading={busy}>{tr(lang, "Сохранить событие", "Save event")}</PrimaryPill>
      <GlassPill onClick={onCancel} disabled={busy}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
    </div>
  </form>;
}

function eventTime(event: SyncEvent, lang: Language): string {
  if (event.time.startDate) return tr(lang, "Весь день", "All day") + " · " + event.time.startDate;
  if (event.time.startDateTime) return integrationDate(event.time.startDateTime, lang);
  return event.time.floatingStart?.replace("T", " ") ?? "";
}

function eventTimeRange(event: SyncEvent, lang: Language): string {
  const { startDate, endDateExclusive, startDateTime, endDateTime, floatingStart, floatingEnd } = event.time;
  if (startDate) {
    const lastDay = endDateExclusive && addDays(endDateExclusive, -1);
    const days = lastDay && lastDay !== startDate
      ? `${dateLabel(startDate, lang)} – ${dateLabel(lastDay, lang)}`
      : dateLabel(startDate, lang);
    return `${tr(lang, "Весь день", "All day")} · ${days}`;
  }
  if (startDateTime && endDateTime) {
    return `${integrationDate(startDateTime, lang)} – ${integrationDate(endDateTime, lang)}`;
  }
  if (floatingStart && floatingEnd) {
    return `${floatingStart.replace("T", " ")} – ${floatingEnd.replace("T", " ")}`;
  }
  return eventTime(event, lang);
}
