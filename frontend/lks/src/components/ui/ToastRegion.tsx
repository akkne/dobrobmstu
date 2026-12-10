"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { usePortal } from "@/lib/store/PortalContext";

export function ToastRegion() {
  const { toastText, liveAnnounce } = usePortal();

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnounce}
      </div>
      <AnimatePresence>
        {toastText && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
            className="glass-strong fixed right-[clamp(12px,2.3vw,26px)] bottom-[max(86px,calc(69px+env(safe-area-inset-bottom)))] z-[60] flex max-w-[min(360px,calc(100vw-24px))] items-center gap-2 rounded-2xl sm:rounded-full px-4 py-2.5 text-[13px] font-medium text-ink shadow-dock wrap-anywhere"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>{toastText}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
