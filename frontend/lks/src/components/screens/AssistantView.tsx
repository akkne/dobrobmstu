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
import {
  buildContextualAssistantAnswer,
  buildPresetAssistantAnswer,
} from "@/lib/domain/assistant";
import { QUICK_PROMPTS } from "@/lib/domain/demo-data";
import { tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

const LIVE_PROMPTS: [string, string][] = [
  ["Когда у меня ближайшая пара?", "When is my next class?"],
  ["Кто ведёт ближайшую пару?", "Who teaches my next class?"],
  ["Какое расписание на завтра?", "What is tomorrow’s schedule?"],
  ["Каталог: линейная алгебра", "Library: линейная алгебра"],
];

export function AssistantView() {
  const { authMode, ssoUser } = usePortal();
  const sessionKey = `${authMode}:${ssoUser?.id ?? "anon"}`;
  return <AssistantSessionView key={sessionKey} />;
}

function AssistantSessionView() {
  const {
    lang,
    group,
    lessons,
    pendingTasks,
    aiHistory,
    askPrompt,
    askCustomQuestion,
    authMode,
  } = usePortal();

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [aiHistory.length, asking]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (!clean || asking) return;
    setQuestion("");
    setAsking(true);
    try {
      await askCustomQuestion(clean);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 min-h-[calc(100dvh-195px)] lg:h-[calc(100dvh-195px)]">
      <PageHeader
        title={tr(lang, "AI-помощник", "AI Assistant")}
        actions={
          <>
            <Chip neutral>
              <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {authMode === "live"
                ? tr(lang, "Контекстный сервис", "Live context")
                : tr(lang, "Демоконтекст", "Demo context")}
            </Chip>
            <Link href="/tickets" className="btn-glass-pill">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Обращения", "Tickets")}</span>
            </Link>
          </>
        }
      />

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
            className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3"
          >
            {aiHistory.length === 0 ? (
              <div className="my-auto">
                <StateBlock
                  variant="empty"
                  icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                  title={tr(lang, "Спросите о расписании или кампусе", "Ask about timetable or campus")}
                  message={tr(
                    lang,
                    "Выберите быстрый вопрос справа или введите свой запрос ниже.",
                    "Pick a quick question on the right or ask your own question below.",
                  )}
                />
              </div>
            ) : (
              aiHistory.map((entry) => {
                const reply = entry.liveReply
                  ? undefined
                  : entry.promptIndex < 4
                    ? buildPresetAssistantAnswer({
                        index: entry.promptIndex,
                        question: entry.question,
                        lang,
                        group,
                        lessons,
                        pendingTasks,
                      })
                    : buildContextualAssistantAnswer({
                        question: word(lang, entry.question),
                        lang,
                        group,
                        lessons,
                        pendingTasks,
                      });

                return (
                  <motion.div
                    key={entry.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="grid gap-2.5"
                  >
                    <div className="justify-self-end max-w-[85%] rounded-[16px_6px_16px_16px] bg-selected px-3.5 py-2.5 text-[14px] font-medium text-ink wrap-anywhere">
                      {word(lang, entry.question)}
                    </div>
                    <AssistantReplyCard
                      reply={reply}
                      liveText={entry.liveReply?.text}
                      liveSources={entry.liveReply?.sources}
                      liveAction={entry.liveReply?.action ?? null}
                    />
                  </motion.div>
                );
              })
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
                "Например: что задано по анализу или где ауд. 637к?",
                "E.g. what’s due next or where is room 637k?",
              )}
              className="glass-inset min-w-[200px] flex-1 rounded-full px-4 py-2.5 text-[14px] text-ink"
            />
            <PrimaryPill type="submit" loading={asking} disabled={!question.trim()}>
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
            {(authMode === "live" ? LIVE_PROMPTS : QUICK_PROMPTS).map((pair, idx) => (
              <InteractiveCard
                key={pair[1]}
                as="button"
                accent="blue"
                tilt={false}
                padded={false}
                onClick={() => {
                  if (authMode === "live") void askCustomQuestion(word(lang, pair));
                  else askPrompt(idx, pair);
                }}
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
                authMode === "live"
                  ? "Для поиска по НТБ укажите название, автора, тему или ISBN после «Каталог:»."
                  : "Можно спросить про конкретную пару, аудиторию, дедлайн или проблему в корпусе — помощник предложит черновик обращения.",
                authMode === "live"
                  ? "For library search, enter a title, author, subject or ISBN after ‘Library:’."
                  : "Ask about a class, classroom, deadline, or campus issue — the assistant can draft a support ticket for confirmation.",
              )}
            </p>
          </div>
          </InteractiveCard>
        </aside>
      </div>
    </div>
  );
}
