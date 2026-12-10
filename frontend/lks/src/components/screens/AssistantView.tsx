"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronRight, Loader2, Send, Sparkles, Ticket, Zap } from "lucide-react";
import { AssistantReplyCard } from "@/components/shared/AssistantReplyCard";
import { Chip } from "@/components/ui/Badges";
import { PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { openAuth } from "@/lib/auth-navigation";
import { mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

const LIVE_PROMPTS: [string, string][] = [
  ["Во сколько начинается следующая пара?", "When is my next class?"],
  ["Кто ведёт ближайшую пару?", "Who teaches my next class?"],
  ["Какое расписание на завтра?", "What is tomorrow’s schedule?"],
  ["Каталог: линейная алгебра", "Library: линейная алгебра"],
  ["Распредели мою учебную нагрузку на неделю", "Plan my workload for this week"],
  ["Добавь событие: завтра в 18:00 тренировка", "Add an event: training tomorrow at 6 PM"],
];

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
        <StateBlock
          variant="empty"
          icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          message={tr(lang, "Войдите, чтобы задать вопрос помощнику.", "Sign in to ask the assistant a question.")}
          action={
            <PrimaryPill onClick={() => openAuth()}>
              {tr(lang, "Войти", "Sign in")}
            </PrimaryPill>
          }
        />
      )}
    </div>
  );
}

function AssistantSessionView() {
  const { lang, aiHistory, askCustomQuestion } = usePortal();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [aiHistory.length, asking]);

  const send = async (input: string) => {
    const clean = input.trim();
    if (!clean || asking) return;
    setAsking(true);
    try {
      await askCustomQuestion(clean);
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!question.trim() || asking) return;
    void send(question);
    setQuestion("");
  };

  return (
    <div className="overview-reveal flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(260px,300px)] gap-4 items-stretch">
      <InteractiveCard
        as="section"
        rim
        dotGrid
        tilt={false}
        accent="blue"
        className="flex flex-col gap-3.5 min-h-[520px] lg:min-h-0 lg:h-full"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-hairline pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
              <Sparkles className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 className="truncate text-[16px] font-semibold text-ink">
              {tr(lang, "Диалог в текущей сессии", "Current session thread")}
            </h2>
          </div>
          <Chip neutral className="tabular-num shrink-0">
            {aiHistory.length}
          </Chip>
        </div>

        <div
          ref={logRef}
          role="log"
          aria-label={tr(lang, "Диалог с помощником", "Assistant conversation")}
          className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3"
        >
          {aiHistory.length === 0 ? (
            <div className="my-auto">
              <StateBlock
                variant="empty"
                icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                title={tr(lang, "Спросите о расписании, книгах или планировании нагрузки", "Ask about your timetable, library or workload planning")}
                message={tr(
                  lang,
                  "Помощник также подскажет, как распределить задачи и добавить личное событие.",
                  "The assistant can also route you to workload planning and personal events.",
                )}
              />
            </div>
          ) : (
            aiHistory.map((entry) => (
              <motion.div
                key={entry.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="grid gap-2.5"
              >
                <div className="justify-self-end max-w-[85%] rounded-[16px_6px_16px_16px] bg-selected px-3.5 py-2.5 text-[14px] font-medium text-ink wrap-anywhere">
                  {entry.question}
                </div>
                {entry.status === "answered" ? (
                  <AssistantReplyCard reply={entry.reply} question={entry.question} />
                ) : (
                  <StateBlock
                    variant="error"
                    message={mapApiErrorMessage(entry.code, lang)}
                    requestId={entry.requestId}
                    action={entry.code === "unauthorized" && (
                      <PrimaryPill onClick={() => openAuth()}>
                        {tr(lang, "Войти", "Sign in")}
                      </PrimaryPill>
                    )}
                  />
                )}
              </motion.div>
            ))
          )}

          {asking && (
            <div
              role="status"
              className="glass-strong self-start inline-flex items-center gap-2 rounded-[6px_16px_16px_16px] px-3.5 py-2.5 text-[13px] text-ink-muted"
            >
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              <span>{tr(lang, "Помощник готовит ответ...", "Assistant is thinking...")}</span>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="shrink-0 flex flex-wrap sm:flex-nowrap items-center gap-2 border-t border-hairline pt-3"
        >
          <label className="sr-only" htmlFor="burmalstu-ai-input">
            {tr(lang, "Спросить помощника", "Ask the assistant")}
          </label>
          <input
            id="burmalstu-ai-input"
            type="text"
            maxLength={300}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={tr(
              lang,
              "Например, кто ведёт ближайшую пару?",
              "For example, who teaches my next class?",
            )}
            className="glass-inset min-w-[200px] flex-1 rounded-full px-4 py-2.5 text-[14px] text-ink"
          />
          <PrimaryPill type="submit" loading={asking} disabled={asking || !question.trim()}>
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Спросить", "Ask")}</span>
          </PrimaryPill>
        </form>
      </InteractiveCard>

      <aside className="lg:h-full min-w-0">
        <InteractiveCard
          rim
          dotGrid
          tilt={false}
          accent="violet"
          className="flex flex-col gap-3 h-full"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <Zap className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 className="text-[16px] font-semibold text-ink">
              {tr(lang, "Быстрые вопросы", "Quick questions")}
            </h2>
          </div>

          <div className="grid gap-2.5">
            {LIVE_PROMPTS.map((pair) => (
              <InteractiveCard
                key={pair[1]}
                as="button"
                accent="blue"
                tilt={false}
                padded={false}
                disabled={asking}
                onClick={() => void send(word(lang, pair))}
                className="group flex items-center justify-between gap-2 rounded-[16px] px-3.5 py-3 text-[13px] font-medium text-ink"
              >
                <span className="wrap-anywhere">{word(lang, pair)}</span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-accent transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
            </InteractiveCard>
          ))}
        </div>

        <div className="mt-auto border-t border-hairline pt-3 grid gap-1.5 text-[12px] text-ink-muted">
          <p>
            {tr(
              lang,
              "Для поиска по НТБ укажите название, автора, тему или ISBN после «Каталог:».",
              "For library search, enter a title, author, subject or ISBN after ‘Library:’.",
            )}
          </p>
        </div>
        </InteractiveCard>
      </aside>
    </div>
  );
}
