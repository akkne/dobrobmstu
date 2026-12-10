"use client";

import { Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PrimaryPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import { lessonInvitationPath } from "@/lib/api/teaching";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

function message(lang: Language, code: string): string {
  switch (code) {
    case "room_not_started": return tr(lang, "Преподаватель ещё не начал конференцию.", "The instructor has not started the conference yet.");
    case "room_closed": return tr(lang, "Конференция завершена.", "The conference has ended.");
    case "unauthorized": return tr(lang, "Войдите снова.", "Sign in again.");
    case "lesson_unavailable":
    case "forbidden":
    case "not_found": return tr(lang, "Для этого занятия конференция недоступна.", "A conference is unavailable for this class.");
    default: return tr(lang, "Не удалось подключиться. Попробуйте ещё раз.", "Could not connect. Please try again.");
  }
}

export function JoinLessonConference({ lessonId, lang }: { lessonId: string; lang: Language }) {
  const active = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  async function join() {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setLoading(true);
    setError("");
    try {
      const path = await lessonInvitationPath(lessonId, lang, request.signal);
      if (!request.signal.aborted) location.assign(path);
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof PortalApiError ? failure.code : "unavailable");
    } finally {
      if (!request.signal.aborted) setLoading(false);
      active.current = null;
    }
  }

  return <div className="grid justify-items-start gap-2">
    <PrimaryPill loading={loading} onClick={() => void join()}>
      <Video className="size-4" aria-hidden="true" />
      {tr(lang, "Подключиться к конференции", "Join conference")}
    </PrimaryPill>
    {error && <p role="alert" className="text-sm text-ink-muted">{message(lang, error)}</p>}
  </div>;
}
