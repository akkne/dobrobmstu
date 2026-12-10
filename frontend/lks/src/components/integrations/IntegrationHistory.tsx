"use client";

import { useCallback, useState } from "react";
import { GlassPill } from "@/components/ui/Buttons";
import { useIntegrationQuery } from "@/components/integrations/useIntegrationQuery";
import { listIntegrationHistory } from "@/lib/api/integrations";
import { tr } from "@/lib/i18n/dictionaries";
import { integrationDate, integrationError, integrationJobLabel, integrationStatus } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";

export function IntegrationHistory({ id, lang, revision }: { id: string; lang: Language; revision: number }) {
  const [cursor, setCursor] = useState<string>();
  const load = useCallback((signal: AbortSignal) => listIntegrationHistory(id, { lang, signal }, cursor)
    .then((result) => ({ ...result, revision })), [id, lang, cursor, revision]);
  const history = useIntegrationQuery(load);

  if (history.state === "loading") return <p role="status">{tr(lang, "Загружаем историю…", "Loading history…")}</p>;
  if (history.state === "error") return <p role="alert" className="text-danger">{integrationError(history.error, lang)}</p>;

  return <section className="grid gap-2 border-t border-hairline pt-3">
    <h4 className="font-semibold text-ink">{tr(lang, "История операций", "Operation history")}</h4>
    {history.data.items.length === 0 && <p className="text-sm text-ink-secondary">{tr(lang, "Операций ещё не было.", "No operations yet.")}</p>}
    <ul className="divide-y divide-hairline">
      {history.data.items.map((job) => (
        <li key={job.id} className="flex flex-wrap justify-between gap-1 py-2 text-sm text-ink">
          <span>{integrationJobLabel(job, lang)} · {integrationStatus(job.status, lang)}{job.errorCode ? " · " + integrationStatus(job.errorCode, lang) : ""}</span>
          <time dateTime={job.createdAt} className="text-ink-secondary">{integrationDate(job.createdAt, lang)}</time>
        </li>
      ))}
    </ul>
    <div className="flex flex-wrap gap-2">
      {cursor && <GlassPill onClick={() => setCursor(undefined)}>{tr(lang, "К последним операциям", "Latest operations")}</GlassPill>}
      {history.data.nextCursor && <GlassPill onClick={() => setCursor(history.data.nextCursor ?? undefined)}>
        {tr(lang, "Более ранние операции", "Older operations")}
      </GlassPill>}
    </div>
  </section>;
}
