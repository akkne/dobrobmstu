"use client";

import { CalendarPlus } from "lucide-react";
import { GlassPill } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

export function ClassroomReservationButton() {
  const { ssoUser, lang, openDialog } = usePortal();
  if (ssoUser?.role !== "teacher" && ssoUser?.role !== "admin") return null;

  return (
    <GlassPill aria-haspopup="dialog" onClick={() => openDialog("university-widget", "booking")}>
      <CalendarPlus className="size-4" aria-hidden="true" />
      {tr(lang, "Забронировать аудиторию", "Reserve a classroom")}
    </GlassPill>
  );
}
