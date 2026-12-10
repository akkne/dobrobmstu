"use client";

import { useState, type FormEvent } from "react";
import { ArrowDownRight, Ticket } from "lucide-react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { StateBlock } from "@/components/ui/StateBlock";
import { queueViews, readWorkPage, supportPriorities, supportStatuses, type QueueView, type WorkTicket } from "@/lib/api/admin";
import { serviceName, supportServices } from "@/lib/api/support";
import type { Language } from "@/lib/schemas/portal";
import { SupportDetail } from "./SupportDetail";
import { dateTime, fieldClass, Freshness, headingClass, label, panelClass, priorityLabels,
  queueLabels, Source, useAdminSource, workStatusLabels } from "./shared";

export type SupportFilter = {
  view: QueueView;
  service?: string;
  status?: string;
  priority?: string;
  search?: string;
  from?: string;
  to?: string;
};

export function SupportDesk({ lang, actor, filter, setFilter, refresh, changed, initialSelected }: {
  lang: Language;
  actor: string;
  filter: SupportFilter;
  setFilter: (filter: SupportFilter) => void;
  refresh: number;
  changed: () => void;
  initialSelected?: string | null;
}) {
  const ru = lang === "ru";
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(initialSelected ?? null);
  const pageSize = 12;
  const query = new URLSearchParams({ view: filter.view, offset: String(offset), limit: String(pageSize) });
  Object.entries(filter).forEach(([key, value]) => { if (value) query.set(key, value); });
  const result = useAdminSource(query.toString(), lang, refresh, readWorkPage);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim() || undefined;
    setOffset(0);
    setFilter({ ...filter, service: value("service"), status: value("status"), priority: value("priority"), search: value("search") });
  }

  return <section className="grid gap-4">
    <div className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={headingClass}>{ru ? "Обращения" : "Support requests"}</h2>
        <GlassPill onClick={changed}>{ru ? "Обновить" : "Refresh"}</GlassPill>
      </div>
      <div className="flex flex-wrap gap-2">
        {queueViews.map((view) => <GlassPill key={view} aria-pressed={filter.view === view}
          className={filter.view === view ? "bg-selected text-accent-text" : ""}
          onClick={() => { setOffset(0); setFilter({ ...filter, view }); }}>
          {label(lang, queueLabels, view)}
        </GlassPill>)}
      </div>
      <form className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,2fr)_1fr_1fr_1fr_auto]"
        key={[filter.search, filter.service, filter.status, filter.priority].join("|")} onSubmit={apply}>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Номер, место, тема или почта" : "ID, location, topic or email"}
          <input className={fieldClass} name="search" defaultValue={filter.search} maxLength={254} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Служба" : "Service"}
          <select className={fieldClass} name="service" defaultValue={filter.service ?? ""}>
            <option value="">{ru ? "Все службы" : "All services"}</option>
            {supportServices.map((key) => <option key={key} value={key}>{serviceName(key, lang)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Статус" : "Status"}
          <select className={fieldClass} name="status" defaultValue={filter.status ?? ""}>
            <option value="">{ru ? "Все статусы" : "All statuses"}</option>
            {supportStatuses.map((key) => <option key={key} value={key}>{label(lang, workStatusLabels, key)}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">{ru ? "Приоритет" : "Priority"}
          <select className={fieldClass} name="priority" defaultValue={filter.priority ?? ""}>
            <option value="">{ru ? "Все приоритеты" : "All priorities"}</option>
            {supportPriorities.map((key) => <option key={key} value={key}>{label(lang, priorityLabels, key)}</option>)}
          </select>
        </label>
        <div><PrimaryPill type="submit">{ru ? "Применить" : "Apply filters"}</PrimaryPill></div>
      </form>
      {filter.from && filter.to && <div className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
        {dateTime(lang, filter.from)} – {dateTime(lang, filter.to)}
        <GlassPill onClick={() => { setOffset(0); setFilter({ ...filter, from: undefined, to: undefined }); }}>
          {ru ? "Сбросить период" : "Clear period"}
        </GlassPill>
      </div>}
    </div>
    <div className={selected ? "grid items-start gap-4 xl:grid-cols-[minmax(18rem,1fr)_minmax(22rem,1.3fr)]" : "grid gap-4"}>
      <div className={panelClass}>
        <Source result={result} lang={lang} retry={changed}>{(page) => <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{ru ? "Найдено" : "Matching requests"} · {page.total}</h3>
            <Freshness lang={lang} value={page.updatedAt} />
          </div>
          {page.items.length ? <ul className="grid gap-2">
            {page.items.map((row) => <li key={row.id}><QueueRow row={row} lang={lang} selected={row.id === selected}
              now={page.updatedAt} onOpen={() => setSelected(row.id)} /></li>)}
          </ul> : <StateBlock variant="empty" message={ru ? "Обращений по этим условиям нет." : "No requests match these filters."} />}
          {(offset > 0 || page.nextOffset !== null) && <div className="flex flex-wrap gap-2">
            <GlassPill disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
              {ru ? "Назад" : "Previous page"}
            </GlassPill>
            <GlassPill disabled={page.nextOffset === null} onClick={() => setOffset(page.nextOffset ?? 0)}>
              {ru ? "Далее" : "Next page"}
            </GlassPill>
          </div>}
        </>}</Source>
      </div>
      {selected && <SupportDetail key={selected} id={selected} lang={lang} actor={actor} changed={changed}
        close={() => setSelected(null)} open={setSelected} />}
    </div>
  </section>;
}

export function QueueRow({ row, lang, now, selected, onOpen }: {
  row: WorkTicket; lang: Language; now: string; selected: boolean; onOpen: () => void;
}) {
  const ru = lang === "ru";
  const overdue = row.status !== "closed" && (Date.parse(row.resolutionDueAt) < Date.parse(now) ||
    !row.firstReplyAt && Date.parse(row.replyDueAt) < Date.parse(now));
  return <button type="button" onClick={onOpen} aria-expanded={selected}
    className="glass-inset flex w-full items-start gap-3 rounded-[14px] p-3 text-left hover:bg-hover">
    <Ticket className="mt-1 h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
    <span className="min-w-0 flex-1">
      <strong className="block truncate text-sm">{row.topic || row.description}</strong>
      <span className="mt-1 block wrap-anywhere text-xs text-ink-secondary">
        {serviceName(row.service, lang)} · {row.location ?? (ru ? "Доступ к аккаунту" : "Account access")}
      </span>
      <span className="mt-2 flex flex-wrap gap-2 text-xs">
        <span>{label(lang, workStatusLabels, row.status)}</span>
        <span>{label(lang, priorityLabels, row.priority)}</span>
        {overdue && <strong className="text-danger">{ru ? "Просрочено" : "Overdue"}</strong>}
        <time dateTime={row.openedAt} className="text-ink-muted">{dateTime(lang, row.openedAt)}</time>
      </span>
    </span>
    <ArrowDownRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
  </button>;
}
