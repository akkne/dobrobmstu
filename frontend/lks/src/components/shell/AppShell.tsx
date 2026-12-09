"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TopHeader } from "@/components/shell/TopHeader";
import { FloatingDock } from "@/components/shell/FloatingDock";
import { GlobalModals } from "@/components/shell/GlobalModals";
import { ToastRegion } from "@/components/ui/ToastRegion";
import { tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

function ShellChrome({ children }: { children: React.ReactNode }) {
  const params = useSearchParams();
  const view = params.get("view");
  const { lang } = usePortal();

  return (
    <div className="app-canvas">
      <div className="app-canvas-ambient" aria-hidden="true" />
      <a
        href="#potok-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-[60] focus:rounded-[10px] focus:bg-glass-strong focus:px-3 focus:py-2 focus:text-accent-text focus:shadow-glass"
      >
        {tr(lang, "К содержимому", "Skip to content")}
      </a>
      <TopHeader searchView={view} />
      <main
        id="potok-main"
        tabIndex={-1}
        className="mx-auto max-w-[1360px] px-[clamp(14px,2.3vw,26px)] pt-[25px] pb-[max(112px,calc(92px+env(safe-area-inset-bottom)))] outline-none"
      >
        {children}
      </main>
      <FloatingDock searchView={view} />
      <GlobalModals />
      <ToastRegion />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="app-canvas min-h-dvh" />}>
      <ShellChrome>{children}</ShellChrome>
    </Suspense>
  );
}
