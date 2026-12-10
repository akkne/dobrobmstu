"use client";

import React, { useCallback, useRef } from "react";

interface GlassPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: "section" | "aside" | "div" | "article";
  interactive?: boolean;
  padded?: boolean;
  children: React.ReactNode;
}

export function GlassPanel({
  as: Tag = "section",
  interactive = true,
  padded = true,
  className = "",
  onMouseMove,
  children,
  ...rest
}: GlassPanelProps) {
  const ref = useRef<HTMLElement | null>(null);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (interactive && e.pointerType === "mouse" && ref.current) {
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!reduced) {
          const rect = ref.current.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
          const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
          ref.current.style.setProperty("--mx", `${x.toFixed(1)}%`);
          ref.current.style.setProperty("--my", `${y.toFixed(1)}%`);
        }
      }
      onMouseMove?.(e as unknown as React.MouseEvent<HTMLElement>);
    },
    [interactive, onMouseMove],
  );

  return (
    <Tag
      ref={ref as never}
      onPointerMove={handlePointerMove}
      className={`glass-panel ${interactive ? "glass-panel-interactive" : ""} ${
        padded ? "p-[clamp(14px,2vw,22px)]" : ""
      } min-w-0 ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </Tag>
  );
}
