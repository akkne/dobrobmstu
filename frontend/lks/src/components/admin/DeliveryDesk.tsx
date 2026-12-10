"use client";

import { useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { StateBlock } from "@/components/ui/StateBlock";
import { readDeliveryIssues, readDeliveryOverview, type DeliveryOverview } from "@/lib/api/admin-observability";
import type { Language } from "@/lib/schemas/portal";
import { dateAt, dateTime, fieldClass, Freshness, headingClass, label, panelClass, Source, useAdminSource } from "./shared";

const states = {
  pending: ["Ожидает", "Pending"],
  queued: ["В очереди", "Queued"],
  sending: ["Отправляется", "Sending"],
  sent: ["Принято Telegram", "Accepted by Telegram"],
  accepted: ["Принято push-провайдером", "Accepted by push provider"],
  delivered: ["Есть квитанция", "Receipt confirmed"],
  claimed: ["Взято в отправку", "Claimed"],
  rejected: ["Отклонено", "Rejected"],
  expired: ["Истёк срок", "Expired"],
  unlinked: ["Нет привязки", "Unlinked"],
  muted: ["Отключено в настройках", "Muted"],
  obsolete: ["Устарело", "Obsolete"],
  unregistered: ["Устройство отключено", "Device unregistered"],
  failed: ["Ошибка", "Failed"],
  unknown: ["Исход неизвестен", "Outcome unknown"],
  throttled: ["Провайдер ограничил отправку", "Provider throttled delivery"],
} as const;

const types = {
  classStart: ["Начало занятия", "Class reminder"],
  scheduleChange: ["Изменение расписания", "Schedule change"],
  digest: ["Дайджест", "Digest"],
  grades: ["Оценки", "Grades"],
  event: ["Событие", "Event"],
  deadline: ["Срок сдачи", "Deadline"],
} as const;

export function DeliveryDesk({ lang, days, refresh, changed, links }: {
  lang: Language; days: string; refresh: number; changed: () => void; links: number | null;
}) {
  const ru = lang === "ru";
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState("");
  const overview = useAdminSource(days, lang, refresh, readDeliveryOverview);
  const query = new URLSearchParams({ days, offset: String(offset) });
  if (state) query.set("state", state);
  const issues = useAdminSource(query.toString(), lang, refresh, readDeliveryIssues);
  return <section className="grid gap-4">
    <article className={panelClass}>
      <h2 className={headingClass}>{ru ? "Доставка уведомлений" : "Notification delivery"}</h2>
      <Source result={overview} lang={lang} retry={changed}>{(data) => <>
        <Freshness lang={lang} value={data.updatedAt} />
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div><dt className="text-sm text-ink-muted">{ru ? "Привязки Telegram" : "Telegram links"}</dt><dd className="text-2xl font-semibold">{links ?? "—"}</dd></div>
          <div><dt className="text-sm text-ink-muted">{ru ? "В очереди Telegram" : "Telegram queued"}</dt><dd className="text-2xl font-semibold">{data.pending}</dd></div>
          <div><dt className="text-sm text-ink-muted">{ru ? "Проблемные задания" : "Delivery issues"}</dt><dd className="text-2xl font-semibold">{data.failures}</dd></div>
          <div><dt className="text-sm text-ink-muted">{ru ? "Старейший срок в очереди" : "Oldest due in queue"}</dt><dd className="text-sm font-semibold">{dateAt(lang, data.oldestDueAt)}</dd></div>
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          {data.timing.map((item) => <p key={String(item.previous)} className="text-sm text-ink-secondary">
            {item.previous ? (ru ? "Предыдущий период" : "Previous period") : (ru ? "Текущий период" : "Current period")}
            {" · "}{ru ? "Средняя задержка" : "Mean delay"} {Math.round(item.meanSeconds)} {ru ? "с" : "s"} · {item.count} {ru ? "замеров" : "samples"}
          </p>)}
        </div>
        <DeliveryOutcomes data={data} lang={lang} />
      </>}</Source>
    </article>
    <article className={panelClass}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className={headingClass}>{ru ? "Проблемные задания Telegram" : "Telegram delivery issues"}</h3>
        <label className="grid gap-1 text-sm">{ru ? "Причина" : "Reason"}
          <select className={fieldClass} value={state} onChange={(event) => {
            setState(event.target.value);
            setOffset(0);
          }}>
            <option value="">{ru ? "Все причины" : "All reasons"}</option>
            {(["rejected", "expired", "unlinked"] as const).map((key) => <option key={key} value={key}>{label(lang, states, key)}</option>)}
          </select>
        </label>
      </div>
      <Source result={issues} lang={lang} retry={changed}>{(data) => <>
        <Freshness lang={lang} value={data.updatedAt} />
        {data.items.length ? <ul className="grid gap-2">
          {data.items.map((row) => <li key={row.noticeId} className="glass-inset grid gap-1 rounded-xl p-3 text-sm sm:grid-cols-2">
            <div className="min-w-0"><strong>{label(lang, types, row.type)} · {label(lang, states, row.state)}</strong>
              <code className="block wrap-anywhere text-xs text-ink-muted">{row.noticeId}</code>
            </div>
            <div className="text-ink-secondary">
              {ru ? "К сроку" : "Due"} {dateTime(lang, row.dueAt)} · {ru ? "Попыток" : "Attempts"} {row.attempts}
            </div>
          </li>)}
        </ul> : <StateBlock variant="empty" message={ru ? "Проблемных заданий за этот период нет." : "No delivery issues in this period."} />}
        {(offset > 0 || data.nextOffset !== null) && <div className="flex flex-wrap gap-2">
          <GlassPill disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>{ru ? "Назад" : "Previous page"}</GlassPill>
          <GlassPill disabled={data.nextOffset === null} onClick={() => setOffset(data.nextOffset ?? 0)}>{ru ? "Далее" : "Next page"}</GlassPill>
        </div>}
      </>}</Source>
    </article>
  </section>;
}

function DeliveryOutcomes({ data, lang }: { data: DeliveryOverview; lang: Language }) {
  const ru = lang === "ru";
  const channels = [{ channel: "Telegram", rows: data.telegram }, { channel: "Push", rows: data.push }];
  return <div className="grid gap-3 lg:grid-cols-2">
    {channels.map(({ channel, rows }) => <section key={channel} className="glass-inset grid gap-2 rounded-xl p-3">
      <h3 className="font-semibold">{channel}</h3>
      {rows.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-ink-muted"><tr>
            <th scope="col" className="pr-3">{ru ? "Исход и тип" : "Outcome and type"}</th>
            <th scope="col" className="pr-3">{ru ? "Период" : "Period"}</th>
            <th scope="col">{ru ? "Задания" : "Jobs"}</th>
          </tr></thead>
          <tbody>{rows.map((row) => <tr key={`${row.type}-${row.state}-${row.previous}`} className="border-t border-glass-border">
            <th scope="row" className="py-2 pr-3 font-medium">{label(lang, states, row.state)}
              <span className="block text-xs text-ink-muted">{label(lang, types, row.type)}</span>
            </th>
            <td className="pr-3">{row.previous ? (ru ? "Пред." : "Previous") : (ru ? "Тек." : "Current")}</td>
            <td>{row.count}{"attempts" in row && typeof row.attempts === "number" &&
              <span className="block text-xs text-ink-muted">{ru ? "Попыток" : "Attempts"} · {row.attempts}</span>}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="text-sm text-ink-muted">{ru ? "Заданий за оба периода нет." : "No jobs in either period."}</p>}
    </section>)}
  </div>;
}
