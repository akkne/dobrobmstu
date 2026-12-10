"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Sparkles, Ticket } from "lucide-react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import type { AssistantAction, AssistantSource } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";
import type { OfflineAssistantReply } from "@/lib/domain/assistant";

export function AssistantReplyCard({
  reply,
  liveText,
  liveSources,
  liveAction,
}: {
  reply?: OfflineAssistantReply;
  liveText?: string;
  liveSources?: AssistantSource[];
  liveAction?: AssistantAction | null;
}) {
  const router = useRouter();
  const { lang, openDialog, submitTicket } = usePortal();

  const handleOfflineAction = () => {
    if (!reply) return;
    if (reply.widgetId) {
      openDialog("university-widget", reply.widgetId);
    } else if (reply.roomId) {
      router.push(`/room/${encodeURIComponent(reply.roomId)}`);
    } else if (reply.targetRoute === "retakes") {
      openDialog("retakes");
    } else if (reply.targetRoute?.startsWith("faculty:")) {
      openDialog("faculty-profile", reply.targetRoute.slice("faculty:".length));
    } else if (reply.lessonId) {
      router.push(`/lesson/${encodeURIComponent(reply.lessonId)}`);
    } else if (reply.targetRoute) {
      router.push(reply.targetRoute);
    }
  };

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

  const activeAction = reply?.action ?? liveAction ?? null;

  return (
    <div className="glass-strong self-start max-w-[88%] rounded-[6px_18px_18px_18px] px-4 py-3 flex items-start gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[10px] bg-selected text-accent">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="grid gap-2 min-w-0">
        {reply ? (
          <>
            <strong className="font-semibold text-ink wrap-anywhere">{reply.title}</strong>
            {reply.line && (
              <p className="text-[13px] text-ink-muted wrap-anywhere">
                {reply.line}
                {reply.room && (
                  <>
                    <br />
                    {reply.room}
                  </>
                )}
              </p>
            )}
            {reply.source && !activeAction && (
              <div>
                <GlassPill className="!min-h-[32px] !text-[12px]" onClick={handleOfflineAction}>
                  {reply.source}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </GlassPill>
              </div>
            )}
          </>
        ) : (
          <strong className="font-semibold text-ink whitespace-pre-line wrap-anywhere">{liveText}</strong>
        )}

        {liveSources && liveSources.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {liveSources.map((src) => {
              if (src.kind === "teacher" && src.href && /^\/api\/v1\/teachers\/[A-Za-z0-9_.-]+$/.test(src.href)) {
                return (
                  <Link key={`teacher-${src.id}`} href={src.href} target="_blank" rel="noopener noreferrer" className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px]">
                    {src.label || tr(lang, "Карточка преподавателя", "Teacher record")}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                );
              }
              if (src.kind === "book") {
                if (!src.href || !/^https:\/\/library\.bmstu\.ru\/Catalog\/Details\/(?:[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_-]+$/.test(src.href)) return null;
                return (
                  <Link key={`book-${src.id}`} href={src.href} target="_blank" rel="noopener noreferrer" className="btn-glass-pill !min-h-[30px] !px-3 !text-[12px]">
                    {src.label || tr(lang, "Карточка НТБ", "Library record")}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                );
              }
              return (
                <GlassPill
                  key={`${src.kind}-${src.id}`}
                  className="!min-h-[30px] !px-3 !text-[12px] bg-accent-soft text-accent-text"
                  onClick={() => handleSourceClick(src)}
                >
                  {src.label || src.id}
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </GlassPill>
              );
            })}
          </div>
        )}

        {activeAction && (
          <div className="glass-inset rounded-[14px] p-3 grid gap-2">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-accent-text">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{activeAction.service}</span>
            </div>
            <p className="text-[13px] text-ink wrap-anywhere">
              <strong>{tr(lang, "Место:", "Location:")}</strong> {activeAction.location}
            </p>
            <p className="text-[13px] text-ink-secondary wrap-anywhere">{activeAction.description}</p>
            <div>
              <PrimaryPill
                className="!min-h-[34px] !text-[12px]"
                onClick={() => {
                  void submitTicket({
                    service: activeAction.service,
                    location: activeAction.location,
                    description: activeAction.description,
                  }).then(() => router.push("/tickets"));
                }}
              >
                {tr(lang, "Подтвердить отправку", "Confirm & submit")}
              </PrimaryPill>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
