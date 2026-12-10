"use client";

import { useState } from "react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import type { PlanningPreferences } from "@/lib/api/workload";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const weekdays = [
  ["Понедельник", "Monday"], ["Вторник", "Tuesday"], ["Среда", "Wednesday"], ["Четверг", "Thursday"],
  ["Пятница", "Friday"], ["Суббота", "Saturday"], ["Воскресенье", "Sunday"],
] as const;
const field = "glass-inset rounded-[9px] px-2.5 py-2";

export function LivePlannerPreferences({ saved, lang, pending, onSave }: {
  saved: PlanningPreferences; lang: Language; pending: boolean; onSave: (value: PlanningPreferences) => void;
}) {
  const [value, setValue] = useState(saved);
  const [error, setError] = useState("");
  const windows = value.weeklyWindows;

  return <GlassPanel>
    <details>
      <summary className="cursor-pointer font-semibold">{tr(lang, "Удобное время для учёбы", "Preferred study time")}</summary>
      <form className="mt-3 grid gap-3" onSubmit={event => {
        event.preventDefault();
        if (windows.some(window => !window.start || !window.end || window.start >= window.end)) {
          setError(tr(lang, "Конец каждого окна должен быть позже начала.", "Each window must end after it starts."));
          return;
        }
        setError("");
        onSave({ ...value, timeZone: value.timeZone.trim() });
      }}>
        <fieldset disabled={pending} className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1">{tr(lang, "Часовой пояс (IANA)", "Time zone (IANA)")}
              <input required className={field} value={value.timeZone} maxLength={100} onChange={event => setValue({ ...value, timeZone: event.target.value })} />
            </label>
            <label className="grid gap-1">{tr(lang, "Дневной лимит, мин", "Daily limit, min")}
              <input required className={field} type="number" min={value.minBlockMinutes} max={1440} value={value.maxStudyMinutesPerDay}
                onChange={event => setValue({ ...value, maxStudyMinutesPerDay: event.target.valueAsNumber || 0 })} />
            </label>
            <label className="grid gap-1">{tr(lang, "Длительность блока, мин", "Block length, min")}
              <input required className={field} type="number" min={value.minBlockMinutes} max={720} value={value.preferredBlockMinutes}
                onChange={event => setValue({ ...value, preferredBlockMinutes: event.target.valueAsNumber || 0 })} />
            </label>
            <label className="grid gap-1">{tr(lang, "Перерыв, мин", "Break, min")}
              <input required className={field} type="number" min={0} max={180} value={value.breakMinutes}
                onChange={event => setValue({ ...value, breakMinutes: event.target.valueAsNumber || 0 })} />
            </label>
          </div>
          <div className="grid gap-2">
            {weekdays.map(([ru, en], index) => {
              const name = tr(lang, ru, en);
              return <div key={en} className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
                <span className="w-32 text-sm font-medium">{name}</span>
                {windows.map((window, position) => window.dayOfWeek === index + 1 && (
                  <div key={position} className="flex flex-wrap items-center gap-2">
                    <input type="time" required value={window.start} className={field} aria-label={`${name} · ${tr(lang, "начало", "start")} ${position + 1}`}
                      onChange={event => setValue({ ...value, weeklyWindows: windows.map((item, i) => i === position ? { ...item, start: event.target.value } : item) })} />
                    <input type="time" required value={window.end} className={field} aria-label={`${name} · ${tr(lang, "конец", "end")} ${position + 1}`}
                      onChange={event => setValue({ ...value, weeklyWindows: windows.map((item, i) => i === position ? { ...item, end: event.target.value } : item) })} />
                    <GlassPill type="button" onClick={() => setValue({ ...value, weeklyWindows: windows.filter((_, i) => i !== position) })}
                      aria-label={`${name} · ${tr(lang, "Убрать окно", "Remove window")} ${position + 1}`}>×</GlassPill>
                  </div>
                ))}
                <GlassPill type="button" disabled={windows.length >= 56} aria-label={`${name} · ${tr(lang, "Добавить окно", "Add window")}`}
                  onClick={() => setValue({ ...value, weeklyWindows: [...windows, { dayOfWeek: index + 1, start: "17:00", end: "18:00" }] })}>
                  {tr(lang, "Добавить окно", "Add window")}
                </GlassPill>
              </div>;
            })}
          </div>
          <div><PrimaryPill type="submit">{tr(lang, "Сохранить настройки", "Save preferences")}</PrimaryPill></div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  </GlassPanel>;
}
