"use client";

import React, { useCallback, useEffect, useRef } from "react";

export type CardAccent = "blue" | "teal" | "violet" | "amber" | "emerald" | "rose";

interface InteractiveCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "article" | "section" | "button";
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  tilt?: boolean;
  rim?: boolean;
  dotGrid?: boolean;
  accent?: CardAccent;
  padded?: boolean;
  children: React.ReactNode;
}

const ACCENT_CLASS: Record<CardAccent, string> = {
  blue: "card-accent-blue",
  teal: "card-accent-teal",
  violet: "card-accent-violet",
  amber: "card-accent-amber",
  emerald: "card-accent-emerald",
  rose: "card-accent-rose",
};

/**
 * Interactive Liquid Glass card with rAF-throttled pointer spotlight,
 * optional rotating luminous rim, cursor-revealed micro-dot matrix,
 * and subtle 3D micro-tilt on fine pointers.
 */
export function InteractiveCard({
  as: Tag = "div",
  type = "button",
  tilt = true,
  rim = false,
  dotGrid = false,
  accent = "blue",
  padded = true,
  className = "",
  onPointerMove,
  onPointerLeave,
  children,
  ...rest
}: InteractiveCardProps) {
  const ref = useRef<HTMLElement | null>(null);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "mouse" && ref.current) {
        const el = ref.current;
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const rect = el.getBoundingClientRect();
        const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));

        if (frameRef.current) cancelAnimationFrame(frameRef.current);
        frameRef.current = requestAnimationFrame(() => {
          el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
          el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
          if (tilt && !reduced) {
            const rx = ((0.5 - py) * 4).toFixed(2);
            const ry = ((px - 0.5) * 4).toFixed(2);
            el.style.setProperty("--rx", `${rx}deg`);
            el.style.setProperty("--ry", `${ry}deg`);
          }
        });
      }
      onPointerMove?.(e);
    },
    [tilt, onPointerMove],
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      if (ref.current) {
        ref.current.style.setProperty("--rx", "0deg");
        ref.current.style.setProperty("--ry", "0deg");
      }
      onPointerLeave?.(e);
    },
    [onPointerLeave],
  );

  const buttonProps = Tag === "button" ? { type } : {};

  return (
    <Tag
      ref={ref as never}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`glass-panel glass-card-interactive ${rim ? "glass-card-rim" : ""} ${
        ACCENT_CLASS[accent]
      } ${padded ? "p-[clamp(14px,2vw,22px)]" : ""} ${
        Tag === "button" ? "text-left cursor-pointer" : ""
      } min-w-0 ${className}`}
      {...buttonProps}
      {...(rest as Record<string, unknown>)}
    >
      {dotGrid && <span aria-hidden="true" className="glass-card-dotgrid" />}
      {children}
    </Tag>
  );
}
