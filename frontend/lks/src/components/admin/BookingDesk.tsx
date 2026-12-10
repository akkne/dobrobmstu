"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { ClassroomReservationButton } from "@/components/shared/ClassroomReservationButton";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { StateBlock } from "@/components/ui/StateBlock";
import { bookingKinds, bookingStatuses, decideBooking, readBooking, readBookingPage, readOccupancy, type Booking } from "@/lib/api/admin";
import { PortalApiError } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";
import { bookingKindLabels, bookingStatusLabels, dateAt, dateTime, ErrorBlock, fieldClass, Freshness,
  headingClass, label, panelClass, Source, useAdminSource } from "./shared";

export function BookingDesk({ lang, refresh, changed }: {
  lang: Language; refresh: number; changed: () => void;
}) {
  const ru = lang === "ru";
  const [query, setQuery] = useState("status=pending");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const limit = 12;
  const result = useAdminSource(`${query}&limit=${limit}&cursor=${offset}`, lang, refresh, readBookingPage);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const filters = new URLSearchParams();
    for (const [key, value] of data) {
      if (typeof value === "string" && value.trim()) filters.set(key, value.trim());
    }
    setOffset(0);
    setQuery(filters.toString());
  }

  return <section className="grid gap-4">
    <div className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={headingClass}>{ru ? "Брони и переносы" : "Bookings and transfers"}</h2>
        <div className="flex flex-wrap gap-2">
          <ClassroomReservationButton />
          <GlassPill onClick={changed}>{ru ? "Обновить" : "Refresh"}</GlassPill>
        </div>
      </div>
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_auto]" onSubmit={filter}>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Статус заявки" : "Request status"}
          <select className={fieldClass} name="status" defaultValue="pending">
            <option value="">{ru ? "Все статусы" : "All statuses"}</option>
            {bookingStatuses.map((status) => <option key={status} value={status}>{label(lang, bookingStatusLabels, status)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Тип заявки" : "Request type"}
          <select className={fieldClass} name="kind">
            <option value="">{ru ? "Все типы" : "All types"}</option>
            {bookingKinds.map((kind) => <option key={kind} value={kind}>{label(lang, bookingKindLabels, kind)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Аудитория" : "Room"}
          <input className={fieldClass} name="room" maxLength={128} />
        </label>
        <div><PrimaryPill type="submit">{ru ? "Применить" : "Apply filters"}</PrimaryPill></div>
      </form>
    </div>
    <div className={selected ? "grid items-start gap-4 xl:grid-cols-2" : "grid gap-4"}>
      <div className={panelClass}>
        <Source result={result} lang={lang} retry={changed}>{(page) => <>
          <Freshness lang={lang} value={page.updatedAt} />
          {page.items.length ? <ul className="grid gap-2">
            {page.items.map(({ request, room, createdAt }) => <li key={request.id}>
              <button type="button" aria-expanded={selected === request.id} onClick={() => setSelected(request.id)}
                className="glass-inset flex w-full items-start gap-3 rounded-xl p-3 text-left hover:bg-hover">
                <CalendarDays className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span className="grid gap-1">
                  <strong className="text-sm">{room ?? request.roomId} · {label(lang, bookingKindLabels, request.kind)}</strong>
                  <span className="text-xs text-ink-secondary">{dateTime(lang, request.startsAt)} – {dateTime(lang, request.endsAt)}</span>
                  <span className="text-xs text-ink-muted">{label(lang, bookingStatusLabels, request.status)} · {dateAt(lang, createdAt)}</span>
                </span>
              </button>
            </li>)}
          </ul> : <StateBlock variant="empty" message={ru ? "По этим условиям заявок нет." : "No bookings match these filters."} />}
          {(offset > 0 || page.nextCursor !== null) && <div className="flex flex-wrap gap-2">
            <GlassPill disabled={!offset} onClick={() => setOffset(Math.max(0, offset - limit))}>
              {ru ? "Назад" : "Previous page"}
            </GlassPill>
            <GlassPill disabled={page.nextCursor === null} onClick={() => setOffset(page.nextCursor ?? 0)}>
              {ru ? "Далее" : "Next page"}
            </GlassPill>
          </div>}
        </>}</Source>
      </div>
      {selected && <BookingDetail key={selected} id={selected} lang={lang} changed={changed} close={() => setSelected(null)} />}
    </div>
  </section>;
}

function BookingDetail({ id, lang, changed, close }: {
  id: string; lang: Language; changed: () => void; close: () => void;
}) {
  const ru = lang === "ru";
  const [refresh, setRefresh] = useState(0);
  const [local, setLocal] = useState<Booking | null>(null);
  const [issue, setIssue] = useState<{ error: unknown } | null>(null);
  const [notice, setNotice] = useState(false);
  const [working, setWorking] = useState(false);
  const [reason, setReason] = useState("");
  const ref = useRef<AbortController | null>(null);
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  const result = useAdminSource(id, lang, refresh, readBooking);
  const occupancy = useAdminSource(id, lang, refresh, readOccupancy);
  const booking = local ?? (result.state === "ready" ? result.data : null);

  useEffect(() => () => ref.current?.abort(), []);

  function reload() {
    setLocal(null);
    setRefresh((value) => value + 1);
  }

  async function decide(decision: "approve" | "reject") {
    if (!booking || ref.current || decision === "reject" && !reason.trim()) return;
    const controller = new AbortController();
    ref.current = controller;
    const fingerprint = JSON.stringify([booking.revision, decision, reason.trim()]);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    setWorking(true);
    setIssue(null);
    setNotice(false);
    try {
      const updated = await decideBooking(booking, decision, reason.trim(), command.current.id, lang, controller.signal);
      if (controller.signal.aborted) return;
      command.current = null;
      setLocal(updated);
      setNotice(true);
      setRefresh((value) => value + 1);
      changed();
    } catch (error) {
      if (controller.signal.aborted) return;
      setIssue({ error });
      if (error instanceof PortalApiError && error.status === 409) {
        reload();
        changed();
      }
    } finally {
      if (!controller.signal.aborted) setWorking(false);
      ref.current = null;
    }
  }

  return <article className={panelClass} aria-labelledby="admin-booking-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="admin-booking-title" className={headingClass}>{ru ? "Заявка на аудиторию" : "Classroom request"}</h3>
      <div className="flex flex-wrap gap-2">
        <GlassPill disabled={working} onClick={reload}>{ru ? "Обновить" : "Refresh"}</GlassPill>
        <GlassPill onClick={close}>{ru ? "Закрыть карточку" : "Close details"}</GlassPill>
      </div>
    </div>
    {issue && <ErrorBlock error={issue.error} lang={lang} />}
    {notice && <p role="status" className="text-sm text-success">{ru ? "Решение сохранено." : "Decision saved."}</p>}
    {booking ? <>
      <div className="grid gap-1 text-sm">
        <p><strong>{label(lang, bookingKindLabels, booking.kind)} · {booking.roomId}</strong></p>
        <p>{dateTime(lang, booking.startsAt)} – {dateTime(lang, booking.endsAt)}</p>
        <p>{label(lang, bookingStatusLabels, booking.status)}</p>
        {booking.reason && <p className="wrap-anywhere">{label(lang, {
          room_unavailable: ["Интервал был занят", "The room was occupied"],
          revision_conflict: ["Исходное занятие изменилось", "The original class changed"],
        }, booking.reason)}</p>}
      </div>
      <section className="grid gap-2">
        <h4 className="font-semibold">{ru ? "Занятость в запрошенный интервал" : "Occupancy in the requested interval"}</h4>
        <Source result={occupancy} lang={lang} retry={reload}>{(data) => <>
          {data.items.length ? <ul className="grid gap-1">
            {data.items.map((item, index) => <li key={`${item.startsAt}-${index}`} className="glass-inset rounded-xl p-2 text-sm">
              {item.kind === "lesson" ? (ru ? "Занятие" : "Class") : (ru ? "Бронь" : "Reservation")} ·
              {" "}{dateTime(lang, item.startsAt)} – {dateTime(lang, item.endsAt)}
            </li>)}
          </ul> : <p className="text-sm text-ink-muted">{ru ? "Пересечений нет." : "No overlapping slots."}</p>}
          {data.nextCursor && <p className="text-xs text-ink-muted">{ru ? "Показаны первые 100 интервалов." : "Showing the first 100 slots."}</p>}
        </>}</Source>
      </section>
      {booking.status === "pending" && <div className="grid gap-2">
        <label className="grid gap-1 text-sm">{ru ? "Причина (обязательна для отказа)" : "Reason (required to reject)"}
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500}
            rows={2} className={fieldClass} disabled={working} />
        </label>
        <div className="flex flex-wrap gap-2">
          <PrimaryPill loading={working} onClick={() => void decide("approve")}>{ru ? "Подтвердить заявку" : "Approve request"}</PrimaryPill>
          <GlassPill disabled={working || !reason.trim()} onClick={() => void decide("reject")}>{ru ? "Отклонить заявку" : "Reject request"}</GlassPill>
        </div>
      </div>}
    </> : <Source lang={lang} result={result} retry={reload}>{() => null}</Source>}
  </article>;
}
