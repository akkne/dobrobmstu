"use client";

import { lazy, Suspense, useState } from "react";

import { tr } from "@/lib/i18n/dictionaries";

import { usePortal } from "@/lib/store/PortalContext";

const CampusAtlas = lazy(() =>
  import("@/components/campus/CampusAtlas").then((m) => ({ default: m.CampusAtlas })),
);
const LiveCampusNavigationView = lazy(() =>
  import("./LiveCampusNavigationView").then((m) => ({ default: m.LiveCampusNavigationView })),
);

export function CampusNavigationEntry() {
  const { hydrated, authChecking, ssoUser, lang } = usePortal();
  const checking = !hydrated || authChecking;
  const [routes, setRoutes] = useState(false);
  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-glass-pill aria-pressed:bg-selected"
          aria-pressed={!routes}
          onClick={() => setRoutes(false)}
        >
          {tr(lang, "Карта и кабинеты", "Map and rooms")}
        </button>
        <button
          type="button"
          className="btn-glass-pill aria-pressed:bg-selected"
          aria-pressed={routes}
          onClick={() => setRoutes(true)}
        >
          {tr(lang, "Построение маршрута", "Route planner")}
        </button>
      </div>
      <Suspense fallback={<p role="status">{tr(lang, "Загрузка…", "Loading…")}</p>}>
        {routes ? (
          <LiveCampusNavigationView key={ssoUser?.id} lang={lang} checking={checking} />
        ) : (
          <CampusAtlas lang={lang} />
        )}
      </Suspense>
    </div>
  );
}
