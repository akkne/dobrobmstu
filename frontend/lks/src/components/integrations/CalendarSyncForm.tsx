"use client";

import { useRef, useState, type FormEvent } from "react";
import { IntegrationEvents } from "@/components/integrations/IntegrationEvents";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import {
  conflictPolicySchema,
  directionSchema,
  requestCalendarSync,
  saveCalendarIntegration,
  type ConflictPolicy,
  type IntegrationCalendar,
} from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { directionLabel, integrationDate, integrationError, integrationStatus } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

const policyLabels: Record<ConflictPolicy, readonly [string, string]> = {
  external_wins_with_backup: ["Внешняя версия с резервной копией", "External version with backup"],
  field_merge: ["Объединить независимые правки", "Merge independent edits"],
  internal_wins: ["Версия портала с резервной копией", "Portal version with backup"],
  external_wins: ["Внешняя версия", "External version"],
  manual: ["Решать вручную", "Resolve manually"],
};

export function CalendarSyncForm({ connectionId, calendar, lang, paused, onJob, onChange }: {
  connectionId: string;
  calendar: IntegrationCalendar;
  lang: Language;
  paused: boolean;
  onJob: (id: string) => void;
  onChange: () => void;
}) {
  const config = calendar.syncConfig;
  const [enabled, setEnabled] = useState(config?.isEnabled ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keys = useRef<{ incremental?: string; full?: string }>({});
  const canWrite = calendar.capabilities.includes("calendarWrite");
  const unavailable = calendar.isDeletedUpstream || calendar.accessRole === "free_busy";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const direction = directionSchema.parse(fields.get("direction"));
    const conflictPolicy = conflictPolicySchema.parse(fields.get("policy"));
    setBusy(true);
    setError(null);
    try {
      const result = await saveCalendarIntegration(connectionId, calendar, {
        isEnabled: enabled,
        direction,
        conflictPolicy,
        automaticSync: fields.get("automatic") === "on",
        autoSyncIntervalMinutes: Number(fields.get("minutes")),
      }, lang);
      if (result.initialSyncJobId) onJob(result.initialSyncJobId);
      onChange();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function sync(full: boolean) {
    if (!config) return;
    if (full && !window.confirm(tr(lang, "Перечитать все события выбранного календаря?", "Read all events from this calendar again?"))) return;
    setBusy(true);
    setError(null);
    const type = full ? "full" : "incremental";
    try {
      keys.current[type] ??= crypto.randomUUID();
      onJob(await requestCalendarSync(config.id, full, lang, keys.current[type]));
      delete keys.current[type];
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-hairline p-3">
      <summary className="cursor-pointer break-words text-sm font-semibold text-ink">
        {calendar.displayName} · {unavailable ? tr(lang, "Недоступен", "Unavailable")
          : config?.isEnabled ? directionLabel(config.direction, lang) : tr(lang, "Синхронизация выключена", "Sync off")}
      </summary>
      {!unavailable && (
        <form onSubmit={save} className="mt-3 grid gap-3">
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            {tr(lang, "Синхронизировать этот календарь", "Sync this calendar")}
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-[13px] text-ink">
              {tr(lang, "Направление", "Direction")}
              <select name="direction" defaultValue={canWrite ? config?.direction ?? "import_only" : "import_only"}
                className="glass-inset w-full max-w-full min-w-0 rounded-lg px-3 py-2">
                {directionSchema.options.filter((direction) => canWrite || direction === "import_only").map((direction) => (
                  <option key={direction} value={direction}>{directionLabel(direction, lang)}</option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-[13px] text-ink">
              {tr(lang, "Обработка конфликтов", "Conflict policy")}
              <select name="policy" defaultValue={config?.conflictPolicy ?? "external_wins_with_backup"}
                className="glass-inset w-full max-w-full min-w-0 rounded-lg px-3 py-2">
                {conflictPolicySchema.options.map((policy) => <option key={policy} value={policy}>{tr(lang, ...policyLabels[policy])}</option>)}
              </select>
            </label>
          </div>
          {!canWrite && <p className="text-[13px] text-ink-secondary">
            {tr(lang, "Доступно чтение. Для экспорта нужны права записи и доступ провайдера.", "Read access is available. Export requires calendar write permission and provider consent.")}
          </p>}
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input name="automatic" type="checkbox" defaultChecked={config?.automaticSync ?? true} />
              {tr(lang, "Автоматическая синхронизация", "Automatic sync")}
            </label>
            <label className="grid gap-1 text-[13px] text-ink">
              {tr(lang, "Интервал, минут", "Interval in minutes")}
              <input name="minutes" type="number" min={5} max={1440} required defaultValue={config?.autoSyncIntervalMinutes ?? 15}
                className="glass-inset max-w-36 rounded-lg px-3 py-2" />
            </label>
          </div>
          <p className="text-[13px] text-ink-secondary">
            {tr(lang, "Последняя успешная синхронизация", "Last successful sync")} · {integrationDate(config?.lastSuccessAt, lang)}
          </p>
          {config?.syncPhase === "degraded" && <p role="status" className="text-sm text-ink">{integrationStatus("degraded", lang)}</p>}
          {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
          <div className="flex flex-wrap gap-2">
            <PrimaryPill type="submit" loading={busy}>{tr(lang, "Сохранить настройки", "Save sync settings")}</PrimaryPill>
            {config?.isEnabled && !paused && (
              <>
                <GlassPill disabled={busy} onClick={() => void sync(false)}>{tr(lang, "Синхронизировать сейчас", "Sync now")}</GlassPill>
                <GlassPill disabled={busy} onClick={() => void sync(true)}>{tr(lang, "Полная синхронизация", "Full sync")}</GlassPill>
              </>
            )}
          </div>
        </form>
      )}
      {config && <IntegrationEvents id={config.id} lang={lang}
        writable={config.isEnabled && config.direction !== "import_only" && canWrite && !paused && !unavailable} />}
    </details>
  );
}
