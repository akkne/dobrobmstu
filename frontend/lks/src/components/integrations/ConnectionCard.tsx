"use client";

import { useCallback, useState } from "react";
import { DangerPill, GlassPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { CalendarSyncForm } from "@/components/integrations/CalendarSyncForm";
import { ProviderOnboarding } from "@/components/integrations/ProviderOnboarding";
import { IntegrationHistory } from "@/components/integrations/IntegrationHistory";
import { useIntegrationQuery } from "@/components/integrations/useIntegrationQuery";
import {
  changeIntegrationStatus,
  deleteIntegration,
  disconnectIntegration,
  listIntegrationCalendars,
  type IntegrationConnection,
  type IntegrationProvider,
} from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { integrationError, integrationStatus } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

export function ConnectionCard({ connection, provider, lang, revision, onChange, onJob }: {
  connection: IntegrationConnection;
  provider?: IntegrationProvider;
  lang: Language;
  revision: number;
  onChange: () => void;
  onJob: (id: string) => void;
}) {
  const [reconnect, setReconnect] = useState(false);
  const [disconnect, setDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<"calendars" | "history" | null>(null);
  const canManage = connection.status !== "disconnected" && connection.status !== "disconnecting";

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChange();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassPanel className="grid gap-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold text-ink">{connection.externalAccountLabel}</h3>
          <p className="text-[13px] text-ink-secondary">{provider?.displayName ?? connection.providerKey}</p>
        </div>
        <span className="text-[13px] text-ink" role="status">{integrationStatus(connection.status, lang)}</span>
      </header>
      {connection.lastErrorCode && <p className="text-[13px] text-ink-secondary">{integrationStatus(connection.lastErrorCode, lang)}</p>}
      {provider?.isEnabled === false && canManage &&
        <p className="text-[13px] text-ink-secondary">{tr(lang, "Провайдер выключен в настройках портала.", "This provider is disabled in the portal.")}</p>}
      <div className="flex flex-wrap gap-2">
        <GlassPill aria-expanded={tab === "calendars"} onClick={() => setTab(tab === "calendars" ? null : "calendars")}>
          {tr(lang, "Календари", "Calendars")}
        </GlassPill>
        <GlassPill aria-expanded={tab === "history"} onClick={() => setTab(tab === "history" ? null : "history")}>
          {tr(lang, "История", "History")}
        </GlassPill>
        {(connection.status === "connected" || connection.status === "paused") && (
          <GlassPill disabled={busy} onClick={() => void act(() =>
            changeIntegrationStatus(connection.id, connection.status === "paused" ? "resume" : "pause", lang))}>
            {connection.status === "paused" ? tr(lang, "Возобновить", "Resume") : tr(lang, "Приостановить", "Pause")}
          </GlassPill>
        )}
        {canManage && provider?.isEnabled && <GlassPill aria-expanded={reconnect} onClick={() => setReconnect(!reconnect)}>
          {tr(lang, "Обновить доступ", "Reconnect")}
        </GlassPill>}
        {canManage && <DangerPill aria-expanded={disconnect} onClick={() => setDisconnect(!disconnect)}>
          {tr(lang, "Отключить", "Disconnect")}
        </DangerPill>}
        {connection.status === "disconnected" && <DangerPill disabled={busy} onClick={() => {
          if (window.confirm(tr(lang, "Удалить историю и сохранённые импортированные события этого подключения?",
            "Delete this connection’s history and retained imported events?"))) {
            void act(() => deleteIntegration(connection.id, lang));
          }
        }}>{tr(lang, "Удалить данные", "Delete data")}</DangerPill>}
      </div>
      {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
      {canManage && reconnect && provider && <ProviderOnboarding provider={provider} lang={lang} connectionId={connection.id}
        onClose={() => setReconnect(false)} onConnected={() => { setReconnect(false); onChange(); }} />}
      {canManage && disconnect && (
        <div className="grid gap-2 rounded-xl border border-hairline p-3">
          <p className="text-sm text-ink">
            {tr(lang, "Синхронизация остановится. Записи во внешнем календаре сохранятся. Выберите, что сделать с импортированными событиями в портале.",
              "Sync will stop. Items in the external calendar will stay. Choose what to do with events imported into the portal.")}
          </p>
          <div className="flex flex-wrap gap-2">
            {([false, true] as const).map((purge) => <DangerPill key={String(purge)} disabled={busy}
              onClick={() => void act(async () => {
                onJob(await disconnectIntegration(connection.id, purge, lang));
                setDisconnect(false);
              })}>
              {purge ? tr(lang, "Отключить и удалить импорт", "Disconnect and remove imports")
                : tr(lang, "Отключить и сохранить события", "Disconnect and keep events")}
            </DangerPill>)}
            <GlassPill onClick={() => setDisconnect(false)}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
          </div>
        </div>
      )}
      {tab === "calendars" && <ConnectionCalendars id={connection.id} canManage={canManage}
        connected={connection.status === "connected" && provider?.isEnabled === true}
        lang={lang} revision={revision} onJob={onJob} onChange={onChange} />}
      {tab === "history" && <IntegrationHistory id={connection.id} lang={lang} revision={revision} />}
    </GlassPanel>
  );
}

function ConnectionCalendars({ id, lang, revision, connected, canManage, onJob, onChange }: {
  id: string;
  lang: Language;
  revision: number;
  connected: boolean;
  canManage: boolean;
  onJob: (id: string) => void;
  onChange: () => void;
}) {
  const [error, setError] = useState<unknown>(null);
  const load = useCallback((signal: AbortSignal) =>
    listIntegrationCalendars(id, { lang, signal }).then((result) => ({ revision, items: result.items })),
  [id, lang, revision]);
  const calendars = useIntegrationQuery(load);
  if (calendars.state === "loading") return <p role="status">{tr(lang, "Загружаем календари…", "Loading calendars…")}</p>;
  if (calendars.state === "error") return <p role="alert" className="text-danger">{integrationError(calendars.error, lang)}</p>;

  return (
    <div className="grid gap-2 border-t border-hairline pt-3">
      {connected && <div>
        <GlassPill onClick={async () => {
          setError(null);
          try {
            const result = await listIntegrationCalendars(id, { lang }, true);
            if (result.refreshJobId) onJob(result.refreshJobId);
          } catch (failure) {
            setError(failure);
          }
        }}>{tr(lang, "Обновить список", "Refresh calendars")}</GlassPill>
      </div>}
      {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
      {calendars.data.items.length === 0 && <p className="text-sm text-ink-secondary">{tr(lang, "Календари не найдены.", "No calendars found.")}</p>}
      {calendars.data.items.map((calendar) => canManage ? <CalendarSyncForm
        key={calendar.id + ":" + calendar.syncConfig?.revision} connectionId={id} calendar={calendar}
        lang={lang} paused={!connected} onChange={onChange} onJob={onJob} />
        : <p key={calendar.id} className="break-words text-sm text-ink-secondary">{calendar.displayName}</p>)}
    </div>
  );
}
