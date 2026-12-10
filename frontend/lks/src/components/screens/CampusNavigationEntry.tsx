"use client";

import { LiveCampusNavigationView } from "@/components/screens/LiveCampusNavigationView";
import { usePortal } from "@/lib/store/PortalContext";

export function CampusNavigationEntry() {
  const { hydrated, authChecking, ssoUser, lang } = usePortal();
  return <LiveCampusNavigationView key={ssoUser?.id} lang={lang} checking={!hydrated || authChecking} />;
}
