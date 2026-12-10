"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import {
  decideSupportTicket, listSupportTickets, requestSupportAdvice, serviceName, supportError,
  supportServices, type SupportDecision, type SupportDraft, type SupportPage, type SupportTicket,
} from "@/lib/api/support";
import { tr } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

const inputClass = "glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink";
const emptyDraft: SupportDraft = { service: "academic", location: "", description: "" };

export function TicketsView() {
  const { lang, authChecking, ssoUser, refreshSupportSummary } = usePortal();

  return (
    <div className="grid gap-5">
      <PageHeader title={tr(lang, "Обращения в службы", "Support tickets")} />
      {authChecking ? (
        <StateBlock variant="loading" message={tr(lang, "Проверяем вход…", "Checking sign-in…")} />
      ) : ssoUser ? (
        <SupportWorkspace key={ssoUser.id} lang={lang} refreshSummary={refreshSupportSummary} />
      ) : (
        <GlassPanel className="grid justify-items-start gap-3">
          <p>{tr(lang, "Войдите, чтобы создать обращение и получить ответ AI.", "Sign in to create a support request and get an AI reply.")}</p>
          <Link className="btn-primary-pill" href="/auth#returnTo=%2Ftickets">{tr(lang, "Войти", "Sign in")}</Link>
        </GlassPanel>
      )}
    </div>
  );
}

function SupportWorkspace({ lang, refreshSummary }: { lang: Language; refreshSummary: () => void }) {
  const [draft, setDraft] = useState(emptyDraft);
  const [preview, setPreview] = useState<SupportDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<{ error: unknown } | null>(null);
  const [actionError, setActionError] = useState<{ error: unknown } | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [trail, setTrail] = useState<(string | null)[]>([null]);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<"kept" | "withdrawn" | null>(null);
  const [history, setHistory] = useState<SupportPage | null>(null);
  const [historyError, setHistoryError] = useState<{ error: unknown } | null>(null);
  const command = useRef<{ body: string; key: string } | null>(null);
  const cursor = trail.at(-1) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const page = await listSupportTickets(lang, cursor, controller.signal);
        if (controller.signal.aborted) return;
        setHistory(page);
        setHistoryError(null);
        if (page.items.some((ticket) => ticket.status === "awaiting_ai")) {
          timer = setTimeout(() => void read(), 3_000);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setHistoryError({ error });
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [lang, cursor, version]);

  const reload = () => setVersion((previous) => previous + 1);

  function showPreview(event: FormEvent) {
    event.preventDefault();
    const location = draft.location.trim();
    const description = draft.description.trim();
    if (location && description) setPreview({ ...draft, location, description });
    else setFormError({ error: null });
  }

  async function submit() {
    if (!preview || submitting) return;
    const body = JSON.stringify(preview);
    // Keep the command key after an ambiguous failure so a retry never creates a second draft.
    if (command.current?.body !== body) {
      command.current = { body, key: globalThis.crypto.randomUUID() };
    }
    setSubmitting(true);
    setFormError(null);
    setNotice(null);
    try {
      await requestSupportAdvice(preview, lang, command.current.key);
      command.current = null;
      setPreview(null);
      setDraft(emptyDraft);
      if (cursor) setHistory(null);
      setTrail([null]);
      reload();
    } catch (error) {
      setFormError({ error });
    } finally {
      setSubmitting(false);
    }
  }

  async function decide(id: string, decision: SupportDecision) {
    if (deciding) return;
    setDeciding(id);
    setActionError(null);
    setNotice(null);
    try {
      const updated = await decideSupportTicket(id, decision, lang);
      setHistory((page) => page && {
        ...page,
        items: page.items.flatMap((item) => item.id !== id ? [item] : updated.status === "withdrawn" ? [] : [updated]),
      });
      setNotice(decision === "keep" ? "kept" : "withdrawn");
      if (decision === "keep") refreshSummary();
    } catch (error) {
      setActionError({ error });
    } finally {
      setDeciding(null);
      reload();
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1.2fr]">
      <GlassPanel className="grid gap-4">
        <h2 className="text-[17px] font-semibold text-ink">{tr(lang, "Новое обращение", "New support request")}</h2>
        {preview ? (
          <div className="glass-inset grid gap-3 rounded-[16px] p-4">
            <h3 className="font-semibold">{tr(lang, "Предпросмотр черновика", "Draft preview")}</h3>
            <p>{serviceName(preview.service, lang)}</p>
            <p className="wrap-anywhere">{preview.location}</p>
            <p className="wrap-anywhere">{preview.description}</p>
            <div className="flex flex-wrap gap-2">
              <PrimaryPill loading={submitting} onClick={() => void submit()}>
                {tr(lang, "Получить ответ AI", "Get an AI reply")}
              </PrimaryPill>
              <GlassPill disabled={submitting} onClick={() => { setPreview(null); setFormError(null); }}>
                {tr(lang, "Изменить", "Edit")}
              </GlassPill>
            </div>
          </div>
        ) : (
          <form onSubmit={showPreview} className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Служба университета", "University service")}
              <select value={draft.service} className={inputClass} onChange={(event) => {
                const service = supportServices.find((value) => value === event.target.value);
                if (service) setDraft({ ...draft, service });
              }}>
                {supportServices.map((key) => <option key={key} value={key}>{serviceName(key, lang)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Местоположение / аудитория", "Building / room")}
              <input required maxLength={120} className={inputClass} value={draft.location}
                onChange={(event) => setDraft({ ...draft, location: event.target.value })} />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Что нужно сделать", "Issue description")}
              <textarea required rows={4} maxLength={400} className={inputClass} value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div>
              <PrimaryPill type="submit">{tr(lang, "Предпросмотр черновика", "Preview draft")}</PrimaryPill>
            </div>
          </form>
        )}
        {formError && <p role="alert" className="text-danger">
          {formError.error ? supportError(formError.error, lang) : tr(lang, "Укажите место и опишите проблему.", "Enter a location and describe the issue.")}
        </p>}
      </GlassPanel>
      <GlassPanel className="grid gap-3">
        <h2 className="text-[17px] font-semibold text-ink">{tr(lang, "История обращений", "Ticket history")}</h2>
        {notice && <p role="status">{notice === "kept"
          ? tr(lang, "Обращение сохранено и зарегистрировано в службе.", "Your request was saved and registered with support.")
          : tr(lang, "Обращение отозвано.", "Your request was withdrawn.")}</p>}
        {actionError && <p role="alert" className="text-danger">{supportError(actionError.error, lang)}</p>}
        {historyError ? (
          <StateBlock variant="error" message={supportError(historyError.error, lang)} onRetry={() => { setHistoryError(null); reload(); }}
            retryLabel={tr(lang, "Повторить", "Retry")} />
        ) : !history ? (
          <StateBlock variant="loading" message={tr(lang, "Загружаем обращения…", "Loading requests…")} />
        ) : (
          <>
            {history.items.length === 0 && <StateBlock variant="empty" message={tr(lang, "Обращений пока нет.", "No support requests yet.")} />}
            <div className="grid divide-y divide-hairline">
              {history.items.map((ticket) => <SupportCard key={ticket.id} ticket={ticket} lang={lang} busy={deciding !== null} decide={decide} />)}
            </div>
            {(cursor || history.nextCursor) && (
              <div className="flex flex-wrap gap-2">
                {cursor && <GlassPill onClick={() => { setHistory(null); setTrail(trail.slice(0, -1)); }}>
                  {tr(lang, "Назад", "Previous")}
                </GlassPill>}
                {history.nextCursor && <GlassPill onClick={() => { setHistory(null); setTrail([...trail, history.nextCursor]); }}>
                  {tr(lang, "Далее", "Next")}
                </GlassPill>}
              </div>
            )}
          </>
        )}
      </GlassPanel>
    </div>
  );
}

function SupportCard({ ticket, lang, busy, decide }: {
  ticket: SupportTicket; lang: Language; busy: boolean;
  decide: (id: string, decision: SupportDecision) => Promise<void>;
}) {
  const { advice } = ticket;

  return (
    <article className="grid gap-2 py-3 text-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{serviceName(ticket.service, lang)}</h3>
        <span className="text-[12px] text-ink-muted">
          {formatDay(ticket.createdAt.slice(0, 10), lang, { day: "numeric", month: "short" })}
        </span>
      </div>
      <p className="wrap-anywhere text-ink-secondary">{ticket.location}</p>
      <p className="wrap-anywhere">{ticket.description}</p>
      {ticket.status === "awaiting_ai" && <p role="status">{tr(lang, "AI готовит ответ…", "AI is preparing a reply…")}</p>}
      {advice && (
        <div className="glass-inset grid gap-2 rounded-[14px] p-3" aria-live="polite">
          <h4 className="font-semibold">{tr(lang, "Ответ от AI", "AI reply")}</h4>
          <p>{tr(lang, advice.textRu, advice.textEn)}</p>
          {advice.titleRu && advice.titleEn && (
            <p className="text-[12px] text-ink-secondary">
              {tr(lang, "Источник", "Source")} · {tr(lang, advice.titleRu, advice.titleEn)} · {tr(lang, "версия", "version")} {advice.documentVersion}
            </p>
          )}
        </div>
      )}
      {ticket.status === "ai_unavailable" && <p role="status">
        {tr(lang, "AI пока не смог подготовить справку.", "AI could not prepare a reply.")}
      </p>}
      {(ticket.status === "ai_answered" || ticket.status === "ai_unavailable") && (
        <>
          <p className="text-ink-secondary">{tr(lang, "Если оставите обращение, служба рассмотрит вашу проблему и подскажет, как её решить.", "If you keep the request, the support team will review your issue and explain how it can be resolved.")}</p>
          <div className="flex flex-wrap gap-2">
            <GlassPill disabled={busy} onClick={() => void decide(ticket.id, "withdraw")}>
              {tr(lang, "Отозвать обращение", "Withdraw request")}
            </GlassPill>
            <PrimaryPill disabled={busy} onClick={() => void decide(ticket.id, "keep")}>
              {tr(lang, "Оставить обращение", "Keep request")}
            </PrimaryPill>
          </div>
        </>
      )}
      {ticket.status === "kept" && <p>{tr(lang, "Зарегистрировано", "Registered")}</p>}
    </article>
  );
}
