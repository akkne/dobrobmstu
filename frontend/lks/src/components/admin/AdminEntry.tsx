"use client";

import { AdminView } from "@/components/screens/AdminView";
import { StateBlock } from "@/components/ui/StateBlock";
import { usePortal } from "@/lib/store/PortalContext";
import { AdminWorkspace } from "./AdminWorkspace";

export function AdminEntry({ newsEditorUrl }: { newsEditorUrl?: string }) {
  const { hydrated, authChecking, authMode, ssoUser, lang } = usePortal();

  if (!hydrated || authChecking) return <StateBlock variant="loading"
    message={lang === "ru" ? "Проверка прав доступа" : "Checking access"} />;
  if (authMode === "live" && ssoUser?.role === "admin") {
    return <AdminWorkspace key={ssoUser.id} lang={lang} actor={ssoUser.id} newsEditorUrl={newsEditorUrl} />;
  }
  return <AdminView />;
}
