"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, History, KeyRound, Send, Sparkles, Ticket } from "lucide-react";
import { Chip, TicketStatusChip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { PortalApiError } from "@/lib/api/client";
import {
  decideSupportTicket,
  listSupportTickets,
  requestSupportAdvice,
  serviceName,
  supportError,
  supportServices,
  type SupportDecision,
  type SupportDraft,
  type SupportPage,
  type SupportTicket,
} from "@/lib/api/support";
import { openAuth } from "@/lib/auth-navigation";
import { tr } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import type { Language, TicketRecord } from "@/lib/schemas/portal";
import { SupportThreadView } from "./SupportThreadView";
import { usePortal } from "@/lib/store/PortalContext";

const inputClass = "glass-inset rounded-[11px] px-3 py-2 text-[14px] text-ink outline-none";
const emptyDraft: SupportDraft = { service: "academic", location: "", description: "" };

function isUnauthorizedError(error: unknown): boolean {
  return error instanceof PortalApiError && error.status === 401;
}

export function TicketsView() {
  const { hydrated, lang, authChecking, ssoUser, tickets, refreshSupportSummary, announce } =
    usePortal();

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Обращения в службы", "Support tickets")}
        subtitle={tr(
          lang,
          "Запросы в учебный офис, ИТ-поддержку, АХО и библиотеку с предварительной справкой AI",
          "Requests to academic office, IT support, facilities and library with AI guidance",
        )}
      />
      {!hydrated || authChecking ? (
        <StateBlock variant="loading" message={tr(lang, "Проверяем вход…", "Checking sign-in…")} />
      ) : ssoUser ? (
        <SupportWorkspace key={ssoUser.id} lang={lang} refreshSummary={refreshSupportSummary} />
      ) : (
        <div className="grid gap-4">
          <InteractiveCard
            rim
            dotGrid
            tilt={false}
            accent="blue"
            className="grid justify-items-start gap-3.5"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <KeyRound className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 className="text-[18px] font-bold tracking-tight text-ink">
                {tr(lang, "Требуется вход через SSO", "SSO sign-in required")}
              </h2>
            </div>
            <p className="text-[14px] text-ink-secondary">
              {tr(
                lang,
                "Войдите, чтобы создать обращение и получить ответ AI.",
                "Sign in to create a support request and get an AI reply.",
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                className="btn-primary-pill"
                href="/auth?mode=signin#returnTo=%2Ftickets"
                onClick={(event) => {
                  event.preventDefault();
                  openAuth("signin");
                }}
              >
                {tr(lang, "Войти", "Sign in")}
              </a>
              <GlassPill onClick={() => openAuth("register")}>
                {tr(lang, "Создать аккаунт", "Create account")}
              </GlassPill>
            </div>
          </InteractiveCard>

          <DemoTicketsPreview lang={lang} initialTickets={tickets} announce={announce} />
        </div>
      )}
    </div>
  );
}

function DemoTicketsPreview({
  lang,
  initialTickets,
  announce,
}: {
  lang: Language;
  initialTickets: TicketRecord[];
  announce: (text: string) => void;
}) {
  const [demoTickets, setDemoTickets] = useState<TicketRecord[]>(initialTickets);
  const [draft, setDraft] = useState<SupportDraft>(emptyDraft);
  const [preview, setPreview] = useState<SupportDraft | null>(null);
  const [error, setError] = useState(false);

  function handlePreview(event: FormEvent) {
    event.preventDefault();
    const location = draft.location.trim();
    const description = draft.description.trim();
    if (!location || !description) {
      setError(true);
      return;
    }
    setError(false);
    setPreview({ ...draft, location, description });
  }

  function handleConfirmDemo() {
    if (!preview) return;
    const created: TicketRecord = {
      id: `demo-ticket-${Date.now()}`,
      service: serviceName(preview.service, lang),
      location: preview.location,
      description: preview.description,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    setDemoTickets((prev) => [created, ...prev]);
    setPreview(null);
    setDraft(emptyDraft);
    announce(tr(lang, "Демообращение добавлено в список", "Demo ticket added to preview"));
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1.2fr]">
      <InteractiveCard rim dotGrid tilt={false} accent="teal" className="grid gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <Ticket className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 className="text-[17px] font-bold text-ink">
              {tr(lang, "Предпросмотр обращения", "Support draft preview")}
            </h2>
          </div>
          <Chip neutral>{tr(lang, "Демо", "Demo")}</Chip>
        </div>
        {preview ? (
          <div className="glass-inset grid gap-2.5 rounded-[16px] p-4">
            <h3 className="font-semibold text-ink">
              {tr(lang, "Черновик обращения", "Ticket draft")}
            </h3>
            <p className="text-[13px] font-medium text-accent-text">
              {serviceName(preview.service, lang)}
            </p>
            <p className="wrap-anywhere text-[13px] text-ink-secondary">{preview.location}</p>
            <p className="wrap-anywhere text-[14px] text-ink">{preview.description}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <PrimaryPill onClick={handleConfirmDemo}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {tr(lang, "Сохранить в демо", "Save in demo")}
              </PrimaryPill>
              <GlassPill onClick={() => setPreview(null)}>
                {tr(lang, "Изменить", "Edit")}
              </GlassPill>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePreview} noValidate className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Служба университета", "University service")}
              <select
                value={draft.service}
                className={inputClass}
                onChange={(event) => {
                  const service = supportServices.find((value) => value === event.target.value);
                  if (service) setDraft({ ...draft, service });
                }}
              >
                {supportServices.map((key) => (
                  <option key={key} value={key}>
                    {serviceName(key, lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Местоположение / аудитория", "Building / room")}
              <input
                maxLength={120}
                className={inputClass}
                value={draft.location}
                placeholder={tr(lang, "Например: Главный корпус, 322к", "E.g. Main building, 322k")}
                onChange={(event) => setDraft({ ...draft, location: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Что нужно сделать", "Issue description")}
              <textarea
                rows={3}
                maxLength={400}
                className={inputClass}
                value={draft.description}
                placeholder={tr(
                  lang,
                  "Опишите проблему, чтобы проверить форму",
                  "Describe the issue to preview the form",
                )}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            {error && (
              <p role="alert" className="text-[13px] text-danger">
                {tr(lang, "Укажите место и опишите проблему.", "Enter a location and describe the issue.")}
              </p>
            )}
            <div>
              <GlassPill type="submit">
                <Send className="h-4 w-4" aria-hidden="true" />
                {tr(lang, "Проверить черновик", "Preview draft")}
              </GlassPill>
            </div>
          </form>
        )}
      </InteractiveCard>

      <InteractiveCard rim dotGrid tilt={false} accent="violet" className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <History className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 className="text-[17px] font-bold text-ink">
              {tr(lang, "Примеры обращений", "Sample tickets")}
            </h2>
          </div>
          <Chip neutral>{tr(lang, "Демо", "Demo")}</Chip>
        </div>
        {demoTickets.length === 0 ? (
          <StateBlock variant="empty" message={tr(lang, "Обращений пока нет.", "No support requests yet.")} />
        ) : (
          <div className="grid divide-y divide-hairline">
            {demoTickets.map((item) => (
              <article key={item.id} className="grid gap-1.5 py-3 text-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-ink">{item.service}</strong>
                  <TicketStatusChip status={item.status} lang={lang} />
                </div>
                <p className="text-[13px] text-ink-secondary wrap-anywhere">{item.location}</p>
                <p className="text-[14px] text-ink wrap-anywhere">{item.description}</p>
                <span className="text-[12px] text-ink-muted tabular-nums">
                  {formatDay(item.createdAt.slice(0, 10), lang, { day: "numeric", month: "short" })}
                </span>
              </article>
            ))}
          </div>
        )}
      </InteractiveCard>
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
    if (location && description) {
      setFormError(null);
      setPreview({ ...draft, location, description });
    } else {
      setFormError({ error: null });
    }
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
      setHistory(
        (page) =>
          page && {
            ...page,
            items: page.items.flatMap((item) =>
              item.id !== id ? [item] : updated.status === "withdrawn" ? [] : [updated],
            ),
          },
      );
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
      <InteractiveCard rim dotGrid tilt={false} accent="blue" className="grid gap-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <Ticket className="size-[18px]" aria-hidden="true" />
          </span>
          <h2 className="text-[17px] font-bold text-ink">
            {tr(lang, "Новое обращение", "New support request")}
          </h2>
        </div>
        {preview ? (
          <div className="glass-inset grid gap-3 rounded-[16px] p-4">
            <h3 className="font-semibold text-ink">
              {tr(lang, "Предпросмотр черновика", "Draft preview")}
            </h3>
            <p className="text-[13px] font-medium text-accent-text">
              {serviceName(preview.service, lang)}
            </p>
            <p className="wrap-anywhere text-ink-secondary">{preview.location}</p>
            <p className="wrap-anywhere text-ink">{preview.description}</p>
            <div className="flex flex-wrap gap-2">
              <PrimaryPill loading={submitting} onClick={() => void submit()}>
                {tr(lang, "Получить ответ AI", "Get an AI reply")}
              </PrimaryPill>
              <GlassPill
                disabled={submitting}
                onClick={() => {
                  setPreview(null);
                  setFormError(null);
                }}
              >
                {tr(lang, "Изменить", "Edit")}
              </GlassPill>
            </div>
          </div>
        ) : (
          <form onSubmit={showPreview} className="grid gap-3">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Служба университета", "University service")}
              <select
                value={draft.service}
                className={inputClass}
                onChange={(event) => {
                  const service = supportServices.find((value) => value === event.target.value);
                  if (service) setDraft({ ...draft, service });
                }}
              >
                {supportServices.map((key) => (
                  <option key={key} value={key}>
                    {serviceName(key, lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Местоположение / аудитория", "Building / room")}
              <input
                required
                maxLength={120}
                className={inputClass}
                value={draft.location}
                onChange={(event) => setDraft({ ...draft, location: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Что нужно сделать", "Issue description")}
              <textarea
                required
                rows={4}
                maxLength={400}
                className={inputClass}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            <div>
              <PrimaryPill type="submit">
                {tr(lang, "Предпросмотр черновика", "Preview draft")}
              </PrimaryPill>
            </div>
          </form>
        )}
        {formError && (
          <div className="grid justify-items-start gap-2">
            <p role="alert" className="text-[13px] text-danger">
              {formError.error
                ? supportError(formError.error, lang)
                : tr(lang, "Укажите место и опишите проблему.", "Enter a location and describe the issue.")}
            </p>
            {isUnauthorizedError(formError.error) && (
              <PrimaryPill onClick={() => openAuth("signin")}>
                {tr(lang, "Войти снова", "Sign in again")}
              </PrimaryPill>
            )}
          </div>
        )}
      </InteractiveCard>

      <InteractiveCard rim dotGrid tilt={false} accent="violet" className="grid gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
            <History className="size-[18px]" aria-hidden="true" />
          </span>
          <h2 className="text-[17px] font-bold text-ink">
            {tr(lang, "История обращений", "Ticket history")}
          </h2>
        </div>
        {notice && (
          <p role="status" className="text-[13px] font-medium text-success">
            {notice === "kept"
              ? tr(
                  lang,
                  "Обращение сохранено и зарегистрировано в службе.",
                  "Your request was saved and registered with support.",
                )
              : tr(lang, "Обращение отозвано.", "Your request was withdrawn.")}
          </p>
        )}
        {actionError && (
          <div className="grid justify-items-start gap-2">
            <p role="alert" className="text-[13px] text-danger">
              {supportError(actionError.error, lang)}
            </p>
            {isUnauthorizedError(actionError.error) && (
              <PrimaryPill onClick={() => openAuth("signin")}>
                {tr(lang, "Войти снова", "Sign in again")}
              </PrimaryPill>
            )}
          </div>
        )}
        {historyError ? (
          <StateBlock
            variant="error"
            message={supportError(historyError.error, lang)}
            onRetry={() => {
              setHistoryError(null);
              reload();
            }}
            retryLabel={tr(lang, "Повторить", "Retry")}
            action={
              isUnauthorizedError(historyError.error) ? (
                <PrimaryPill onClick={() => openAuth("signin")}>
                  {tr(lang, "Войти снова", "Sign in again")}
                </PrimaryPill>
              ) : undefined
            }
          />
        ) : !history ? (
          <StateBlock variant="loading" message={tr(lang, "Загружаем обращения…", "Loading requests…")} />
        ) : (
          <>
            {history.items.length === 0 && (
              <StateBlock variant="empty" message={tr(lang, "Обращений пока нет.", "No support requests yet.")} />
            )}
            <div className="grid divide-y divide-hairline">
              {history.items.map((ticket) => (
                <SupportCard
                  key={ticket.id}
                  ticket={ticket}
                  lang={lang}
                  busy={deciding !== null}
                  decide={decide}
                />
              ))}
            </div>
            {(cursor || history.nextCursor) && (
              <div className="flex flex-wrap gap-2">
                {cursor && (
                  <GlassPill
                    onClick={() => {
                      setHistory(null);
                      setTrail(trail.slice(0, -1));
                    }}
                  >
                    {tr(lang, "Назад", "Previous")}
                  </GlassPill>
                )}
                {history.nextCursor && (
                  <GlassPill
                    onClick={() => {
                      setHistory(null);
                      setTrail([...trail, history.nextCursor]);
                    }}
                  >
                    {tr(lang, "Далее", "Next")}
                  </GlassPill>
                )}
              </div>
            )}
          </>
        )}
      </InteractiveCard>
    </div>
  );
}

function SupportCard({
  ticket,
  lang,
  busy,
  decide,
}: {
  ticket: SupportTicket;
  lang: Language;
  busy: boolean;
  decide: (id: string, decision: SupportDecision) => Promise<void>;
}) {
  const { advice } = ticket;

  return (
    <article className="grid gap-2 py-3 text-[14px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-ink">{serviceName(ticket.service, lang)}</h3>
        <span className="text-[12px] text-ink-muted tabular-nums">
          {formatDay(ticket.createdAt.slice(0, 10), lang, { day: "numeric", month: "short" })}
        </span>
      </div>
      <p className="wrap-anywhere text-ink-secondary">{ticket.location}</p>
      <p className="wrap-anywhere text-ink">{ticket.description}</p>
      {ticket.status === "awaiting_ai" && (
        <p role="status" className="text-[13px] text-ink-muted">
          {tr(lang, "AI готовит ответ…", "AI is preparing a reply…")}
        </p>
      )}
      {advice && (
        <div className="glass-inset grid gap-2 rounded-[14px] p-3" aria-live="polite">
          <h4 className="flex items-center gap-1.5 font-semibold text-ink">
            <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Ответ от AI", "AI reply")}</span>
          </h4>
          <p className="text-ink">{tr(lang, advice.textRu, advice.textEn)}</p>
          {advice.titleRu && advice.titleEn && (
            <p className="text-[12px] text-ink-secondary">
              {tr(lang, "Источник", "Source")} · {tr(lang, advice.titleRu, advice.titleEn)} ·{" "}
              {tr(lang, "версия", "version")} {advice.documentVersion}
            </p>
          )}
        </div>
      )}
      {ticket.status === "ai_unavailable" && (
        <p role="status" className="text-[13px] text-ink-muted">
          {tr(lang, "AI пока не смог подготовить справку.", "AI could not prepare a reply.")}
        </p>
      )}
      {(ticket.status === "ai_answered" || ticket.status === "ai_unavailable") && (
        <>
          <p className="text-[13px] text-ink-secondary">
            {tr(
              lang,
              "Если оставите обращение, служба рассмотрит вашу проблему и подскажет, как её решить.",
              "If you keep the request, the support team will review your issue and explain how it can be resolved.",
            )}
          </p>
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
      {ticket.status === "kept" && <>
        <p className="text-[13px] font-semibold text-success">
          {tr(lang, "Зарегистрировано", "Registered")}
        </p>
        <SupportThreadView id={ticket.id} lang={lang} />
      </>}
    </article>
  );
}
