"use client";

import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import { fetchTelegramLinkStatus, issueTelegramLink } from "@/lib/api/sso";
import { openAuth } from "@/lib/auth-navigation";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export function TelegramLinkButton({ lang }: { lang: Language }) {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "unavailable" | "error">("idle");

  useEffect(() => () => pending.current?.abort(), []);

  async function connect() {
    if (pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setState("loading");
    try {
      const linked = await fetchTelegramLinkStatus(lang, signal);
      const url = linked ? `/notifications?lang=${lang}` : await issueTelegramLink(lang, signal);
      if (!signal.aborted) {
        window.location.assign(url);
        setState("idle");
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof PortalApiError && error.status === 401) {
        setState("idle");
        openAuth();
        return;
      }
      setState(error instanceof PortalApiError && error.code === "telegram_unavailable" ? "unavailable" : "error");
    } finally {
      pending.current = null;
    }
  }

  return (
    <div className="grid gap-1">
      <GlassPill disabled={state === "loading"} onClick={connect}>
        <Send className="h-4 w-4" aria-hidden="true" />
        {state === "loading"
          ? tr(lang, "Открываем Telegram…", "Opening Telegram…")
          : tr(lang, "Подключить Telegram", "Connect Telegram")}
      </GlassPill>
      {(state === "unavailable" || state === "error") && (
        <p className="max-w-[200px] text-[12px] text-danger" role="alert">
          {state === "unavailable"
            ? tr(lang, "Подключение Telegram пока недоступно.", "Telegram linking is currently unavailable.")
            : tr(lang, "Не удалось открыть Telegram. Повторите попытку.", "Couldn’t open Telegram. Try again.")}
        </p>
      )}
    </div>
  );
}
