"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { ConnectionCard } from "@/components/integrations/ConnectionCard";
import { ProviderOnboarding } from "@/components/integrations/ProviderOnboarding";
import { IntegrationConflicts } from "@/components/integrations/IntegrationConflicts";
import { useIntegrationQuery } from "@/components/integrations/useIntegrationQuery";
import { getIntegrationJob, listIntegrations, type IntegrationJob } from "@/lib/api/integrations";
import { openAuth } from "@/lib/auth-navigation";
import { tr } from "@/lib/i18n/dictionaries";
import { integrationError, integrationJobLabel, integrationStatus } from "@/lib/i18n/integrations";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function IntegrationsView() {
  const { lang, ssoUser } = usePortal();
  const result = useSearchParams().get("oauth");

  return <div className="grid gap-5">
    <PageHeader
      title={tr(lang, "Интеграции календарей", "Calendar integrations")}
      subtitle={tr(lang,
        "Подключение Google Calendar и iCloud временно недоступно. Для подключения требуется верификация портала со стороны Google и Apple.",
        "Google Calendar and iCloud connections are temporarily unavailable. Google and Apple need to verify the portal first.")}
      backHref="/settings"
      backLabel={tr(lang, "Настройки", "Settings")}
    />
    {ssoUser ? <IntegrationWorkspace key={ssoUser.id} lang={lang} oauth={result} />
      : <InteractiveCard rim dotGrid tilt={false} accent="blue" className="grid gap-3">
        <p className="text-sm text-ink-secondary">{tr(lang, "Войдите, чтобы подключить внешний календарь.", "Sign in to connect an external calendar.")}</p>
        <div><PrimaryPill onClick={() => openAuth()}>{tr(lang, "Войти", "Sign in")}</PrimaryPill></div>
      </InteractiveCard>}
  </div >;
}

function IntegrationWorkspace({ lang, oauth }: { lang: Language; oauth: string | null }) {
  const [revision, setRevision] = useState(0);
  const [connect, setConnect] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const load = useCallback((signal: AbortSignal) => listIntegrations({ lang, signal }).then((result) => ({ ...result, revision })),
    [lang, revision]);
  const catalog = useIntegrationQuery(load);

  return <>
    {oauth && <p role={oauth === "connected" ? "status" : "alert"} className="text-sm text-ink">
      {oauth === "connected" ? tr(lang, "Google Calendar подключён.", "Google Calendar is connected.")
        : oauth === "cancelled" ? tr(lang, "Авторизация отменена.", "Authorization was cancelled.")
          : oauth === "invalid_oauth_state" ? tr(lang, "Сессия подключения истекла. Начните заново.", "The connection session expired. Start again.")
            : tr(lang, "Не удалось подключить Google Calendar. Повторите попытку.", "Could not connect Google Calendar. Try again.")}
    </p>}
    {jobId && <JobNotice key={jobId} id={jobId} lang={lang} onFinish={refresh} />}
    {catalog.state === "loading" && <p role="status" className="text-sm text-ink-secondary">{tr(lang, "Загружаем интеграции…", "Loading integrations…")}</p>}
    {catalog.state === "error" && <StateBlock
      variant="error"
      message={integrationError(catalog.error, lang)}
      retryLabel={tr(lang, "Повторить", "Retry")}
      onRetry={refresh}
    />}
    {catalog.state === "ready" && <>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{tr(lang, "Подключить календарь", "Connect a calendar")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {catalog.data.providers.map((provider) => <InteractiveCard key={provider.providerKey} accent="blue" tilt={false} className="grid content-start gap-3">
            <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
              <CalendarDays className="h-5 w-5 shrink-0 text-accent-text" aria-hidden="true" />
              {provider.displayName}
            </h3>
            {provider.isEnabled ? <>
              {connect === provider.providerKey
                ? <ProviderOnboarding provider={provider} lang={lang} onClose={() => setConnect(null)}
                  onConnected={() => { setConnect(null); refresh(); }} />
                : <div><PrimaryPill onClick={() => setConnect(provider.providerKey)}>
                  {tr(lang, "Подключить", "Connect")} · {provider.displayName}
                </PrimaryPill></div>}
            </> : <p className="text-sm text-ink-secondary">{tr(lang, "Не настроено", "Not configured")}</p>}
          </InteractiveCard>)}
        </div>
      </section>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{tr(lang, "Мои подключения", "My connections")}</h2>
        {catalog.data.connections.length === 0 && <StateBlock
          variant="empty"
          message={tr(lang, "У вас пока нет подключений.", "You have no connections yet.")}
        />}
        {catalog.data.connections.map((connection) => <ConnectionCard key={connection.id}
          connection={connection} provider={catalog.data.providers.find((provider) => provider.providerKey === connection.providerKey)}
          lang={lang} revision={revision} onJob={setJobId} onChange={refresh} />)}
      </section>
      <IntegrationConflicts lang={lang} revision={revision} onChange={refresh} onJob={setJobId} />
    </>}
  </>;
}

function JobNotice({ id, lang, onFinish }: { id: string; lang: Language; onFinish: () => void }) {
  const [job, setJob] = useState<IntegrationJob | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const current = await getIntegrationJob(id, { lang, signal: controller.signal });
        if (controller.signal.aborted) return;
        setJob(current);
        setError(null);
        if (current.status === "pending" || current.status === "running" || current.status === "retry_scheduled") {
          timer = setTimeout(() => void check(), current.status === "retry_scheduled" ? 8000 : 2000);
        } else {
          onFinish();
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(failure);
        timer = setTimeout(() => void check(), 8000);
      }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, lang, onFinish]);

  return <p role={error !== null ? "alert" : "status"} className="text-sm text-ink">
    {error !== null ? integrationError(error, lang) : job === null
      ? tr(lang, "Проверяем состояние задачи…", "Checking the job status…")
      : integrationJobLabel(job, lang) + " · " + integrationStatus(job.status, lang)}
  </p>;
}
