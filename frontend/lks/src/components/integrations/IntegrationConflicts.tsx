"use client";

import { useCallback, useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { useIntegrationQuery } from "@/components/integrations/useIntegrationQuery";
import { listIntegrationConflicts, resolveIntegrationConflict } from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { integrationDate, integrationError, integrationStatus } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

export function IntegrationConflicts({ lang, revision, onChange, onJob }: {
  lang: Language; revision: number; onChange: () => void; onJob: (id: string) => void;
}) {
  const load = useCallback((signal: AbortSignal) => listIntegrationConflicts({ lang, signal }).then((items) => ({ revision, items })),
    [lang, revision]);
  const conflicts = useIntegrationQuery(load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const pending = conflicts.state === "ready" ? conflicts.data.items.filter((item) =>
    item.status === "pending_user" || item.status === "auto_resolved_with_backup") : [];
  if (pending.length === 0) return null;

  async function resolve(id: string, resolution: "keep_internal" | "accept_external" | "dismiss") {
    if (resolution !== "dismiss" && !window.confirm(tr(lang, "Применить выбранную версию события?", "Apply the selected event version?"))) return;
    setBusy(true);
    setError(null);
    try {
      const job = await resolveIntegrationConflict(id, resolution, lang);
      if (job) onJob(job);
      onChange();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return <GlassPanel className="grid gap-3">
    <h2 className="text-lg font-semibold text-ink">{tr(lang, "Конфликты синхронизации", "Sync conflicts")}</h2>
    {error !== null && <p role="alert" className="text-sm text-danger">{integrationError(error, lang)}</p>}
    {pending.map((item) => (
      <div key={item.id} className="grid gap-2 border-t border-hairline pt-2">
        <p className="text-sm text-ink">{integrationStatus(item.status, lang)} · {integrationDate(item.createdAt, lang)}</p>
        <div className="flex flex-wrap gap-2">
          <GlassPill disabled={busy} onClick={() => void resolve(item.id, "keep_internal")}>
            {tr(lang, "Вернуть версию портала", "Restore portal version")}
          </GlassPill>
          {item.status === "pending_user" && <GlassPill disabled={busy} onClick={() => void resolve(item.id, "accept_external")}>
            {tr(lang, "Применить внешнюю версию", "Use external version")}
          </GlassPill>}
          <GlassPill disabled={busy} onClick={() => void resolve(item.id, "dismiss")}>{tr(lang, "Скрыть", "Dismiss")}</GlassPill>
        </div>
      </div>
    ))}
  </GlassPanel>;
}
