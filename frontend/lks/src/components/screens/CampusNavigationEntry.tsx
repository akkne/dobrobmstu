"use client";

import { useState } from "react";
import { CampusAtlas } from "@/components/campus/CampusAtlas";
import { tr } from "@/lib/i18n/dictionaries";
import { LiveCampusNavigationView } from "@/components/screens/LiveCampusNavigationView";
import { usePortal } from "@/lib/store/PortalContext";

export function CampusNavigationEntry() {
  const { hydrated, authChecking, ssoUser, lang } = usePortal();
  const checking = !hydrated || authChecking;
  const [routes, setRoutes] = useState(false);
  return <div className="grid gap-4">
    <div className="flex gap-2">
      <button type="button" className="btn-glass-pill aria-pressed:bg-selected" aria-pressed={!routes} onClick={() => setRoutes(false)}>{tr(lang,"Карта и кабинеты","Map and rooms")}</button>
      <button type="button" className="btn-glass-pill aria-pressed:bg-selected" aria-pressed={routes} onClick={() => setRoutes(true)}>{tr(lang,"Построение маршрута","Route planner")}</button>
    </div>
    {routes ? <LiveCampusNavigationView key={ssoUser?.id} lang={lang} checking={checking} />
      : <CampusAtlas lang={lang} />}
  </div>;
}
