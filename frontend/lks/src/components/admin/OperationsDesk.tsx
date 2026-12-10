"use client";

import { useState, type ReactNode } from "react";
import { readActivity, readContextOverview, readGradesOverview, readHealth, readIntegrationOverview, readLibraryOverview, readLiveOverview,
  readNewsOverview, readScheduleOverview, readTraffic, type AccountOverview, type Activity, type Traffic } from "@/lib/api/admin-observability";
import type { Language } from "@/lib/schemas/portal";
import { dateAt, dateTime, fieldClass, Freshness, headingClass, label, panelClass, Source, useAdminSource } from "./shared";

const operationLabels = {
  gateway: ["Все внешние API-запросы", "All external API requests"],
  login: ["Вход", "Sign-in"],
  session_refresh: ["Обновление сессии", "Session refresh"],
  registration: ["Регистрация", "Registration"],
  recovery: ["Сброс пароля", "Password reset"],
  live_start: ["Старт комнаты", "Room start"],
  live_admission: ["Допуск к занятию", "Class admission"],
  live_connection: ["Запрос медиаподключения", "Media connection request"],
  assistant: ["Вопросы ИИ", "AI questions"],
  grades_import: ["Импорт оценок", "Grade import"],
  access_request: ["Подача заявки на доступ", "Account access submission"],
  news_changes: ["Изменения новостей", "News changes"],
  news_reads: ["Чтение статьи через API", "Article reads via API"],
  schedule_reads: ["Чтение расписания группы", "Group schedule reads"],
  other: ["Другие запросы", "Other requests"],
} as const;

const outcomeLabels = {
  ok: ["Успех", "Success"],
  failure: ["Ошибка сервера", "Server error"],
  throttled: ["Ограничено", "Throttled"],
  rejected: ["Отклонено", "Rejected"],
  with_source: ["Ответ с источником", "Answer with sources"],
  without_source: ["Ответ без источника", "Answer without sources"],
  other: ["Другой статус", "Other status"],
} as const;

const serviceLabels = {
  gateway: ["Шлюз API", "API gateway"],
  sso: ["Вход и аккаунты", "Sign-in and accounts"],
  live: ["Онлайн-занятия", "Live classes"],
  chat: ["Чат занятий", "Class chat"],
  assistant: ["ИИ-помощник", "AI assistant"],
  notifications: ["Уведомления", "Notifications"],
  "academic-directory": ["Учебный справочник", "Academic directory"],
  scheduling: ["Расписание", "Scheduling"],
  planner: ["Планировщик", "Planner"],
  portal: ["Данные портала", "Portal data"],
  routing: ["Кампус", "Campus routing"],
  support: ["Обращения", "Support"],
  news: ["Новости", "News"],
  messenger: ["Переписка", "Messenger"],
  integrations: ["Интеграции", "Integrations"],
  "classroom-reservation": ["Бронирование", "Classroom reservations"],
} as const;

const readiness = {
  ready: ["Готов", "Ready"],
  degraded: ["Часть экземпляров недоступна", "Some instances unavailable"],
  unavailable: ["Недоступен", "Unavailable"],
  unconfigured: ["Не подключён", "Not connected"],
} as const;

const roleLabels = {
  student: ["Студенты", "Students"],
  teacher: ["Преподаватели", "Teachers"],
  admin: ["Администраторы", "Administrators"],
  lead: ["Старосты", "Group leads"],
} as const;

const sectionLabels = {
  portal: ["ЛКС", "Portal"],
  schedule: ["Расписание", "Schedule"],
  calls: ["Звонки", "Calls"],
  assistant: ["ИИ-помощник", "AI assistant"],
  support: ["Обращения", "Support"],
  news: ["Новости", "News"],
} as const;

type Metrics = [string, ReactNode][];

function MetricsList({ items }: { items: Metrics }) {
  return <dl className="grid gap-2 text-sm">{items.map(([name, value]) => <div key={name}
    className="flex items-start justify-between gap-3 border-b border-glass-border pb-2">
    <dt className="text-ink-secondary">{name}</dt><dd className="text-right font-semibold tabular-nums">{value}</dd>
  </div>)}</dl>;
}

export function AccountSummary({ lang, data }: { lang: Language; data: AccountOverview }) {
  const ru = lang === "ru";
  return <article className={panelClass}>
    <h3 className={headingClass}>{ru ? "Состояние аккаунтов" : "Account status"}</h3>
    <Freshness lang={lang} value={data.updatedAt} />
    <MetricsList items={[
      [ru ? "Активные привязки Telegram" : "Active Telegram links", data.telegramLinks],
      ...data.roles.map((row): Metrics[number] => [label(lang, roleLabels, row.role),
        `${row.count} · ${ru ? "отключено" : "disabled"} ${row.disabled} · ${ru ? "без подтверждения" : "unverified"} ${row.unverified}`]),
    ]} />
    {!data.emailVerification && <p className="text-xs text-ink-muted">
      {ru ? "Подтверждение почты в этом окружении выключено." : "Email verification is disabled in this environment."}
    </p>}
  </article>;
}

export function OperationsDesk({ lang, days, refresh, changed, newsEditorUrl }: {
  lang: Language; days: string; refresh: number; changed: () => void; newsEditorUrl?: string;
}) {
  const ru = lang === "ru";
  const traffic = useAdminSource(days, lang, refresh, readTraffic);
  const health = useAdminSource("", lang, refresh, readHealth);
  const activity = useAdminSource("", lang, refresh, readActivity);
  const live = useAdminSource(days, lang, refresh, readLiveOverview);
  const news = useAdminSource(days, lang, refresh, readNewsOverview);
  const grades = useAdminSource(days, lang, refresh, readGradesOverview);
  const schedule = useAdminSource("", lang, refresh, readScheduleOverview);
  const library = useAdminSource("", lang, refresh, readLibraryOverview);
  const context = useAdminSource("", lang, refresh, readContextOverview);
  const integrations = useAdminSource("", lang, refresh, readIntegrationOverview);

  return <section className="grid gap-4">
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Готовность сервисов" : "Service readiness"}</h2>
        <Source result={health} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.items.map((row) => <li key={row.service} className="glass-inset grid min-w-0 gap-1 rounded-xl p-3 text-xs">
              <strong className="text-sm">{label(lang, serviceLabels, row.service)}</strong>
              <span className={row.state === "unavailable" || row.state === "degraded" ? "text-danger" : "text-ink-secondary"}>
                {label(lang, readiness, row.state)}
              </span>
              {(row.status !== null || row.ms !== null) && <span className="text-ink-muted">
                {row.status !== null && `HTTP ${row.status}`}{row.ms !== null && ` · ${row.ms} ${ru ? "мс" : "ms"}`}
              </span>}
            </li>)}
          </ul>
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Попытки и ошибки" : "Attempts and failures"}</h2>
        <Source result={traffic} lang={lang} retry={changed}>{(data) => <TrafficReport data={data} lang={lang} />}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Онлайн-занятия" : "Live classes"}</h2>
        <Source result={live} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Активные комнаты" : "Active rooms", data.active],
            [ru ? "Начато за текущий период" : "Started this period", data.started],
            [ru ? "Начато за предыдущий период" : "Started last period", data.previousStarted],
          ]} />
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Новости" : "News"}</h2>
        <Source result={news} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Черновики" : "Drafts", data.drafts],
            [ru ? "Доступно сейчас" : "Currently published", data.published],
            [ru ? "Опубликовано за текущий период" : "Published this period", data.current],
            [ru ? "Опубликовано за предыдущий период" : "Published last period", data.previous],
          ]} />
        </>}</Source>
        {newsEditorUrl && <div><a className="btn-glass-pill" href={newsEditorUrl}>{ru ? "Открыть редактор новостей" : "Open news editor"}</a></div>}
      </article>
    </div>
    <article className={panelClass}>
      <h2 className={headingClass}>{ru ? "Использование портала" : "Portal usage"}</h2>
      <Source result={activity} lang={lang} retry={changed}>{(data) => <ActivityReport data={data} lang={lang} />}</Source>
    </article>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Данные расписания" : "Schedule data"}</h2>
        <Source result={schedule} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Действующие занятия" : "Scheduled classes", data.scheduled],
            [ru ? "Последнее изменение" : "Last change", dateAt(lang, data.lastChange)],
            [ru ? "Последний импорт каталога" : "Last schedule catalog import", dateAt(lang, data.lastImportAt)],
            [ru ? "События к отправке" : "Events to publish", data.pending],
            [ru ? "Старейшее событие" : "Oldest pending event", dateAt(lang, data.oldestPendingAt)],
          ]} />
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Импорт оценок" : "Grade imports"}</h2>
        <Source result={grades} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[[ru ? "Последняя принятая ведомость" : "Last accepted import", dateAt(lang, data.lastImportAt)]]} />
          {!data.rows.length && <p className="text-sm text-ink-muted">{ru ? "Импортов за оба периода нет." : "No imports in either period."}</p>}
          {data.rows.map((row) => <div key={String(row.previous)} className="glass-inset grid gap-2 rounded-xl p-3">
            <h3 className="font-semibold">{row.previous ? (ru ? "Предыдущий период" : "Previous period") : (ru ? "Текущий период" : "Current period")}</h3>
            <MetricsList items={[
              [ru ? "Файлов" : "Files", row.files],
              [ru ? "Строк добавлено" : "Rows added", row.created],
              [ru ? "Строк обновлено" : "Rows updated", row.updated],
              [ru ? "Строк без изменений" : "Rows unchanged", row.unchanged],
            ]} />
          </div>)}
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Каталог НТБ" : "Library catalog"}</h2>
        <Source result={library} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Активные карточки" : "Active records", data.active],
            [ru ? "Отозвано / отклонено" : "Withdrawn / rejected", `${data.withdrawn} / ${data.rejected}`],
            [ru ? "Последняя новая карточка" : "Last new record", dateAt(lang, data.lastImportedAt)],
            [ru ? "Ожидает публикации" : "Waiting to publish", data.pending],
            [ru ? "Старейшая запись в очереди" : "Oldest pending record", dateAt(lang, data.oldestPendingAt)],
          ]} />
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Данные для ИИ" : "AI data freshness"}</h2>
        <Source result={context} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Последнее событие" : "Latest event", dateAt(lang, data.lastEventAt)],
            [ru ? "В очереди индексации" : "Indexing queue", data.pending],
            [ru ? "Повторяются" : "Retrying", data.retrying],
            [ru ? "Отклонения к разбору" : "Unresolved rejections", data.rejected],
            [ru ? "Старейшее задание" : "Oldest indexing job", dateAt(lang, data.oldestPendingAt)],
          ]} />
        </>}</Source>
      </article>
      <article className={panelClass}>
        <h2 className={headingClass}>{ru ? "Интеграции календарей" : "Calendar integrations"}</h2>
        <Source result={integrations} lang={lang} retry={changed}>{(data) => <>
          <Freshness lang={lang} value={data.updatedAt} />
          <MetricsList items={[
            [ru ? "Последняя успешная синхронизация" : "Last successful sync", dateAt(lang, data.lastSuccessfulAt)],
            [ru ? "Активные задания" : "Active jobs", data.pending],
            [ru ? "Ожидают повтора" : "Waiting to retry", data.retrying],
            [ru ? "Старейшее задание" : "Oldest active job", dateAt(lang, data.oldestPendingAt)],
            [ru ? "Нерешённые конфликты" : "Unresolved conflicts", data.unresolved],
          ]} />
          {data.failures.length > 0 && <details className="glass-inset rounded-xl p-3">
            <summary className="cursor-pointer font-semibold">{ru ? "Окончательные ошибки за сутки" : "Terminal failures in the last 24 hours"}</summary>
            <ul className="mt-2 grid gap-2 text-sm">{data.failures.map((entry) => <li key={entry.code}>
              <code>{entry.code}</code> · {entry.count}
            </li>)}</ul>
          </details>}
        </>}</Source>
      </article>
    </div>
  </section>;
}

function TrafficReport({ data, lang }: { data: Traffic; lang: Language }) {
  const ru = lang === "ru";
  const [operation, setOperation] = useState("gateway");
  const current = data.current.filter((item) => item.operation === operation);
  const previous = data.previous.filter((item) => item.operation === operation);
  const outcomes = Array.from(new Set([...current, ...previous].map((item) => item.outcome)));
  const total = current.reduce((sum, item) => sum + item.count, 0);
  const failed = current.find((item) => item.outcome === "failure")?.count ?? 0;
  const accepted = current.filter((item) => ["ok", "with_source", "without_source"].includes(item.outcome))
    .reduce((sum, item) => sum + item.count, 0);
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  const errors = data.lastFailures.filter((item) => operation === "gateway" || item.operation === operation);

  return <>
    <Freshness lang={lang} value={data.updatedAt} />
    {Date.parse(data.coverageFrom) > Date.parse(data.previousFrom) && <p className="text-xs text-ink-muted">
      {ru ? "Данные этого экземпляра собираются с" : "This gateway has collected data since"} {dateTime(lang, data.coverageFrom)}
    </p>}
    <label className="grid gap-1 text-sm">{ru ? "Операция" : "Operation"}
      <select className={fieldClass} value={operation} onChange={(event) => setOperation(event.target.value)}>
        {Object.keys(operationLabels).map((key) => <option key={key} value={key}>{label(lang, operationLabels, key)}</option>)}
      </select>
    </label>
    <MetricsList items={[
      [ru ? "Попыток за текущий период" : "Attempts this period", total],
      [ru ? "Доля успешных ответов" : "Success rate", total ? `${percent.format(accepted / total)} (${accepted}/${total})` : "—"],
      [ru ? "Доля ответов 5xx" : "5xx rate", total ? `${percent.format(failed / total)} (${failed}/${total})` : "—"],
    ]} />
    {outcomes.length > 0 && <div className="overflow-x-auto">
      <table className="w-full text-left text-xs sm:text-sm">
        <thead className="text-ink-muted"><tr>
          <th scope="col" className="pr-2">{ru ? "Исход" : "Outcome"}</th>
          <th scope="col" className="pr-2">{ru ? "Текущий" : "Current"}</th>
          <th scope="col" className="pr-2">{ru ? "Предыдущий" : "Previous"}</th>
          <th scope="col">p95, {ru ? "мс" : "ms"}</th>
        </tr></thead>
        <tbody>{outcomes.map((outcome) => {
          const now = current.find((item) => item.outcome === outcome);
          return <tr key={outcome} className="border-t border-glass-border">
            <th scope="row" className="py-2 pr-2 font-medium">{label(lang, outcomeLabels, outcome)}</th>
            <td>{now?.count ?? 0}</td>
            <td>{previous.find((item) => item.outcome === outcome)?.count ?? 0}</td>
            <td>{now?.p95UpperMs != null ? `≤ ${now.p95UpperMs}` : "—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {errors.length > 0 && <details className="glass-inset rounded-xl p-3">
      <summary className="cursor-pointer font-semibold">{ru ? "Последние ошибки" : "Latest errors"}</summary>
      <ul className="mt-2 grid gap-2 text-xs">
        {errors.map((item) => <li key={item.operation}>
          {label(lang, operationLabels, item.operation)} · HTTP {item.status} · {dateTime(lang, item.at)}
          <code className="block wrap-anywhere text-ink-muted">{item.requestId}</code>
        </li>)}
      </ul>
    </details>}
  </>;
}

function ActivityReport({ data, lang }: { data: Activity; lang: Language }) {
  const ru = lang === "ru";
  const [window, setWindow] = useState("week");
  const [role, setRole] = useState("");
  const rows = (window === "week" ? data.week : data.month).filter((row) => !role || row.role === role);
  return <>
    <Freshness lang={lang} value={data.updatedAt} />
    <p className="text-xs text-ink-muted">
      {ru ? "Открытия разделов по уникальным аккаунтам. Данные этого экземпляра доступны с" :
        "Unique accounts opening sections. This gateway has collected data since"} {dateTime(lang, data.coverageFrom)}.
      {data.limited && (ru ? " Достигнут предел сбора." : " The collection limit was reached.")}
    </p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">{ru ? "Период активности" : "Activity period"}
        <select value={window} onChange={(event) => setWindow(event.target.value)} className={fieldClass}>
          <option value="week">{ru ? "7 дней" : "7 days"}</option>
          <option value="month">{ru ? "30 дней" : "30 days"}</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">{ru ? "Роль" : "Role"}
        <select value={role} onChange={(event) => setRole(event.target.value)} className={fieldClass}>
          <option value="">{ru ? "Все роли" : "All roles"}</option>
          {Object.keys(roleLabels).map((key) => <option key={key} value={key}>{label(lang, roleLabels, key)}</option>)}
        </select>
      </label>
    </div>
    {rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="text-ink-muted"><tr>
        <th scope="col" className="pr-2">{ru ? "Роль" : "Role"}</th><th scope="col" className="pr-2">{ru ? "Раздел" : "Section"}</th>
        <th scope="col" className="pr-2">{ru ? "Текущий" : "Current"}</th><th scope="col">{ru ? "Предыдущий" : "Previous"}</th>
      </tr></thead>
      <tbody>{rows.map((row) => <tr key={`${row.role}-${row.section}`} className="border-t border-glass-border">
        <th scope="row" className="py-2 pr-2 font-medium">{label(lang, roleLabels, row.role)}</th>
        <td>{label(lang, sectionLabels, row.section)}</td><td>{row.current}</td><td>{row.previous}</td>
      </tr>)}</tbody>
    </table></div> : <p className="text-sm text-ink-muted">{ru ? "Открытия разделов ещё не зарегистрированы." : "No section visits have been recorded."}</p>}
  </>;
}
