"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import { createAccessRequest, supportError } from "@/lib/api/support";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

type Props = { lang: Language; fieldClass: string; onBack: () => void };
type Submission = { contactEmail: string; description: string; key: string };

export function AccessSupportForm({ lang, fieldClass, onBack }: Props) {
  const [email, setEmail] = useState("");
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const submission = useRef<Submission | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || receipt) return;
    const contactEmail = email.trim();
    const text = description.trim();
    if (!text) {
      setFailure({ error: new PortalApiError(400, "invalid_ticket", "") });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    try {
      if (submission.current?.contactEmail !== contactEmail || submission.current.description !== text) {
        submission.current = { contactEmail, description: text, key: crypto.randomUUID() };
      }
      const id = await createAccessRequest({ contactEmail, description: text }, lang, submission.current.key, controller.signal);
      if (!controller.signal.aborted) setReceipt(id);
    } catch (error) {
      if (!controller.signal.aborted) setFailure({ error });
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="grid gap-3">
      <h2 className="text-[16px] font-semibold text-ink">{tr(lang, "Заявка в ИТ-поддержку", "IT support request")}</h2>
      {receipt ? (
        <div role="status" className="grid gap-1 text-[13px]">
          <p className="text-success">{tr(lang, "Заявка принята.", "Your request was received.")}</p>
          <p className="text-ink-secondary">
            {tr(lang, "Номер заявки", "Request ID")} <span className="break-all font-mono">{receipt}</span>
          </p>
        </div>
      ) : (
        <form className="grid gap-3" aria-busy={pending} onSubmit={submit}>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Email для ответа", "Contact email")}
            <input type="email" autoComplete="email" required maxLength={254} value={email}
              onChange={(event) => setEmail(event.target.value)} className={fieldClass} disabled={pending} />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Опишите проблему со входом", "Describe the sign-in issue")}
            <textarea required maxLength={400} rows={3} value={description}
              onChange={(event) => setDescription(event.target.value)} className={fieldClass} disabled={pending}
              aria-describedby="access-request-hint" />
            <span id="access-request-hint" className="text-ink-muted">
              {tr(lang, "Если email аккаунта отличается, укажите его. Не указывайте пароли и коды.", "Include your account email if it differs. Keep passwords and codes private.")}
            </span>
          </label>
          {failure && <p role="alert" className="text-[13px] text-danger">{supportError(failure.error, lang)}</p>}
          <PrimaryPill type="submit" loading={pending} className="justify-center">
            {pending ? tr(lang, "Отправляем…", "Sending…") : tr(lang, "Отправить заявку", "Send request")}
          </PrimaryPill>
        </form>
      )}
      <GlassPill onClick={onBack} disabled={pending} className="justify-center">
        {tr(lang, "Назад к восстановлению", "Back to password recovery")}
      </GlassPill>
    </div>
  );
}
