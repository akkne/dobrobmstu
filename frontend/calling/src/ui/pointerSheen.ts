import type { PointerEvent } from "react";

export function trackPointerSheen(event: PointerEvent<HTMLElement>) {
  const target = event.currentTarget;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  target.style.setProperty("--mx", `${x.toFixed(1)}%`);
  target.style.setProperty("--my", `${y.toFixed(1)}%`);
}
