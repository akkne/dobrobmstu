"use client";

import { useState } from "react";
import { Activity, BookOpen, CalendarDays, LayoutDashboard, Send, Ticket, UsersRound } from "lucide-react";
import { GlassPill } from "@/components/ui/Buttons";
import { PageHeader } from "@/components/ui/PageHeader";
import { readBookingOverview, readWorkOverview, readWorkPage, type WorkOverview } from "@/lib/api/admin";
import { readAccounts, readDeliveryOverview } from "@/lib/api/admin-observability";
import { serviceName, supportServices } from "@/lib/api/support";
import type { Language } from "@/lib/schemas/portal";
import { AdminView } from "@/components/screens/AdminView";
import { BookingDesk } from "./BookingDesk";
import { GradebookDesk } from "./GradebookDesk";
import { DeliveryDesk } from "./DeliveryDesk";
import { AccountSummary, OperationsDesk } from "./OperationsDesk";
import { QueueRow, SupportDesk, type SupportFilter } from "./SupportDesk";
import { bookingKindLabels, bookingStatusLabels, CountCard, dateAt, fieldClass, Freshness, headingClass, label,
  panelClass, queueLabels, Source, useAdminSource } from "./shared";

const sections = [
  { id: "overview", title: ["Обзор", "Overview"], icon: LayoutDashboard },
  { id: "support", title: ["Обращения", "Support"], icon: Ticket },
  { id: "bookings", title: ["Брони и переносы", "Bookings and transfers"], icon: CalendarDays },
  { id: "gradebook", title: ["Расписание и оценки", "Schedule and grades"], icon: BookOpen },
  { id: "delivery", title: ["Доставка", "Delivery"], icon: Send },
  { id: "operations", title: ["Сервисы и аналитика", "Services and analytics"], icon: Activity },
  { id: "accounts", title: ["Аккаунты", "Accounts"], icon: UsersRound },
] as const;
type Section = typeof sections[number]["id"];

export function AdminWorkspace({ lang, actor, newsEditorUrl }: { lang: Language; actor: string; newsEditorUrl?: string }) {
  const ru = lang === "ru";
  const [section, setSection] = useState<Section>("overview");
  const [days, setDays] = useState("1");
  const [version, setVersion] = useState(0);
  const [filter, setFilter] = useState<SupportFilter>({ view: "attention" });
  const [selected, setSelected] = useState<string | null>(null);
  const attention = useAdminSource("view=attention&limit=4", lang, version, readWorkPage);
  const workResult = useAdminSource(days, lang, version, readWorkOverview);
  const bookingResult = useAdminSource(days, lang, version, readBookingOverview);
  const deliveryResult = useAdminSource(days, lang, version, readDeliveryOverview);
  const accountsResult = useAdminSource("", lang, version, readAccounts);
  const account = accountsResult.state === "ready" ? accountsResult.data : null;
  const delivery = deliveryResult.state === "ready" ? deliveryResult.data : null;
  const work = workResult.state === "ready" ? workResult.data : null;
  const booking = bookingResult.state === "ready" ? bookingResult.data : null;
  const reload = () => setVersion((value) => value + 1);
  const openSupport = (next: SupportFilter, id: string | null = null) => {
    setFilter(next);
    setSelected(id);
    setSection("support");
  };

  return <div className="grid gap-5">
    <PageHeader title={ru ? "Панель администратора" : "Administration"}
      subtitle={ru ? "Обращения, решения и состояние портала" : "Support, decisions and portal status"}
      actions={<GlassPill onClick={reload}>{ru ? "Обновить данные" : "Refresh data"}</GlassPill>} />
    <nav aria-label={ru ? "Разделы администрирования" : "Administration sections"} className="flex flex-wrap gap-2">
      {sections.map(({ id, title, icon: Icon }) => <GlassPill key={id} aria-current={section === id ? "page" : undefined}
        className={section === id ? "bg-selected text-accent-text" : ""} onClick={() => setSection(id)}>
        <Icon className="h-4 w-4" aria-hidden="true" />{title[ru ? 0 : 1]}
      </GlassPill>)}
    </nav>
    {(section === "overview" || section === "delivery" || section === "operations") && <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className={headingClass}>{section === "overview" ? (ru ? "Сводка работы" : "Operations summary") :
        section === "delivery" ? (ru ? "Каналы доставки" : "Delivery channels") : (ru ? "Диагностика портала" : "Portal diagnostics")}</h2>
      <label className="flex flex-wrap items-center gap-2 text-sm">{ru ? "Период" : "Period"}
        <select className={fieldClass} value={days} onChange={(event) => setDays(event.target.value)}>
          <option value="1">{ru ? "24 часа" : "24 hours"}</option>
          <option value="7">{ru ? "7 дней" : "7 days"}</option>
          <option value="30">{ru ? "30 дней" : "30 days"}</option>
        </select>
      </label>
    </div>}
    {section === "overview" && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <CountCard title={label(lang, queueLabels, "overdue")} value={work?.overdue ?? null} attention
          open={() => openSupport({ view: "overdue" })} />
        <CountCard title={label(lang, queueLabels, "unassigned")} value={work?.unassigned ?? null}
          open={() => openSupport({ view: "unassigned" })} />
        <CountCard title={ru ? "Заявки на доступ" : "Account access requests"} value={work?.access ?? null}
          open={() => openSupport({ view: "access" })} />
        <CountCard title={ru ? "Брони и переносы к решению" : "Bookings and transfers to review"} value={booking?.pending ?? null}
          open={() => setSection("bookings")} />
        <CountCard title={ru ? "Сбои доставки Telegram" : "Telegram delivery issues"} value={delivery?.failures ?? null} attention
          open={() => setSection("delivery")} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className={panelClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingClass}>{ru ? "Требует внимания" : "Needs attention"}</h3>
            <GlassPill onClick={() => openSupport({ view: "attention" })}>{ru ? "Открыть очередь" : "Open queue"}</GlassPill>
          </div>
          <Source result={workResult} lang={lang} retry={reload}>{(data) => <>
            <Freshness lang={lang} value={data.updatedAt} />
            <Source result={attention} lang={lang} retry={reload}>{(page) => page.items.length
              ? <ul className="grid gap-2">{page.items.map((row) => <li key={row.id}>
                <QueueRow row={row} lang={lang} now={page.updatedAt} selected={false}
                  onOpen={() => openSupport({ view: "attention" }, row.id)} />
              </li>)}</ul>
              : <p className="text-sm text-ink-muted">{ru ? "Срочной работы в очереди нет." : "No requests need attention."}</p>}
            </Source>
            <WorkSummary lang={lang} work={data} open={openSupport} />
          </>}</Source>
        </div>
        <div className={panelClass}>
          <h3 className={headingClass}>{ru ? "Бронирование и переносы" : "Bookings and transfers"}</h3>
          <Source result={bookingResult} lang={lang} retry={reload}>{(data) => <>
            <Freshness lang={lang} value={data.updatedAt} />
            <p className="text-sm text-ink-secondary">
              {ru ? "Самая старая заявка" : "Oldest pending request"} · {dateAt(lang, data.oldestAt)}
              {data.unknownAge > 0 && <span> · {ru ? "Без даты" : "Missing date"} {data.unknownAge}</span>}
            </p>
            <div className="grid gap-2">
              {data.current.length || data.previous.length ? [...data.current, ...data.previous]
                .filter((entry, index, entries) => entries.findIndex((other) => entry.kind === other.kind && entry.status === other.status) === index)
                .map((entry) => <Comparison key={`${entry.kind}-${entry.status}`} lang={lang}
                  title={`${label(lang, bookingKindLabels, entry.kind)} · ${label(lang, bookingStatusLabels, entry.status)}`}
                  current={data.current.find((item) => item.kind === entry.kind && item.status === entry.status)?.count ?? 0}
                  previous={data.previous.find((item) => item.kind === entry.kind && item.status === entry.status)?.count ?? 0} />)
                : <p className="text-sm text-ink-muted">{ru ? "За оба периода решений нет." : "There were no decisions in either period."}</p>}
            </div>
          </>}</Source>
          <div><GlassPill onClick={() => setSection("bookings")}>{ru ? "Открыть брони и переносы" : "Open bookings and transfers"}</GlassPill></div>
        </div>
      </div>
    </>}
    {section === "support" && <SupportDesk lang={lang} actor={actor} filter={filter} setFilter={setFilter} refresh={version} changed={reload} initialSelected={selected} />}
    {section === "bookings" && <BookingDesk lang={lang} refresh={version} changed={reload} />}
    {section === "gradebook" && <GradebookDesk lang={lang} refresh={version} retry={reload} />}
    {section === "delivery" && <DeliveryDesk key={days} lang={lang} days={days} refresh={version} changed={reload}
      links={account?.telegramLinks ?? null} />}
    {section === "operations" && <OperationsDesk lang={lang} days={days} refresh={version} changed={reload}
      newsEditorUrl={newsEditorUrl} />}
    {section === "accounts" && <>
      <Source result={accountsResult} lang={lang} retry={reload}>{(data) => <AccountSummary lang={lang} data={data} />}</Source>
      <AdminView embedded />
    </>}
  </div>;
}

function WorkSummary({ lang, work, open }: { lang: Language; work: WorkOverview; open: (filter: SupportFilter) => void }) {
  const ru = lang === "ru";
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  const hours = (value: number | null) => value === null ? "—" : new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value);
  return <>
    <div className="flex flex-wrap gap-2">
      <GlassPill onClick={() => open({ view: "open" })}>{ru ? "Открыто" : "Open"} · {work.open}</GlassPill>
      <GlassPill onClick={() => open({ view: "awaiting_reply" })}>{ru ? "Без ответа" : "Awaiting reply"} · {work.awaitingReply}</GlassPill>
      {supportServices.filter((service) => work.openByService[service]).map((service) =>
        <GlassPill key={service} onClick={() => open({ view: "open", service })}>
          {serviceName(service, lang)} · {work.openByService[service]}
        </GlassPill>)}
    </div>
    <div className="grid gap-2">
      <Comparison lang={lang} title={ru ? "Поступило" : "Received"} current={work.current.opened} previous={work.previous.opened}
        click={() => open({ view: "all", from: work.from, to: work.updatedAt })} />
      <Comparison lang={lang} title={ru ? "Закрыто" : "Closed"} current={work.current.closed} previous={work.previous.closed} />
      <Comparison lang={lang} title={ru ? "Переоткрыто" : "Reopened"} current={work.current.reopened} previous={work.previous.reopened} />
    </div>
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-ink-muted">{ru ? "Среднее до первого ответа, ч" : "Average hours to first reply"}</dt>
        <dd>{hours(work.current.meanReplyHours)} · {work.current.replied} {ru ? "ответов" : "replies"}</dd></div>
      <div><dt className="text-ink-muted">{ru ? "Среднее до решения, ч" : "Average hours to resolution"}</dt>
        <dd>{hours(work.current.meanResolutionHours)} · {work.current.closed} {ru ? "закрытий" : "closures"}</dd></div>
      <div><dt className="text-ink-muted">{ru ? "Доля переоткрытых после закрытия" : "Reopened after closure"}</dt>
        <dd>{work.current.closedTickets ? percent.format(work.current.reopenedAfterClose / work.current.closedTickets) : "—"}
          {" · "}{work.current.reopenedAfterClose}/{work.current.closedTickets}</dd></div>
    </dl>
    <div className="grid gap-2 border-t border-glass-border pt-3">
      <h4 className="font-semibold">{ru ? "Справка ИИ по обращениям" : "AI guidance for support requests"}</h4>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-ink-secondary">
        <span>{ru ? "Готово" : "Prepared"} · {work.current.aiAnswered}</span>
        <span>{ru ? "Недоступно" : "Unavailable"} · {work.current.aiUnavailable}</span>
        <span>{ru ? "Ждут" : "Waiting"} · {work.waitingForAi}</span>
        <span>{ru ? "Оставлено" : "Kept"} · {work.current.aiKept}</span>
        <span>{ru ? "Отозвано" : "Withdrawn"} · {work.current.aiWithdrawn}</span>
      </div>
    </div>
  </>;
}

function Comparison({ lang, title, current, previous, click }: {
  lang: Language; title: string; current: number; previous: number; click?: () => void;
}) {
  const ru = lang === "ru";
  const max = Math.max(current, previous, 1);
  return <div className="glass-inset grid gap-2 rounded-xl p-3">
    {click ? <button type="button" onClick={click} className="w-fit text-left text-sm font-semibold text-accent-text underline">
      {title}
    </button> : <strong className="text-sm">{title}</strong>}
    <div className="grid grid-cols-2 gap-3 text-xs">
      <div>
        <span>{ru ? "Текущий" : "Current"} · {current}</span>
        <progress aria-label={ru ? "Текущий период" : "Current period"} className="h-2 w-full accent-accent" value={current} max={max} />
      </div>
      <div>
        <span>{ru ? "Предыдущий" : "Previous"} · {previous}</span>
        <progress aria-label={ru ? "Предыдущий период" : "Previous period"} className="h-2 w-full opacity-55 accent-accent" value={previous} max={max} />
      </div>
    </div>
  </div>;
}
