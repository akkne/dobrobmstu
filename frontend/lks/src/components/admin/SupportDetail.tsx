"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { readWorkThread, supportPriorities, writeWorkThread, type WorkAction, type WorkThread } from "@/lib/api/admin";
import { PortalApiError } from "@/lib/api/client";
import { serviceName, supportServices } from "@/lib/api/support";
import type { Language } from "@/lib/schemas/portal";
import { dateAt, dateTime, ErrorBlock, fieldClass, headingClass, label, panelClass, priorityLabels,
  Source, useAdminSource, workStatusLabels } from "./shared";

const eventLabels = {
  assign: ["Исполнитель изменён", "Assignee changed"],
  transfer: ["Обращение передано", "Request transferred"],
  classify: ["Классификация изменена", "Classification updated"],
  link: ["Связь изменена", "Related request updated"],
  reply: ["Ответ службы", "Staff reply"],
  clarify: ["Запрошено уточнение", "Clarification requested"],
  requester_reply: ["Ответ заявителя", "Requester replied"],
  external_reply: ["Отправка письма зарегистрирована", "Email recorded as sent"],
  note: ["Внутренняя заметка", "Internal note"],
  close: ["Обращение закрыто", "Request closed"],
  reopen: ["Сотрудник переоткрыл", "Staff reopened"],
  resolved: ["Заявитель подтвердил решение", "Requester confirmed resolution"],
  unresolved: ["Заявитель переоткрыл", "Requester reopened"],
} as const;

export function SupportDetail({ id, lang, actor, changed, close, open }: {
  id: string; lang: Language; actor: string; changed: () => void; close: () => void; open: (id: string) => void;
}) {
  const ru = lang === "ru";
  const [refresh, setRefresh] = useState(0);
  const [local, setLocal] = useState<WorkThread | null>(null);
  const [issue, setIssue] = useState<{ error: unknown } | null>(null);
  const [working, setWorking] = useState(false);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"reply" | "clarify" | "note" | "external_reply">("reply");
  const [notice, setNotice] = useState(false);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  const operation = useRef<AbortController | null>(null);
  const source = useAdminSource(id, lang, refresh, readWorkThread);
  const received = source.state === "ready" ? source.data : null;
  const thread = local && (!received || local.ticket.revision >= received.ticket.revision) ? local : received;

  useEffect(() => () => operation.current?.abort(), []);

  function reload() {
    setIssue(null);
    setLocal(null);
    setRefresh((value) => value + 1);
  }

  async function send(action: WorkAction, clearMessage = false) {
    if (!thread || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const revision = thread.ticket.revision;
    const fingerprint = JSON.stringify({ revision, action });
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: crypto.randomUUID() };
    setWorking(true);
    setIssue(null);
    setNotice(false);
    try {
      const updated = await writeWorkThread(id, revision, action, pending.current.key, lang, controller.signal);
      if (controller.signal.aborted) return;
      pending.current = null;
      setLocal(updated);
      if (clearMessage) setText("");
      setNotice(true);
      changed();
    } catch (error) {
      if (controller.signal.aborted) return;
      setIssue({ error });
      if (error instanceof PortalApiError && error.status === 409) {
        setLocal(null);
        setRefresh((value) => value + 1);
      }
    } finally {
      if (!controller.signal.aborted) setWorking(false);
      operation.current = null;
    }
  }

  async function earlier() {
    if (!thread?.beforeRevision || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setWorking(true);
    setIssue(null);
    try {
      const page = await readWorkThread(id, lang, controller.signal, thread.beforeRevision);
      if (!controller.signal.aborted) setLocal({
        ...thread, history: [...page.history, ...thread.history], beforeRevision: page.beforeRevision,
      });
    } catch (error) {
      if (!controller.signal.aborted) setIssue({ error });
    } finally {
      if (!controller.signal.aborted) setWorking(false);
      operation.current = null;
    }
  }

  const ticket = thread?.ticket;
  const mailto = ticket?.contactEmail ? `mailto:${encodeURIComponent(ticket.contactEmail)}?subject=${encodeURIComponent(`Burmalstu #${id}`)}&body=${encodeURIComponent(text.trim())}` : null;
  const closed = ticket?.status === "closed";
  const mode = closed ? "note" : kind === "reply" && mailto ? "external_reply" : kind;
  const relatedId = ticket?.relatedTicketId;
  const modes = closed ? ["note"] as const : mailto
    ? ["external_reply", "note"] as const : ["reply", "clarify", "note"] as const;
  const actionLabels = {
    reply: ["Ответить заявителю", "Reply to requester"],
    clarify: ["Запросить уточнение", "Request clarification"],
    note: ["Добавить внутреннюю заметку", "Add internal note"],
    external_reply: ["Зарегистрировать отправленное письмо", "Record sent email"],
  } as const;

  function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("assignee") ?? "").trim();
    void send({ action: "assign", assigneeId: value || null });
  }

  function handleClassify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const priority = supportPriorities.find((value) => value === form.get("priority"));
    if (priority) void send({
      action: "classify", priority, topic: String(form.get("topic") ?? ""), building: String(form.get("building") ?? ""),
    });
  }

  return <article className={panelClass} aria-labelledby="admin-ticket-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="admin-ticket-title" className={headingClass}>{ru ? "Карточка обращения" : "Support request details"}</h3>
      <div className="flex flex-wrap gap-2">
        <GlassPill disabled={working} onClick={reload}>{ru ? "Обновить" : "Refresh"}</GlassPill>
        <GlassPill onClick={close}>{ru ? "Закрыть карточку" : "Close details"}</GlassPill>
      </div>
    </div>
    {issue && <ErrorBlock error={issue.error} lang={lang} />}
    {notice && <p role="status" className="text-sm text-success">{ru ? "Изменение сохранено." : "Change saved."}</p>}
    {!thread || !ticket ? <Source lang={lang} result={source} retry={reload}>{() => null}</Source> : <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-selected px-3 py-1 text-accent-text">{label(lang, workStatusLabels, ticket.status)}</span>
          <span>{serviceName(ticket.service, lang)} · {label(lang, priorityLabels, ticket.priority)}</span>
        </div>
        <code className="wrap-anywhere text-xs text-ink-muted">{id}</code>
        <p className="whitespace-pre-wrap wrap-anywhere font-medium">{ticket.description}</p>
        <p className="wrap-anywhere text-sm text-ink-secondary">{ticket.location ?? ticket.contactEmail}</p>
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          {[
            [ru ? "Поступило" : "Received", ticket.openedAt],
            [ru ? "Ответить до" : "Reply due", ticket.replyDueAt],
            [ru ? "Решить до" : "Resolution due", ticket.resolutionDueAt],
            [ru ? "Первый ответ" : "First reply", ticket.firstReplyAt],
            [ru ? "Закрыто" : "Closed", ticket.closedAt],
          ].map(([title, value]) => <div key={title}>
            <dt className="text-ink-muted">{title}</dt><dd>{dateAt(lang, value)}</dd>
          </div>)}
          <div><dt className="text-ink-muted">{ru ? "Переоткрытий" : "Reopenings"}</dt><dd>{ticket.reopenCount}</dd></div>
        </dl>
      </div>
      <div className="flex flex-wrap gap-2">
        {!closed && <GlassPill disabled={working || ticket.assigneeId === actor} onClick={() => void send({ action: "assign", assigneeId: actor })}>
          {ru ? "Взять в работу" : "Assign to me"}
        </GlassPill>}
        <GlassPill disabled={working} onClick={() => void send({ action: closed ? "reopen" : "close" })}>
          {closed ? (ru ? "Переоткрыть" : "Reopen request") : (ru ? "Закрыть обращение" : "Close request")}
        </GlassPill>
      </div>
      <details className="glass-inset rounded-xl p-3">
        <summary className="cursor-pointer font-semibold">{ru ? "Назначение, классификация и связи" : "Assignment, classification and links"}</summary>
        <div className="mt-3 grid gap-3">
          {!closed && <>
            <form key={ticket.assigneeId ?? "none"} onSubmit={handleAssign} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid gap-1 text-sm">{ru ? "UUID исполнителя" : "Assignee UUID"}
                <input name="assignee" className={fieldClass} defaultValue={ticket.assigneeId ?? ""} maxLength={36}
                  placeholder={ru ? "Пусто — снять назначение" : "Blank to unassign"} />
              </label>
              <GlassPill disabled={working} type="submit">{ru ? "Назначить" : "Assign"}</GlassPill>
            </form>
            <form key={ticket.service} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get("service");
              const service = supportServices.find((key) => key === value && key !== ticket.service);
              if (service) void send({ action: "transfer", service });
            }}>
              <label className="grid gap-1 text-sm">{ru ? "Передать в службу" : "Transfer to service"}
                <select name="service" className={fieldClass} defaultValue="" required>
                  <option value="">{ru ? "Выберите службу" : "Select service"}</option>
                  {supportServices.filter((service) => service !== ticket.service).map((service) =>
                    <option key={service} value={service}>{serviceName(service, lang)}</option>)}
                </select>
              </label>
              <GlassPill disabled={working} type="submit">{ru ? "Передать" : "Transfer"}</GlassPill>
            </form>
          </>}
          <form key={[ticket.priority, ticket.topic, ticket.building].join("|")} onSubmit={handleClassify}
            className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{ru ? "Приоритет" : "Priority"}
              <select name="priority" className={fieldClass} defaultValue={ticket.priority}>
                {supportPriorities.map((key) => <option key={key} value={key}>{label(lang, priorityLabels, key)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">{ru ? "Тема" : "Topic"}
              <input name="topic" className={fieldClass} defaultValue={ticket.topic ?? ""} maxLength={80} />
            </label>
            <label className="grid gap-1 text-sm">{ru ? "Корпус" : "Building"}
              <input name="building" className={fieldClass} defaultValue={ticket.building ?? ""} maxLength={120} />
            </label>
            <div className="self-end"><GlassPill disabled={working} type="submit">
              {ru ? "Сохранить классификацию" : "Save classification"}</GlassPill></div>
          </form>
          <form key={ticket.relatedTicketId ?? "unlinked"} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              const related = String(new FormData(event.currentTarget).get("related") ?? "").trim();
              void send({ action: "link", relatedTicketId: related || null });
            }}>
            <label className="grid gap-1 text-sm">{ru ? "UUID связанного обращения" : "Related request UUID"}
              <input name="related" className={fieldClass} defaultValue={ticket.relatedTicketId ?? ""} maxLength={36} />
            </label>
            <GlassPill disabled={working} type="submit">{ru ? "Сохранить связь" : "Save link"}</GlassPill>
          </form>
          {relatedId && <div>
            <GlassPill onClick={() => open(relatedId)}>{ru ? "Открыть связанное обращение" : "Open related request"}</GlassPill>
          </div>}
        </div>
      </details>
      <section className="grid gap-2" aria-label={ru ? "История действий" : "Activity history"}>
        <h4 className="font-semibold">{ru ? "История действий" : "Activity history"}</h4>
        {thread.beforeRevision && <div><GlassPill disabled={working} onClick={() => void earlier()}>
          {ru ? "Предыдущие события" : "Earlier activity"}
        </GlassPill></div>}
        {thread.history.length ? <ol className="grid gap-2">
          {thread.history.map((item) => <li key={item.revision} className="glass-inset grid gap-1 rounded-xl p-3">
            <div className="flex flex-wrap justify-between gap-1 text-xs">
              <strong>{label(lang, eventLabels, item.action)}</strong>
              <time dateTime={item.createdAt} className="text-ink-muted">{dateTime(lang, item.createdAt)}</time>
            </div>
            {item.actorId && <code className="wrap-anywhere text-xs text-ink-muted">{item.actorId}</code>}
            {item.text && <p className="whitespace-pre-wrap wrap-anywhere text-sm">{item.text}</p>}
          </li>)}
        </ol> : <p className="text-sm text-ink-muted">{ru ? "Действий пока нет." : "No activity yet."}</p>}
      </section>
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) void send({ action: mode, text: text.trim() }, true);
      }}>
        <label className="grid gap-1 text-sm">{ru ? "Действие с сообщением" : "Message action"}
          <select value={mode} className={fieldClass} disabled={working}
            onChange={(event) => {
              const next = Object.keys(actionLabels).find((key) => key === event.target.value);
              if (next === "reply" || next === "clarify" || next === "note" || next === "external_reply") setKind(next);
            }}>
            {modes.map((value) => <option key={value} value={value}>{label(lang, actionLabels, value)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">{ru ? "Текст сообщения" : "Message"}
          <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={1500} required disabled={working}
            className={fieldClass} rows={3} />
        </label>
        {mode === "external_reply" && mailto && <div>
          <p className="mb-2 text-xs text-ink-secondary">{ru ? "Отправьте письмо в почтовой программе, затем зарегистрируйте отправку." :
            "Send the email in your mail app, then record it as sent."}</p>
          <a className="btn-glass-pill" href={mailto}>{ru ? "Открыть почтовую программу" : "Open mail app"}</a>
        </div>}
        <div><PrimaryPill type="submit" disabled={!text.trim()} loading={working}>{label(lang, actionLabels, mode)}</PrimaryPill></div>
      </form>
    </>}
  </article>;
}
