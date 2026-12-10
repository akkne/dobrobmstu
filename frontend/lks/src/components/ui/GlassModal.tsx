"use client";

import React, { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";

interface GlassModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  closeLabel: string;
  wide?: boolean;
  popover?: boolean;
  children: React.ReactNode;
}

export function GlassModal({
  open,
  title,
  onClose,
  closeLabel,
  wide = false,
  popover = false,
  children,
}: GlassModalProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => {
      const container = panelRef.current;
      if (!container || container.contains(document.activeElement)) return;
      const firstInput = container.querySelector<HTMLElement>(
        "input:not([type=hidden]), select, textarea",
      );
      const firstBtn = container.querySelector<HTMLElement>("button:not(:disabled)");
      (firstInput ?? firstBtn)?.focus({ preventScroll: true });
    }, 20);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input, select, textarea, a[href]",
          ),
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
      previousFocusRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className={
            popover
              ? "fixed inset-0 z-50 grid grid-cols-1 justify-items-end items-start px-[clamp(14px,2.4vw,26px)] pt-[62px] pb-4 overflow-y-auto"
              : "fixed inset-0 z-50 grid justify-items-center items-start bg-scrim backdrop-blur-[6px] px-3.5 pt-[clamp(16px,9vh,85px)] pb-6 overflow-y-auto overscroll-contain"
          }
        >
          <motion.section
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: popover ? -8 : 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: popover ? -6 : 10, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={`glass-strong w-full rounded-[24px] p-[clamp(16px,2.2vw,22px)] grid gap-3.5 ${
              popover ? "max-w-[316px] grid-cols-1" : wide ? "max-w-[540px]" : "max-w-[440px]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id={titleId} className="min-w-0 wrap-anywhere text-[19px] font-bold tracking-tight text-ink">
                {title}
              </h2>
              <RoundButton ghost aria-label={closeLabel} onClick={onClose}>
                <X className="h-[17px] w-[17px]" aria-hidden="true" />
              </RoundButton>
            </div>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
