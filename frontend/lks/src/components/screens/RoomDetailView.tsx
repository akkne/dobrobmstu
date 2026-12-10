"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Accessibility, CalendarPlus, ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { QrCodeSvg } from "@/components/shared/QrCodeSvg";
import { Chip, WorkflowStatusChip } from "@/components/ui/Badges";
import { RoundButton } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { getRoom, roomEntriesForDay } from "@/lib/domain/calendar";
import { ALTERNATIVE_LESSONS, INITIAL_LESSONS, QR_MATRICES, TODAY } from "@/lib/domain/demo-data";
import { EQUIPMENT_LABELS, KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { addDays, formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function RoomDetailView() {
  const params = useParams<{ id: string }>();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id ?? "";
  const roomId = decodeURIComponent(rawId);

  const { lang, bookings, day } = usePortal();
  const [roomDay, setRoomDay] = useState(day || TODAY);

  const room = getRoom(roomId);

  if (!room) {
    return (
      <div className="grid gap-5">
        <PageHeader
          title={tr(lang, "Аудитория не найдена", "Room not found")}
          backHref="/rooms"
          backLabel={tr(lang, "Аудитории", "Rooms")}
        />
        <StateBlock
          variant="empty"
          className="max-w-[540px]"
          message={tr(
            lang,
            `Карточка для «${roomId}» отсутствует в справочнике аудиторий.`,
            `Room "${roomId}" was not found in the campus room directory.`,
          )}
          action={
            <Link href="/rooms" className="btn-primary-pill">
              {tr(lang, "Открыть каталог аудиторий", "Open rooms directory")}
            </Link>
          }
        />
      </div>
    );
  }

  const allLessons = [...INITIAL_LESSONS, ...ALTERNATIVE_LESSONS];
  const entries = roomEntriesForDay(room.id, roomDay, allLessons);
  const roomBookings = bookings.filter((b) => b.room === room.id && b.day === roomDay);
  const hasQr = Boolean(QR_MATRICES[room.id]);

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, `Аудитория ${room.name}`, `Room ${room.name}`)}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{word(lang, room.location)}</span>
          </span>
        }
        backHref="/rooms"
        backLabel={tr(lang, "Аудитории", "Rooms")}
        actions={
          <Link href="/rooms" className="btn-primary-pill">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Подобрать слот", "Find free slot")}</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 items-start">
        <InteractiveCard rim dotGrid tilt={false} accent="blue" className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <h2 className="text-[17px] font-semibold text-ink">
              {tr(lang, "Занятость на день", "Daily room schedule")}
            </h2>
            <div className="flex items-center gap-1.5">
              <RoundButton
                aria-label={tr(lang, "Предыдущий день", "Previous day")}
                onClick={() => setRoomDay((d) => addDays(d, -1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </RoundButton>
              <span className="min-w-[140px] text-center text-[13px] font-semibold text-ink tabular-nums">
                {formatDay(roomDay, lang, { weekday: "short", day: "numeric", month: "short" })}
              </span>
              <RoundButton
                aria-label={tr(lang, "Следующий день", "Next day")}
                onClick={() => setRoomDay((d) => addDays(d, 1))}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </RoundButton>
            </div>
          </div>

          {entries.length === 0 && roomBookings.length === 0 ? (
            <p className="py-3 text-[14px] text-ink-muted">
              {tr(
                lang,
                "На выбранный день занятий и броней нет — аудитория свободна.",
                "No scheduled classes or bookings for this day — the room is open.",
              )}
            </p>
          ) : (
            <div className="grid divide-y divide-hairline">
              {entries.map((item) => (
                <Link
                  key={item.id}
                  href={`/lesson/${encodeURIComponent(item.id)}`}
                  className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-[10px] hover:bg-hover transition-colors"
                >
                  <div className="min-w-0">
                    <strong className="block truncate text-[14px] text-ink">{item.title}</strong>
                    <span className="text-[12px] text-ink-muted">
                      {word(lang, KIND_LABELS[item.kind])}
                      {item.teacher ? ` · ${item.teacher}` : ""}
                    </span>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold text-accent-text tabular-nums">
                    {item.start}–{item.end}
                  </span>
                </Link>
              ))}

              {roomBookings.map((booking) => (
                <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <strong className="block truncate text-[14px] text-ink">{booking.title}</strong>
                    <span className="text-[12px] text-ink-muted tabular-nums">
                      {booking.start}–{booking.end}
                    </span>
                  </div>
                  <WorkflowStatusChip status={booking.status} lang={lang} />
                </div>
              ))}
            </div>
          )}
        </InteractiveCard>

        <div className="grid gap-4">
          <InteractiveCard rim dotGrid tilt={false} accent="teal" className="grid gap-3">
            <h2 className="text-[16px] font-semibold text-ink">
              {tr(lang, "Характеристики", "Room specs")}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Chip>
                {room.capacity} {tr(lang, "мест", "seats")}
              </Chip>
              {room.accessible && (
                <Chip neutral>
                  <Accessibility className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {tr(lang, "Безбарьерный доступ", "Wheelchair accessible")}
                </Chip>
              )}
              {room.equipment.map((eq) => (
                <Chip key={eq} neutral>
                  {word(lang, EQUIPMENT_LABELS[eq])}
                </Chip>
              ))}
            </div>
          </InteractiveCard>

          {hasQr && (
            <InteractiveCard rim dotGrid tilt={false} accent="violet" className="grid gap-3 justify-items-start">
              <h2 className="text-[16px] font-semibold text-ink">
                {tr(lang, "QR-навигация", "Campus QR pass")}
              </h2>
              <QrCodeSvg roomId={room.id} />
              <p className="text-[12px] text-ink-muted font-mono">BURMALSTU:ROOM:{room.id}</p>
            </InteractiveCard>
          )}
        </div>
      </div>
    </div>
  );
}
