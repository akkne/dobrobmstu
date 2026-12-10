"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Clock,
  Loader2,
  Send,
  Sparkles,
  Ticket,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { AssistantReplyCard } from "@/components/shared/AssistantReplyCard";
import { Chip } from "@/components/ui/Badges";
import { PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard, type CardAccent } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { openAuth } from "@/lib/auth-navigation";
import { mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

interface StarterPrompt {
  id: string;
  accent: CardAccent;
  tintClass: string;
  Icon: LucideIcon;
  eyebrow: [string, string];
  prompt: [string, string];
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: "next-class",
    accent: "blue",
    tintClass: "bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]",
    Icon: Clock,
    eyebrow: ["Ближайшая пара", "Next class"],
    prompt: ["Во сколько начинается следующая пара?", "When is my next class?"],
  },
  {
    id: "teacher",
    accent: "violet",
    tintClass: "bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]",
    Icon: UserRound,
    eyebrow: ["Преподаватель", "Instructor"],
    prompt: ["Кто ведёт ближайшую пару?", "Who teaches my next class?"],
  },
  {
    id: "tomorrow",
    accent: "teal",
    tintClass: "bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]",
    Icon: CalendarDays,
    eyebrow: ["На завтра", "Tomorrow"],
    prompt: ["Какое расписание на завтра?", "What is tomorrow’s schedule?"],
  },
  {
    id: "library",
    accent: "amber",
    tintClass: "bg-[var(--tint-amber)] text-[var(--tint-amber-ink)]",
    Icon: BookOpen,
    eyebrow: ["Библиотека НТБ", "Library catalog"],
    prompt: ["Каталог: линейная алгебра", "Library: линейная алгебра"],
  },
];

function pluralRu(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function AssistantView() {
  const { authChecking, hydrated, lang, ssoUser } = usePortal();
  const checking = !hydrated || authChecking;

  return (
    <div className="flex flex-col gap-4 min-h-[calc(100dvh-195px)] lg:h-[calc(100dvh-195px)]">
      <PageHeader
        title={tr(lang, "AI-помощник", "AI Assistant")}
        actions={
          <Link href="/tickets" className="btn-glass-pill">
            <Ticket className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Обращения", "Tickets")}</span>
          </Link>
        }
      />
      {checking ? (
        <StateBlock variant="loading" message={tr(lang, "Проверяем вход…", "Checking sign-in…")} />
      ) : ssoUser ? (
        <AssistantSessionView key={ssoUser.id} />
      ) : (
        <InteractiveCard
          as="section"
          rim
          dotGrid
          tilt={false}
          accent="blue"
          className="overview-reveal relative flex flex-1 flex-col items-center justify-center overflow-hidden min-h-[420px] text-center"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(62%_42%_at_50%_0%,var(--tint-blue),transparent_72%)]"
          />
          <div className="relative z-10 flex max-w-[420px] flex-col items-center gap-4">
            <div className="relative grid size-14 place-items-center overflow-hidden rounded-[20px] border border-glass-border bg-glass-strong shadow-glass">
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,var(--tint-blue),var(--tint-violet)_80%)]"
              />
              <Sparkles className="relative size-6 text-accent-text" aria-hidden="true" />
            </div>
            <div className="grid gap-1.5">
              <h2 className="text-[22px] font-bold tracking-[-0.025em] text-ink">
                {tr(lang, "Личный помощник по учёбе", "Your study assistant")}
              </h2>
              <p className="text-[14px] leading-[1.5] text-ink-muted">
                {tr(
                  lang,
                  "Войдите, чтобы задать вопрос помощнику.",
                  "Sign in to ask the assistant a question.",
                )}
              </p>
            </div>
            <PrimaryPill onClick={() => openAuth()}>
              {tr(lang, "Войти", "Sign in")}
            </PrimaryPill>
          </div>
        </InteractiveCard>
      )}
    </div>
  );
}

function AssistantSessionView() {
  const { lang, aiHistory, askCustomQuestion, ssoUser, selectedGroupName, openDialog } = usePortal();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [aiHistory.length, asking]);

  const send = async (input: string) => {
    const clean = input.trim();
    if (!clean || asking) return;
    setPendingQuestion(clean);
    setAsking(true);
    try {
      await askCustomQuestion(clean);
    } finally {
      setAsking(false);
      setPendingQuestion(null);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!question.trim() || asking) return;
    void send(question);
    setQuestion("");
  };

  const insertCatalogPrefix = () => {
    const prefix = tr(lang, "Каталог: ", "Library: ");
    setQuestion((prev) => {
      const trimmed = prev.trimStart();
      if (/^(?:Каталог|Library):/i.test(trimmed)) return prev;
      return `${prefix}${trimmed}`;
    });
    inputRef.current?.focus();
  };

  const firstName = ssoUser?.displayName?.trim().split(/\s+/)[0] ?? "";
  const replyCountLabel =
    lang === "ru"
      ? `${aiHistory.length} ${pluralRu(aiHistory.length, "ответ", "ответа", "ответов")}`
      : `${aiHistory.length} ${aiHistory.length === 1 ? "reply" : "replies"}`;

  return (
    <InteractiveCard
      as="section"
      rim
      dotGrid
      tilt={false}
      accent="blue"
      padded={false}
      className="overview-reveal relative flex flex-1 flex-col h-[calc(100dvh-205px)] min-h-[420px] lg:min-h-0 lg:h-full overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(62%_42%_at_50%_0%,var(--tint-blue),transparent_72%)] opacity-80"
      />

      <div className="relative z-10 shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline px-4 sm:px-7 py-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {selectedGroupName && (
            <button
              type="button"
              onClick={() => openDialog("group")}
              aria-label={tr(
                lang,
                `Учебная группа: ${selectedGroupName}. Изменить`,
                `Academic group: ${selectedGroupName}. Change`,
              )}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-inset/80 px-3 py-1 text-[12px] font-semibold text-ink transition-colors hover:bg-selected hover:text-accent-text cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{selectedGroupName}</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span>{tr(lang, "Расписание, преподаватели и библиотека", "Schedule, instructors & library")}</span>
          </span>
        </div>

        {aiHistory.length > 0 && (
          <Chip neutral className="tabular-num shrink-0">
            {replyCountLabel}
          </Chip>
        )}
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={tr(lang, "Диалог с помощником", "Assistant conversation")}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6 flex flex-col"
      >
        {aiHistory.length === 0 ? (
          <div className="m-auto w-full max-w-[740px] flex flex-col items-center gap-6 py-2">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="relative grid size-14 place-items-center overflow-hidden rounded-[20px] border border-glass-border bg-glass-strong shadow-glass">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,var(--tint-blue),var(--tint-violet)_80%)]"
                />
                <Sparkles className="relative size-6 text-accent-text" aria-hidden="true" />
              </div>
              <h2 className="text-center text-[24px] sm:text-[30px] font-bold leading-[1.18] tracking-[-0.03em] text-ink">
                {firstName
                  ? tr(lang, `Чем помочь сегодня, ${firstName}?`, `How can I help today, ${firstName}?`)
                  : tr(lang, "Чем помочь сегодня?", "How can I help today?")}
              </h2>
              <p className="text-center text-[14px] sm:text-[15px] leading-[1.5] text-ink-secondary max-w-[520px]">
                {tr(
                  lang,
                  "Подскажу расписание и аудитории, найду преподавателя или подберу учебники в библиотеке университета.",
                  "Ask about your classes, rooms, instructors, or find textbooks in the university library.",
                )}
              </p>
            </div>

            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((item) => {
                const promptText = word(lang, item.prompt);
                const Icon = item.Icon;
                return (
                  <InteractiveCard
                    key={item.id}
                    as="button"
                    accent={item.accent}
                    tilt={false}
                    padded={false}
                    disabled={asking}
                    onClick={() => void send(promptText)}
                    className="group flex items-start gap-3.5 rounded-[18px] px-4 py-3.5 text-left transition-opacity disabled:opacity-50"
                  >
                    <span
                      aria-hidden="true"
                      className={`grid size-9 shrink-0 place-items-center rounded-[12px] ${item.tintClass}`}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 grid gap-0.5">
                      <span
                        aria-hidden="true"
                        className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted"
                      >
                        {word(lang, item.eyebrow)}
                      </span>
                      <span className="text-[13.5px] font-semibold leading-[1.35] text-ink wrap-anywhere">
                        {promptText}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                      aria-hidden="true"
                    />
                  </InteractiveCard>
                );
              })}
            </div>

            {asking && (
              <div className="w-full flex flex-col gap-3 pt-1">
                {pendingQuestion && (
                  <div className="self-end max-w-[82%] rounded-[20px_6px_20px_20px] border border-glass-border bg-selected px-4 py-2.5 text-[14px] font-medium text-ink wrap-anywhere">
                    {pendingQuestion}
                  </div>
                )}
                <div
                  role="status"
                  className="glass-strong self-start inline-flex items-center gap-2 rounded-[6px_18px_18px_18px] px-4 py-2.5 text-[13px] text-ink-muted"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                  <span>{tr(lang, "Помощник готовит ответ...", "Assistant is thinking...")}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[820px] flex flex-col gap-4">
            {aiHistory.map((entry) => (
              <motion.div
                key={entry.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="grid gap-3"
              >
                <div className="justify-self-end max-w-[82%] rounded-[20px_6px_20px_20px] border border-glass-border bg-selected px-4 py-2.5 text-[14px] leading-[1.45] font-medium text-ink wrap-anywhere">
                  {entry.question}
                </div>
                {entry.status === "answered" ? (
                  <AssistantReplyCard reply={entry.reply} />
                ) : (
                  <StateBlock
                    variant="error"
                    message={mapApiErrorMessage(entry.code, lang)}
                    requestId={entry.requestId}
                    action={
                      entry.code === "unauthorized" && (
                        <PrimaryPill onClick={() => openAuth()}>
                          {tr(lang, "Войти", "Sign in")}
                        </PrimaryPill>
                      )
                    }
                  />
                )}
              </motion.div>
            ))}

            {asking && (
              <div className="grid gap-3">
                {pendingQuestion && (
                  <div className="justify-self-end max-w-[82%] rounded-[20px_6px_20px_20px] border border-glass-border bg-selected px-4 py-2.5 text-[14px] leading-[1.45] font-medium text-ink wrap-anywhere">
                    {pendingQuestion}
                  </div>
                )}
                <div
                  role="status"
                  className="glass-strong self-start inline-flex items-center gap-2 rounded-[6px_18px_18px_18px] px-4 py-2.5 text-[13px] text-ink-muted"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                  <span>{tr(lang, "Помощник готовит ответ...", "Assistant is thinking...")}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative z-10 shrink-0 border-t border-hairline bg-glass/50 px-4 sm:px-7 py-3.5">
        <div className="mx-auto w-full max-w-[820px] flex flex-col gap-2.5">
          {aiHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {STARTER_PROMPTS.map((item) => {
                const promptText = word(lang, item.prompt);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={asking}
                    onClick={() => void send(promptText)}
                    className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px] !font-medium disabled:opacity-50"
                  >
                    {promptText}
                  </button>
                );
              })}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="glass-inset flex items-center gap-2 rounded-[22px] p-1.5 pl-4 shadow-glass"
          >
            <Sparkles className="hidden sm:block h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <label className="sr-only" htmlFor="burmalstu-ai-input">
              {tr(lang, "Спросить помощника", "Ask the assistant")}
            </label>
            <input
              ref={inputRef}
              id="burmalstu-ai-input"
              type="text"
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={tr(
                lang,
                "Спросите про пары, преподавателя или учебники…",
                "Ask about classes, instructors, or textbooks…",
              )}
              className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-ink placeholder:text-placeholder focus:outline-none"
            />
            <PrimaryPill
              type="submit"
              loading={asking}
              disabled={asking || !question.trim()}
              aria-label={tr(lang, "Спросить", "Ask")}
              className="!min-h-[38px] !px-3 sm:!px-4 shrink-0"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{tr(lang, "Спросить", "Ask")}</span>
            </PrimaryPill>
          </form>

          <p className="text-center text-[11.5px] text-ink-muted">
            {tr(lang, "Поиск по библиотеке НТБ — начните запрос с ", "Library search — start your query with ")}
            <button
              type="button"
              onClick={insertCatalogPrefix}
              className="font-semibold text-accent-text hover:underline cursor-pointer"
            >
              {tr(lang, "«Каталог:»", "“Library:”")}
            </button>
          </p>
        </div>
      </div>
    </InteractiveCard>
  );
}
