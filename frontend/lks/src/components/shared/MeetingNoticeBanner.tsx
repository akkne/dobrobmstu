"use client";

import React from "react";
import { Video } from "lucide-react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { GlassPill } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

export function MeetingNoticeBanner() {
  const { lang, profileInfo, lessons, meetings, openDialog } = usePortal();
  if (!profileInfo.notices) return null;

  const active = lessons.filter((item) =>
    meetings.some((m) => m.lesson === item.id && m.started),
  );
  if (!active.length) return null;

  return (
    <GlassPanel
      aria-label={tr(lang, "Начавшиеся конференции", "Live conferences")}
      className="mb-4 grid gap-2.5"
    >
      {active.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] text-ink">
            <strong>{tr(lang, "Конференция началась", "Conference started")}</strong> · {item.title}
          </span>
          <GlassPill onClick={() => openDialog("conference", item.id)}>
            <Video className="h-4 w-4 text-accent" aria-hidden="true" />
            {tr(lang, "Присоединиться", "Join")}
          </GlassPill>
        </div>
      ))}
    </GlassPanel>
  );
}
