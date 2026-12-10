"use client";

import { useEffect, useRef } from "react";
import { LiveWorkload } from "@/components/shared/LiveWorkload";
import { clearAssistantHandoff, useAssistantHandoff } from "@/lib/assistant-planning-handoff";
import { usePortal } from "@/lib/store/PortalContext";

export function PlannerView() {
  const { ssoUser, lang } = usePortal();
  const handoff = useAssistantHandoff();
  const cleanup = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (cleanup.current !== null) clearTimeout(cleanup.current);
    return () => { cleanup.current = setTimeout(clearAssistantHandoff, 0); };
  }, []);
  return ssoUser ? <LiveWorkload key={ssoUser.id} lang={lang} initialRequest={handoff} /> : null;
}
