"use client";

import React, { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion, MotionConfig } from "framer-motion";
import { TopHeader } from "@/components/shell/TopHeader";
import { FloatingDock } from "@/components/shell/FloatingDock";
import { GlobalModals } from "@/components/shell/GlobalModals";
import { ToastRegion } from "@/components/ui/ToastRegion";
import { tr } from "@/lib/i18n/dictionaries";
import { openAuth, teacherHome } from "@/lib/auth-navigation";
import { usePortalActivity } from "./usePortalActivity";
import { usePortal } from "@/lib/store/PortalContext";

function ShellChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view");
  const isAuth = pathname === "/auth";
  const isTeacherPage = pathname === teacherHome;
  const { lang, openDialog, dialog, modalId, hydrated, authChecking, ssoUser } = usePortal();
  const isTeacher = ssoUser?.role === "teacher";
  const pending = !isAuth && (!hydrated || authChecking);
  const isTeacherArea = isTeacher && (isTeacherPage || pathname === "/messages");
  const blocked = !isAuth && (!ssoUser || (isTeacher ? !isTeacherArea : isTeacherPage));
  usePortalActivity(pending || blocked ? undefined : ssoUser?.id, pathname, lang);

  useEffect(() => {
    if (pending || !blocked) return;
    if (isTeacher) router.replace(teacherHome);
    else if (ssoUser) router.replace("/calendar");
    else openAuth();
  }, [pending, blocked, isTeacher, ssoUser, router]);

  useEffect(() => {
    if (isAuth || isTeacherArea || pending || blocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.code === "KeyK" || e.key.toLowerCase() === "k")) {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable);
        if (isTyping && dialog !== "search") return;
        e.preventDefault();
        openDialog("search");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAuth, isTeacherArea, pending, blocked, openDialog, dialog]);

  if (pending || blocked) {
    return <div className="app-canvas min-h-dvh" />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-canvas">
        <div className="app-canvas-ambient" aria-hidden="true" />
        <a
          href="#burmalstu-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-[60] focus:rounded-[10px] focus:bg-glass-strong focus:px-3 focus:py-2 focus:text-accent-text focus:shadow-glass"
        >
          {tr(lang, "К содержимому", "Skip to content")}
        </a>
        <TopHeader searchView={view} teacher={isTeacherArea} />
        <main
          id="burmalstu-main"
          tabIndex={-1}
          className={
            isAuth
              ? "grid min-h-[calc(100dvh-56px)] place-items-center px-4 py-8 outline-none"
              : "mx-auto max-w-[1360px] px-[clamp(14px,2.3vw,26px)] pt-[25px] pb-[max(112px,calc(92px+env(safe-area-inset-bottom)))] outline-none"
          }
        >
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={isAuth ? "w-full" : undefined}
          >
            {children}
          </motion.div>
        </main>
        {!isAuth && !isTeacherArea && <FloatingDock searchView={view} />}
        {!isAuth && (!isTeacherArea || (dialog === "university-widget" && modalId === "booking")) && <GlobalModals />}
        <ToastRegion />
      </div>
    </MotionConfig>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="app-canvas min-h-dvh" />}>
      <ShellChrome>{children}</ShellChrome>
    </Suspense>
  );
}
