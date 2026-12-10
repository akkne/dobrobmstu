"use client";

import React, { useState } from "react";
import { LivePersonalPlanner } from "@/components/shared/LivePersonalPlanner";
import { PlanPanel } from "@/components/shared/PlanPanel";
import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { tr } from "@/lib/i18n/dictionaries";
import { validInterval } from "@/lib/i18n/format";
import { TODAY } from "@/lib/domain/demo-data";
import { usePortal } from "@/lib/store/PortalContext";

export function PlannerView() {
  const { authMode, ssoUser, lang } = usePortal();
  if (authMode === "live" && ssoUser) {
    return <div className="grid gap-5">
      <PageHeader title={tr(lang, "Распределение нагрузки", "Workload planning")} backHref="/study" backLabel={tr(lang, "Учёба", "Study")} />
      <LivePersonalPlanner key={ssoUser.id} lang={lang} />
    </div>;
  }
  return <DemoPlannerView />;
}

function DemoPlannerView() {
  const { lang, plannerPrefs, savePlannerPrefs } = usePortal();
  const [start, setStart] = useState(plannerPrefs.start);
  const [end, setEnd] = useState(plannerPrefs.end);
  const [weekends, setWeekends] = useState(plannerPrefs.weekends);
  const [error, setError] = useState("");

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Распределение нагрузки", "Workload planning")}
        backHref="/study"
        backLabel={tr(lang, "Учёба", "Study")}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <GlassPanel className="grid gap-4">
          <h2 className="text-[19px] font-bold tracking-tight text-ink">
            {tr(lang, "Удобное время для учёбы", "Preferred study time")}
          </h2>

          <form
            className="grid gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!validInterval({ day: TODAY, start, end })) {
                setError(
                  tr(
                    lang,
                    "Конец окна должен быть позже начала (08:00–20:00).",
                    "The end must be after the start (08:00–20:00).",
                  ),
                );
                return;
              }
              setError("");
              savePlannerPrefs({ start, end, weekends });
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "С", "From")}
                <input
                  type="time"
                  value={start}
                  min="08:00"
                  max="19:55"
                  step="300"
                  onChange={(e) => setStart(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2"
                  required
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "До", "To")}
                <input
                  type="time"
                  value={end}
                  min="08:05"
                  max="20:00"
                  step="300"
                  onChange={(e) => setEnd(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2"
                  required
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-[14px] text-ink-secondary">
              <input
                type="checkbox"
                checked={weekends}
                onChange={(e) => setWeekends(e.target.checked)}
                className="accent-accent"
              />
              {tr(lang, "Планировать на выходных", "Plan on weekends")}
            </label>

            {error && (
              <p className="text-[13px] text-danger" role="alert">
                {error}
              </p>
            )}

            <div>
              <PrimaryPill type="submit">
                {tr(lang, "Пересчитать план", "Recalculate plan")}
              </PrimaryPill>
            </div>
          </form>

          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "План учитывает сроки, приоритеты, пары и личные события. Проверь предложенные окна перед добавлением.",
              "The plan accounts for deadlines, priorities, classes and personal events. Review suggested slots before adding them.",
            )}
          </p>
        </GlassPanel>

        <PlanPanel hidePreferencesLink />
      </div>
    </div>
  );
}
