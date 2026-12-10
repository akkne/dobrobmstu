"use client";

import { useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { connectIntegration, directionSchema, type IntegrationProvider } from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { directionLabel, integrationError } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

export function ProviderOnboarding({ provider, lang, connectionId, onClose, onConnected }: {
  provider: IntegrationProvider;
  lang: Language;
  connectionId?: string;
  onClose: () => void;
  onConnected: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submissionKey = useRef<string | null>(null);
  const apple = provider.authKind === "app_specific_password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const direction = directionSchema.safeParse(fields.get("direction"));
    const body = apple
      ? { email: String(fields.get("email")), appSpecificPassword: String(fields.get("password")) }
      : { requestedDirection: direction.success ? direction.data : "import_only" as const };
    setBusy(true);
    setError(null);
    const key = submissionKey.current ?? crypto.randomUUID();
    submissionKey.current = key;
    try {
      const result = await connectIntegration(provider, body, lang, connectionId, key);
      if (result.flow === "oauth_redirect") {
        window.location.assign(result.authorizationUrl);
      } else {
        form.reset();
        onConnected();
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} onChange={() => { submissionKey.current = null; }} className="grid gap-3 border-t border-hairline pt-4">
      {apple ? (
        <>
          <ol className="ml-5 list-decimal space-y-1 text-[13px] text-ink-secondary">
            <li>{tr(lang, "Включите двухфакторную аутентификацию для Apple Account.", "Enable two-factor authentication for your Apple Account.")}</li>
            <li>
              <a className="text-accent-text underline" href="https://account.apple.com/" target="_blank" rel="noreferrer">Apple Account</a>
              {" · "}{tr(lang, "Вход и безопасность → Пароли приложений", "Sign-In and Security → App-Specific Passwords")}
            </li>
            <li>{tr(lang, "Создайте пароль приложения для портала.", "Create an app-specific password for the portal.")}</li>
            <li>{tr(lang, "Введите адрес и новый пароль приложения ниже.", "Enter your email and new app-specific password below.")}</li>
          </ol>
          <label className="grid gap-1 text-[13px] text-ink">
            {tr(lang, "Почта Apple Account", "Apple Account email")}
            <input name="email" type="email" autoComplete="email" required maxLength={254}
              className="glass-inset rounded-lg px-3 py-2" />
          </label>
          <label className="grid gap-1 text-[13px] text-ink">
            {tr(lang, "Пароль приложения", "App-specific password")}
            <input name="password" type="password" autoComplete="off" required minLength={16} maxLength={19}
              className="glass-inset rounded-lg px-3 py-2" />
          </label>
        </>
      ) : (
        <label className="grid gap-1 text-[13px] text-ink">
          {tr(lang, "Доступ к календарю", "Calendar access")}
          <select name="direction" defaultValue="import_only" className="glass-inset rounded-lg px-3 py-2">
            {provider.supportedDirections.map((direction) => (
              <option key={direction} value={direction}>{directionLabel(direction, lang)}</option>
            ))}
          </select>
        </label>
      )}
      <p className="text-[13px] text-ink-secondary">
        {tr(lang,
          "Импорт переносит данные событий в портал. Экспорт передаёт название, время, описание, место и правила повторения выбранному провайдеру.",
          "Import copies event data into the portal. Export shares the title, time, description, location, and recurrence with the selected provider.")}
      </p>
      {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
      <div className="flex flex-wrap gap-2">
        <PrimaryPill type="submit" loading={busy}>
          {apple ? tr(lang, "Проверить и подключить", "Verify and connect") : tr(lang, "Продолжить в Google", "Continue to Google")}
        </PrimaryPill>
        <GlassPill onClick={onClose} disabled={busy}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
      </div>
    </form>
  );
}
