"use client";

import { useEffect, useRef, useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { GlassModal } from "@/components/ui/GlassModal";
import { searchRecipients, type Recipient } from "@/lib/api/messages";
import { mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { PortalApiError } from "@/lib/api/client";
import type { Language, SsoRole } from "@/lib/schemas/portal";

const roles: Record<SsoRole, [string, string]> = {
  student: ["Студент", "Student"],
  teacher: ["Преподаватель", "Teacher"],
  lead: ["Староста", "Group representative"],
  admin: ["Администратор", "Administrator"],
};

type SearchResult =
  | { query: string; status: "ready"; items: Recipient[] }
  | { query: string; status: "error"; code: string };

export function NewConversation({ lang, onClose, onSelect }: {
  lang: Language;
  onClose: () => void;
  onSelect: (recipient: Recipient) => Promise<boolean>;
}) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState(false);
  const openingRef = useRef(false);
  const query = input.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchRecipients(query, { lang, signal: controller.signal });
        if (!controller.signal.aborted) setResult({ query, status: "ready", items });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ query, status: "error", code: error instanceof PortalApiError ? error.code : "upstream_unavailable" });
        }
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [lang, query, retry]);

  async function select(recipient: Recipient): Promise<void> {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(recipient.id);
    setOpenError(false);
    try {
      if (!(await onSelect(recipient))) setOpenError(true);
    } finally {
      openingRef.current = false;
      setOpening(null);
    }
  }

  const current = result?.query === query ? result : null;
  return (
    <GlassModal open title={tr(lang, "Новый диалог", "New conversation")}
      closeLabel={tr(lang, "Закрыть", "Close")} onClose={() => { if (!openingRef.current) onClose(); }}>
      <label className="grid gap-1 text-[13px] text-ink-secondary">
        {tr(lang, "Поиск по ФИО", "Search by full name")}
        <input type="search" value={input} disabled={Boolean(opening)} maxLength={100}
          autoComplete="off" className="glass-inset rounded-[10px] px-3 py-2.5 text-[14px] text-ink"
          onChange={(event) => {
            if (event.target.value.trim() !== query) setResult(null);
            setInput(event.target.value);
            setOpenError(false);
          }} />
      </label>
      {query.length < 2 ? (
        <p className="text-[13px] text-ink-muted">{tr(lang, "Введите минимум два символа.", "Enter at least two characters.")}</p>
      ) : !current ? (
        <p role="status" className="text-[13px] text-ink-muted">{tr(lang, "Поиск…", "Searching…")}</p>
      ) : current.status === "error" ? (
        <div className="grid gap-2">
          <p role="alert" className="text-[13px] text-danger">{mapApiErrorMessage(current.code, lang)}</p>
          <GlassPill className="justify-self-start" onClick={() => { setResult(null); setRetry(retry + 1); }}>
            {tr(lang, "Повторить поиск", "Retry search")}
          </GlassPill>
        </div>
      ) : current.items.length === 0 ? (
        <p role="status" className="text-[13px] text-ink-muted">{tr(lang, "Пользователи не найдены.", "No users found.")}</p>
      ) : (
        <ul className="grid max-h-[50dvh] gap-1.5 overflow-y-auto">
          {current.items.map((item) => (
            <li key={item.id}>
              <button type="button" disabled={Boolean(opening)} onClick={() => void select(item)}
                className="glass-inset grid w-full gap-0.5 rounded-[10px] px-3 py-2 text-left hover:bg-selected disabled:opacity-60 cursor-pointer">
                <span className="text-[14px] font-semibold text-ink">{item.fullName}</span>
                <span className="text-[12px] text-ink-muted">
                  {word(lang, roles[item.role])}{item.groupName && ` · ${item.groupName}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {opening && (
        <p role="status" className="text-[13px] text-ink-muted">{tr(lang, "Открываем диалог…", "Opening conversation…")}</p>
      )}
      {openError && (
        <p role="alert" className="text-[13px] text-danger">
          {tr(lang, "Не удалось открыть диалог. Выберите собеседника ещё раз.", "Could not open the conversation. Select the recipient again.")}
        </p>
      )}
    </GlassModal>
  );
}
