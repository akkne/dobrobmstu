"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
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
            transition={{ duration: 0.18 }}
            aria-hidden="true"
            className="glass-strong fixed right-[clamp(12px,2.3vw,26px)] bottom-[max(86px,calc(69px+env(safe-area-inset-bottom)))] z-[60] max-w-[min(360px,calc(100vw-24px))] rounded-[14px] px-4 py-2.5 text-[13px] font-medium text-ink wrap-anywhere"
          >
            {toastText}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
