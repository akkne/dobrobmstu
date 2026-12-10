"use client";

import { LiveWorkload } from "@/components/shared/LiveWorkload";
import { usePortal } from "@/lib/store/PortalContext";

export function PlannerView() {
  const { ssoUser, lang } = usePortal();
  return ssoUser ? <LiveWorkload key={ssoUser.id} lang={lang} /> : null;
}
