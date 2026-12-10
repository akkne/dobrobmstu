"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import { fetchTelegramPasswordResetUrl, resetPasswordSso } from "@/lib/api/sso";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import { AccessSupportForm } from "./AccessSupportForm";

type Props = { lang: Language; fieldClass: string; onReset: () => void };

export function PasswordRecovery({ lang, fieldClass, onReset }: Props) {
  const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get("reset"));
  const [support, setSupport] = useState(() => new URLSearchParams(location.search).get("support") === "1");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const url = new URL(location.href);
    if (new URLSearchParams(url.hash.slice(1)).has("reset")) {
      url.hash = "";
      history.replaceState(history.state, "", url);
    }
    return () => request.current?.abort();
  }, []);

  function showSupport(next: boolean) {
    const url = new URL(location.href);
    if (next) url.searchParams.set("support", "1");
    else url.searchParams.delete("support");
    history.replaceState(history.state, "", url);
    setError(null);
    setSupport(next);
  }

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setPending(true);
    try {
      await action(controller.signal);
    } catch (failure) {
      if (controller.signal.aborted) return;
      const code = failure instanceof PortalApiError ? failure.code : "upstream_unavailable";
      if (code === "invalid_token") {
        setToken(null);
        setPassword("");
        setConfirmation("");
      }
      setError(code);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  async function openTelegram(signal: AbortSignal) {
    const url = await fetchTelegramPasswordResetUrl(lang, signal);
    if (!url) {
      setError("telegram_unavailable");
      return;
    }
    if (!signal.aborted) location.assign(url);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || request.current) return;
    if (password !== confirmation) {
      setError("password_mismatch");
      return;
    }
    void run(async (signal) => {
      await resetPasswordSso(token, password, lang, signal);
      if (!signal.aborted) onReset();
    });
  }

  const message = error === "invalid_token"
    ? tr(lang, "Ссылка недействительна или истекла. Запросите новую в Telegram.", "This link is invalid or has expired. Request a new one in Telegram.")
    : error === "password_mismatch"
      ? tr(lang, "Пароли не совпадают.", "The passwords don’t match.")
      : error === "telegram_unavailable"
        ? tr(lang, "Восстановление через Telegram сейчас недоступно.", "Password reset via Telegram is currently unavailable.")
        : error ? mapApiErrorMessage(error, lang) : "";

  if (support) {
    return <AccessSupportForm lang={lang} fieldClass={fieldClass} onBack={() => showSupport(false)} />;
  }

  const alert = message && <p id="recovery-error" role="alert" className="text-[13px] text-danger">{message}</p>;
  if (token) {
    return (
      <form className="grid gap-3" aria-busy={pending} onSubmit={submit}>
        <label className="grid gap-1 text-[13px] text-ink-secondary">
          {tr(lang, "Новый пароль", "New password")}
          <input type="password" autoComplete="new-password" value={password}
            onChange={(event) => setPassword(event.target.value)} className={fieldClass}
            minLength={12} maxLength={128} required disabled={pending}
            aria-describedby="recovery-password-hint" />
          <span id="recovery-password-hint" className="text-ink-muted">
            {tr(lang, "От 12 символов", "At least 12 characters")}
          </span>
        </label>
        <label className="grid gap-1 text-[13px] text-ink-secondary">
          {tr(lang, "Повторите пароль", "Confirm password")}
          <input type="password" autoComplete="new-password" value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)} className={fieldClass}
            minLength={12} maxLength={128} required disabled={pending}
            aria-invalid={error === "password_mismatch"}
            aria-describedby={error === "password_mismatch" ? "recovery-error" : undefined} />
        </label>
        {alert}
        <PrimaryPill type="submit" loading={pending} className="justify-center">
          {pending ? tr(lang, "Сохраняем…", "Saving…") : tr(lang, "Сохранить новый пароль", "Save new password")}
        </PrimaryPill>
      </form>
    );
  }

  return (
    <div className="grid gap-3">
      <p className="text-[13px] text-ink-secondary">
        {tr(lang, "Если Telegram привязан к аккаунту, откройте бота и нажмите Start, чтобы получить ссылку для сброса пароля.",
          "If Telegram is linked to your account, open the bot and tap Start to get a password reset link.")}
      </p>
      {alert}
      <PrimaryPill loading={pending} onClick={() => void run(openTelegram)} className="justify-center">
        {pending ? tr(lang, "Открываем Telegram…", "Opening Telegram…") : tr(lang, "Открыть Telegram", "Open Telegram")}
      </PrimaryPill>
      <p className="text-[13px] text-ink-secondary">
        {tr(lang, "Если привязки нет или Telegram недоступен, оставьте заявку в ИТ-поддержку.",
          "If Telegram is unlinked or you can’t access it, send a request to IT support.")}
      </p>
      <GlassPill disabled={pending} onClick={() => showSupport(true)} className="justify-center">
        {tr(lang, "Оставить заявку в поддержку", "Contact support")}
      </GlassPill>
    </div>
  );
}
