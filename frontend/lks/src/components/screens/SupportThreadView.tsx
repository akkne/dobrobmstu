"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import {
  changeSupportThread,
  readSupportThread,
  supportError,
  type SupportThread,
  type ThreadAction,
} from "@/lib/api/support";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const statusNames = {
  new: ["В очереди", "Queued"],
  in_progress: ["В работе", "In progress"],
  waiting_requester: ["Нужно уточнение", "Waiting for your reply"],
  closed: ["Закрыто", "Closed"],
} as const;

const eventNames = {
  reply: ["Ответ службы", "Support reply"],
  clarify: ["Уточнение от службы", "Support requested clarification"],
  requester_reply: ["Ваш ответ", "Your reply"],
  close: ["Обращение закрыто", "Request closed"],
  reopen: ["Служба переоткрыла обращение", "Support reopened the request"],
  resolved: ["Вы подтвердили решение", "You confirmed the resolution"],
  unresolved: ["Вы переоткрыли обращение", "You reopened the request"],
} as const;

type PendingCommand = { key: string; revision: number; action: ThreadAction; text?: string };

export function SupportThreadView({ id, lang }: { id: string; lang: Language }) {
  const [shown, setShown] = useState(false);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [error, setError] = useState<{ cause: unknown } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState("");
  const [refresh, setRefresh] = useState(0);
  const command = useRef<PendingCommand | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!shown) return;
    const controller = new AbortController();
    void readSupportThread(id, lang, undefined, controller.signal).then((value) => {
      if (!controller.signal.aborted) setThread((current) =>
        current && current.ticket.revision > value.ticket.revision ? current : value);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError({ cause });
    });
    return () => controller.abort();
  }, [id, lang, refresh, shown]);

  useEffect(() => () => request.current?.abort(), []);

  async function older() {
    if (!thread?.beforeRevision || loading || saving) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const earlier = await readSupportThread(id, lang, thread.beforeRevision, controller.signal);
      if (!controller.signal.aborted) {
        setThread((current) => current && {
          ...current,
          history: [...earlier.history, ...current.history],
          beforeRevision: earlier.beforeRevision,
        });
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError({ cause });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function act(action: ThreadAction) {
    if (!thread || saving || loading) return;
    const revision = thread.ticket.revision;
    const message = action === "requester_reply" ? text.trim() : undefined;
    if (action === "requester_reply" && !message) return;
    if (command.current?.revision !== revision || command.current?.action !== action || command.current?.text !== message) {
      command.current = { key: crypto.randomUUID(), revision, action, text: message };
    }
    const { key, ...body } = command.current;
    setSaving(true);
    setError(null);
    try {
      setThread(await changeSupportThread(id, lang, key, body));
      if (message) setText("");
      command.current = null;
    } catch (cause) {
      setError({ cause });
      if (cause instanceof PortalApiError && cause.status === 409) setRefresh((value) => value + 1);
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void act("requester_reply");
  }

  const formatter = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });

  return <section className="grid gap-3">
    <div className="flex flex-wrap gap-2">
      <GlassPill aria-expanded={shown} onClick={() => {
        if (!shown) setError(null);
        setShown(!shown);
      }}>
        {shown ? tr(lang, "Скрыть переписку", "Hide conversation") : tr(lang, "Статус и переписка", "Status and conversation")}
      </GlassPill>
      {shown && thread && <GlassPill disabled={saving || loading} onClick={() => {
        setError(null);
        setRefresh((value) => value + 1);
      }}>{tr(lang, "Обновить", "Refresh")}</GlassPill>}
    </div>
    {shown && error && <div className="flex flex-wrap items-center gap-2">
      <p className="text-danger" role="alert">{supportError(error.cause, lang)}</p>
      {!thread && <GlassPill onClick={() => {
        setError(null);
        setRefresh((value) => value + 1);
      }}>{tr(lang, "Повторить", "Retry")}</GlassPill>}
    </div>}
    {shown && !thread && !error && <p role="status">{tr(lang, "Загружаем переписку…", "Loading conversation…")}</p>}
    {shown && thread && <div className="glass-inset grid gap-3 rounded-[14px] p-3">
      <p className="font-semibold" aria-live="polite">{tr(lang, statusNames[thread.ticket.status][0], statusNames[thread.ticket.status][1])}</p>
      {thread.beforeRevision && <div><GlassPill disabled={loading || saving} onClick={() => void older()}>
        {tr(lang, "Показать более ранние сообщения", "Show earlier messages")}
      </GlassPill></div>}
      {thread.history.length > 0 ? <ol className="grid gap-2">
        {thread.history.map((item) => <li key={item.revision} className="border-b border-line pb-2">
          <div className="flex flex-wrap gap-x-3 text-[13px]">
            <strong>{tr(lang, eventNames[item.action][0], eventNames[item.action][1])}</strong>
            <time dateTime={item.createdAt} className="text-ink-muted">{formatter.format(new Date(item.createdAt))}</time>
          </div>
          {item.text && <p className="whitespace-pre-wrap wrap-anywhere">{item.text}</p>}
        </li>)}
      </ol> : <p>{tr(lang, "Служба ещё не ответила.", "Support hasn’t replied yet.")}</p>}
      {thread.ticket.status === "closed" ? <div className="flex flex-wrap gap-2">
        {thread.history.at(-1)?.action !== "resolved" && <PrimaryPill disabled={saving || loading} onClick={() => void act("resolved")}>
          {tr(lang, "Проблема решена", "Issue resolved")}
        </PrimaryPill>}
        <GlassPill disabled={saving || loading} onClick={() => void act("unresolved")}>
          {tr(lang, "Проблема осталась", "Issue persists")}
        </GlassPill>
      </div> : <form onSubmit={submit} className="grid gap-2">
        <label className="grid gap-1">
          {tr(lang, "Ваш ответ", "Your reply")}
          <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3}
            required maxLength={1500} disabled={saving} className="glass-inset rounded-[11px] px-3 py-2" />
        </label>
        <div><PrimaryPill type="submit" disabled={!text.trim() || saving || loading}>
          {saving ? tr(lang, "Отправляем…", "Sending…") : tr(lang, "Ответить", "Reply")}
        </PrimaryPill></div>
      </form>}
    </div>}
  </section>;
}
