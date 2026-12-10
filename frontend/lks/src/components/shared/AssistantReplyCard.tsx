"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarDays, ChevronRight, Sparkles, Ticket, UserRound } from "lucide-react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import { setAssistantHandoff } from "@/lib/assistant-planning-handoff";
import type { AssistantReply, AssistantSource } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function AssistantReplyCard({
  reply,
  question,
}: {
  reply: AssistantReply;
  question: string;
}) {
  const router = useRouter();
  const { lang } = usePortal();

  const handleSourceClick = (src: AssistantSource) => {
    if (src.kind === "lesson") {
      router.push(`/lesson/${encodeURIComponent(src.id)}`);
    } else if (src.kind === "room") {
      router.push(`/room/${encodeURIComponent(src.id)}`);
    } else if (src.kind === "task" || src.kind === "study") {
      router.push("/study");
    } else {
      router.push("/calendar");
    }
  };

  return (
    <div className="glass-strong self-start max-w-[88%] rounded-[6px_18px_18px_18px] px-4 py-3 flex items-start gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[10px] bg-selected text-accent">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="grid gap-2 min-w-0">
        <span className="text-[11.5px] font-semibold text-ink-muted">
          {tr(lang, "AI-помощник", "AI Assistant")}
        </span>
        <p className="text-[14px] leading-[1.55] font-medium text-ink whitespace-pre-line wrap-anywhere">
          {reply.text}
        </p>

        {reply.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {reply.sources.map((src) => {
              if (src.kind === "planner" && reply.intent === "workload_plan") {
                return (
                  <Link key="planner" className="btn-glass-pill" href="/planner"
                    onClick={() => setAssistantHandoff({ intent: "workload_plan", text: question })}>
                    {tr(lang, "Открыть планировщик", "Open planner")}
                  </Link>
                );
              }
              if (src.kind === "teacher" && src.href && /^\/api\/v1\/teachers\/[A-Za-z0-9_.-]+$/.test(src.href)) {
                return (
                  <Link key={`teacher-${src.id}`} href={src.href} target="_blank" rel="noopener noreferrer" className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px] min-w-0 max-w-full">
                    <UserRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span className="truncate">{src.label || tr(lang, "Карточка преподавателя", "Teacher record")}</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                );
              }
              if (src.kind === "book") {
                if (!src.href || !/^https:\/\/library\.bmstu\.ru\/Catalog\/Details\/(?:[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_-]+$/.test(src.href)) return null;
                return (
                  <Link key={`book-${src.id}`} href={src.href} target="_blank" rel="noopener noreferrer" className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px] min-w-0 max-w-full">
                    <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span className="truncate">{src.label || tr(lang, "Карточка НТБ", "Library record")}</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                );
              }
              return (
                <GlassPill
                  key={`${src.kind}-${src.id}`}
                  className="!min-h-[30px] !px-3 !text-[12px] bg-accent-soft text-accent-text min-w-0 max-w-full"
                  onClick={() => handleSourceClick(src)}
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="truncate">{src.label || src.id}</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </GlassPill>
              );
            })}
          </div>
        )}

        {reply.action && (
          <div className="glass-inset rounded-[14px] p-3 grid gap-2">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-accent-text">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{reply.action.service}</span>
            </div>
            <p className="text-[13px] text-ink wrap-anywhere">
              <strong>{tr(lang, "Место:", "Location:")}</strong> {reply.action.location}
            </p>
            <p className="text-[13px] text-ink-secondary wrap-anywhere">{reply.action.description}</p>
            <div>
              <PrimaryPill
                className="!min-h-[34px] !text-[12px]"
                onClick={() => router.push("/tickets")}
              >
                {tr(lang, "Открыть обращения", "Open support tickets")}
              </PrimaryPill>
            </div>
          </div>
        )}

        {reply.intent && !reply.sources.some((source) => source.kind === "planner") && (
          <div>
            <Link
              className="btn-glass-pill"
              href="/planner"
              onClick={() => setAssistantHandoff({ intent: reply.intent!, text: question })}
            >
              {reply.intent === "create_event"
                ? tr(lang, "Перейти к событию", "Continue to event")
                : tr(lang, "Открыть планировщик", "Open planner")}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
