"use client";

import { useEffect, useRef } from "react";
import { recordPortalActivity, type ActivitySection } from "@/lib/api/admin-observability";
import type { Language } from "@/lib/schemas/portal";

function sectionOf(pathname: string): ActivitySection {
  switch (pathname) {
    case "/schedule":
    case "/calendar":
    case "/teacher":
      return "schedule";
    case "/calls":
      return "calls";
    case "/ai":
      return "assistant";
    case "/tickets":
      return "support";
    case "/news":
      return "news";
    default:
      return "portal";
  }
}

export function usePortalActivity(accountId: string | undefined, pathname: string, lang: Language) {
  const submitted = useRef(new Map<ActivitySection, string>());
  const section = sectionOf(pathname);

  useEffect(() => {
    if (!accountId || pathname === "/auth" || pathname === "/admin") return;
    const day = new Date().toISOString().slice(0, 10);
    const key = `${accountId}:${day}`;
    if (submitted.current.get(section) === key) return;
    const abort = new AbortController();
    void recordPortalActivity(section, lang, abort.signal).then(() => {
      if (!abort.signal.aborted) submitted.current.set(section, key);
    }).catch(() => undefined);
    return () => abort.abort();
  }, [accountId, pathname, section, lang]);
}
