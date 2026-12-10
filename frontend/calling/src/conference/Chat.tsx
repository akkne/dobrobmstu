"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  json,
  message,
  items,
  record,
  ApiError,
  errorCode,
  payload,
  type Request,
  type Message,
} from "./api";
import { newId } from "../lectures/invitations";
import type { Words } from "./strings";
import { AlertIcon, RefreshIcon, SendIcon } from "../ui/icons";
import s from "./room.module.css";

function merge(a: Message[], b: Message[]): Message[] {
  const rows = new Map(a.map((m) => [m.id, m]));
  for (const m of b) rows.set(m.id, m);
  return [...rows.values()].sort((x, y) => x.seq - y.seq);
}

function page(v: unknown, roomId: string) {
  const messages = items(v, (x) => message(x, roomId));
  if (!record(v) || typeof v.hasMore !== "boolean")
    throw new ApiError("bad_response");
  return { messages, hasMore: v.hasMore };
}

type Pending = { id: string; text: string; status: "sending" | "failed" };

export function Chat({
  request,
  path,
  roomId,
  visible,
  t,
  language,
  onUnread,
  onTerminal,
  userId,
}: {
  request: Request;
  path: string;
  roomId: string;
  visible: boolean;
  t: Words;
  language: string;
  onUnread: (n: number) => void;
  onTerminal: (code: string) => void;
  userId: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [away, setAway] = useState(false);
  const timeline = useRef<HTMLDivElement>(null);
  const cursor = useRef<number | null>(null);
  const unread = useRef(0);
  const atBottom = useRef(true);
  const open = useRef(visible);
  const scrollAnchor = useRef<{ id: string; top: number } | null>(null);
  const actions = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    actions.current = controller;
    return () => controller.abort();
  }, []);

  const sends = useRef(new Set<string>());
  const endpoint = path + "/chat/messages";

  useEffect(() => {
    open.current = visible;
    if (visible) {
      unread.current = 0;
      onUnread(0);
      if (atBottom.current && timeline.current)
        timeline.current.scrollTop = timeline.current.scrollHeight;
    }
  }, [visible, onUnread]);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        let more = true;
        while (more && !ctrl.signal.aborted) {
          const previous = cursor.current;
          const suffix = previous === null ? "" : "?afterSeq=" + previous;
          const result = page(
            await json(request, endpoint + suffix, { signal: ctrl.signal }),
            roomId,
          );
          if (ctrl.signal.aborted) return;
          if (previous === null) setHasOlder(result.hasMore);
          const fresh = result.messages.filter(
            (m) => previous === null || m.seq > previous,
          );
          cursor.current = fresh.at(-1)?.seq ?? previous ?? 0;
          more = previous !== null && result.hasMore && fresh.length > 0;
          if (fresh.length) {
            setMessages((rows) => merge(rows, fresh));
            const ids = new Set(
              fresh
                .filter((m) => m.author.userId === userId)
                .map((m) => m.clientMessageId),
            );
            setPending((rows) => rows.filter((m) => !ids.has(m.id)));
            if (!open.current && previous !== null) {
              unread.current += fresh.filter(
                (m) => m.author.userId !== userId,
              ).length;
              onUnread(unread.current);
            }
          }
          setReady(true);
          setError(false);
        }
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setError(true);
          onTerminal(errorCode(e));
        }
      }
      if (!ctrl.signal.aborted) timer = setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [request, endpoint, roomId, onUnread, onTerminal, userId]);

  useEffect(() => {
    const el = timeline.current;
    if (!el || !visible) return;
    if (scrollAnchor.current) {
      const anchor = el.querySelector<HTMLElement>(
        '[data-message="' + scrollAnchor.current.id + '"]',
      );
      if (anchor)
        el.scrollTop +=
          anchor.getBoundingClientRect().top - scrollAnchor.current.top;
      scrollAnchor.current = null;
    } else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending, visible]);

  async function older() {
    const signal = actions.current?.signal;
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = page(
        await json(request, endpoint + "?beforeSeq=" + first.seq, { signal }),
        roomId,
      );
      if (signal?.aborted) return;
      const el = timeline.current?.querySelector<HTMLElement>(
        '[data-message="' + first.id + '"]',
      );
      if (el)
        scrollAnchor.current = {
          id: first.id,
          top: el.getBoundingClientRect().top,
        };
      setHasOlder(result.hasMore);
      setMessages((rows) => merge(rows, result.messages));
      setError(false);
    } catch (e) {
      if (signal?.aborted) return;
      setError(true);
      onTerminal(errorCode(e));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(item: Pending) {
    const signal = actions.current?.signal;
    if (sends.current.has(item.id)) return;
    sends.current.add(item.id);
    setPending((rows) => [
      ...rows.filter((x) => x.id !== item.id),
      { ...item, status: "sending" },
    ]);
    try {
      const confirmed = message(
        await json(request, endpoint + "/" + item.id, {
          ...payload("PUT", { text: item.text }),
          signal,
        }),
        roomId,
      );
      if (signal?.aborted) return;
      if (
        confirmed.clientMessageId !== item.id ||
        confirmed.author.userId !== userId
      )
        throw new ApiError("bad_response");
      setMessages((rows) => merge(rows, [confirmed]));
      setPending((rows) => rows.filter((x) => x.id !== item.id));
    } catch (e) {
      if (signal?.aborted) return;
      setPending((rows) =>
        rows.map((x) => (x.id === item.id ? { ...x, status: "failed" } : x)),
      );
      onTerminal(errorCode(e));
    } finally {
      sends.current.delete(item.id);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || Array.from(text).length > 2000) return;
    setDraft("");
    void send({ id: newId(), text, status: "sending" });
  }

  const tooLong = Array.from(draft.trim()).length > 2000;

  return (
    <div hidden={!visible} className={s.chat}>
      <div
        className={s.timeline}
        ref={timeline}
        onScroll={() => {
          const el = timeline.current;
          if (el) {
            atBottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            setAway(!atBottom.current);
          }
        }}
      >
        {hasOlder && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={older}
              className="btn-glass-pill !min-h-[38px] text-[12px]"
            >
              {t.older}
            </button>
          </div>
        )}

        {error && (
          <div role="status" className={s.bannerStatus}>
            <AlertIcon className="h-4 w-4 shrink-0" />
            <span>{t.chatOffline}</span>
          </div>
        )}

        {!messages.length && !pending.length && (
          <div className="my-auto py-8 text-center text-[13px] text-ink-muted">
            {ready ? t.empty : t.loading}
          </div>
        )}

        {messages.map((m) => {
          const mine = m.author.userId === userId;
          return (
            <article
              key={m.id}
              data-message={m.id}
              className={`${s.msgRow} ${mine ? s.msgRowOwn : ""}`}
            >
              <div className={s.msgBubble}>
                <header>
                  <strong>{m.author.displayName}</strong>{" "}
                  <time dateTime={m.sentAt}>
                    {new Date(m.sentAt).toLocaleTimeString(language, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </header>
                <p>{m.text}</p>
              </div>
            </article>
          );
        })}

        {pending.map((m) => (
          <article key={m.id} className={`${s.msgRow} ${s.msgRowOwn}`}>
            <div className={s.msgBubble}>
              <p>{m.text}</p>
              <small role="status" className={s.msgStatus}>
                {m.status === "sending" ? t.sending : t.failed}
              </small>
              {m.status === "failed" && (
                <div>
                  <button
                    type="button"
                    onClick={() => send(m)}
                    className="btn-glass-pill !min-h-[36px] !px-3 text-[12px]"
                  >
                    <RefreshIcon className="h-3.5 w-3.5 text-accent-text" />
                    <span>{t.retry}</span>
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>

      {away && (
        <div className={s.jumpPillWrap}>
          <button
            type="button"
            onClick={() => {
              const el = timeline.current;
              if (el) el.scrollTop = el.scrollHeight;
            }}
            className="btn-glass-pill !min-h-[38px] text-[12px]"
          >
            {t.more}
          </button>
        </div>
      )}

      <form className={s.composer} onSubmit={submit}>
        <label>
          <span className={s.recipientChip}>{t.everyone}</span>
          <div className={s.composerRow}>
            <textarea
              aria-label={t.message}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim() || tooLong}
              className="btn-primary-pill !min-h-[46px] !px-4"
            >
              <SendIcon className="h-4 w-4" />
              <span>{t.send}</span>
            </button>
          </div>
        </label>
      </form>
    </div>
  );
}
