"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PrimaryPill, GlassPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PortalApiError } from "@/lib/api/client";
import { loadPreferences, notificationTypes, savePreferences, type NotificationPreferences } from "@/lib/api/notification-preferences";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const labels = {
  classStart: ["Начало занятий", "Class reminders"],
  scheduleChange: ["Переносы, отмены и аудитории", "Rescheduling, cancellations and rooms"],
  grades: ["Баллы и оценки", "Grades and scores"],
  event: ["Мероприятия", "Events"],
  deadline: ["Сроки сдачи", "Deadlines"],
  digest: ["Сводка расписания", "Timetable digest"],
} as const;

export function NotificationPreferencesCard({ lang }: { lang: Language }) {
  const [prefs, setPrefs] = useState<NotificationPreferences>();
  const [state, setState] = useState<"loading" | "ready" | "loadError" | "saving" | "saved" | "saveError" | "conflict">("loading");
  const [load, setLoad] = useState({ lang, attempt: 0 });

  useEffect(() => {
    const controller = new AbortController();
    loadPreferences(load.lang, controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setPrefs(value);
        setState("ready");
      }
    }).catch(() => { if (!controller.signal.aborted) setState("loadError"); });
    return () => controller.abort();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prefs || state === "saving") return;
    const data = new FormData(event.currentTarget);
    const types = { ...prefs.types };
    for (const type of notificationTypes) {
      types[type] = { enabled: data.has(type), leadMinutes: Number(data.get(type + "-minutes")) };
    }
    setState("saving");
    try {
      setPrefs(await savePreferences(lang, { revision: prefs.revision, types }));
      setState("saved");
    } catch (error) {
      setState(error instanceof PortalApiError && error.status === 409 ? "conflict" : "saveError");
    }
  }

  return (
    <InteractiveCard rim tilt={false} accent="blue" className="grid gap-3">
      <h2 className="text-[17px] font-semibold text-ink">{tr(lang, "Уведомления", "Notifications")}</h2>
      <p className="text-sm text-ink-secondary">{tr(lang,
        "Выберите типы для ленты, привязанного Telegram и устройств с включённым push.",
        "Choose what appears in your feed, linked Telegram chat and on devices with push enabled.")}</p>
      {state === "loading" && <p role="status">{tr(lang, "Загрузка…", "Loading…")}</p>}
      {state === "loadError" && <p role="alert">{tr(lang, "Не удалось загрузить настройки.", "Could not load preferences.")}</p>}
      {state === "conflict" && <p role="alert">{tr(lang, "Настройки изменились. Загрузите актуальную версию.", "Preferences changed. Reload the latest version.")}</p>}
      {(state === "loadError" || state === "conflict") && <GlassPill onClick={() => {
        setPrefs(undefined);
        setState("loading");
        setLoad({ lang, attempt: load.attempt + 1 });
      }}>{tr(lang, "Загрузить снова", "Reload preferences")}</GlassPill>}
      {prefs && <form key={prefs.revision} onSubmit={save} onChange={() => setState("ready")}>
        <fieldset disabled={state === "saving" || state === "conflict"} className="grid gap-3">
          {notificationTypes.map((type) => {
            const label = labels[type][lang === "ru" ? 0 : 1];
            return <div key={type} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name={type} defaultChecked={prefs.types[type].enabled} />{label}
              </label>
              <label className="flex items-center gap-2 text-ink-secondary">
                {tr(lang, "За сколько минут", "Minutes before")}
                <input className="glass-inset w-20 rounded px-2 py-1" type="number" min={0} max={1440} required
                  name={type + "-minutes"} aria-label={tr(lang, label + ", за сколько минут", label + ", minutes before")}
                  defaultValue={prefs.types[type].leadMinutes} />
              </label>
            </div>;
          })}
          <div><PrimaryPill type="submit" loading={state === "saving"}>{tr(lang, "Сохранить уведомления", "Save notification preferences")}</PrimaryPill></div>
        </fieldset>
        {state === "saved" && <p role="status">{tr(lang, "Настройки сохранены.", "Preferences saved.")}</p>}
        {state === "saveError" && <p role="alert">{tr(lang, "Не удалось сохранить. Попробуйте ещё раз.", "Could not save preferences. Try again.")}</p>}
      </form>}
    </InteractiveCard>
  );
}
