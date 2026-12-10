"use client";

import { CampusNavigationView } from "@/components/screens/CampusNavigationView";
import { LiveCampusNavigationView } from "@/components/screens/LiveCampusNavigationView";
import { usePortal } from "@/lib/store/PortalContext";

export function CampusNavigationEntry() {
  const { hydrated, authChecking, authMode, ssoUser, lang } = usePortal();
  const checking = !hydrated || authChecking;
  return checking || authMode === "live"
    ? <LiveCampusNavigationView key={ssoUser?.id} lang={lang} checking={checking} />
    : <CampusNavigationView />;
}
