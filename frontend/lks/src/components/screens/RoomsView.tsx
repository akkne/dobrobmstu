"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarPlus, MapPin, Navigation, Search } from "lucide-react";
import { ClassroomReservationButton } from "@/components/shared/ClassroomReservationButton";
import { Chip } from "@/components/ui/Badges";
import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { searchAvailableRooms, type AvailableRoom } from "@/lib/api/portal";
import { PortalApiError } from "@/lib/api/client";
import { EQUIPMENT_LABELS, mapApiErrorMessage, tr, word } from "@/lib/i18n/dictionaries";
import { campusDay, validInterval } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function RoomsView() {
  const {
    lang,
    effectiveRole,
    bookingFilter,
    setBookingFilter,
    openDialog,
  } = usePortal();

  const [dayInput, setDayInput] = useState(bookingFilter?.day ?? campusDay());
  const [startInput, setStartInput] = useState(bookingFilter?.start ?? "17:00");
  const [endInput, setEndInput] = useState(bookingFilter?.end ?? "18:00");
  const [capacityInput, setCapacityInput] = useState(String(bookingFilter?.capacity ?? 10));
  const [equipmentInput, setEquipmentInput] = useState(bookingFilter?.equipment ?? "");
  const [formError, setFormError] = useState("");
  const [rooms, setRooms] = useState<AvailableRoom[] | null>(null);
  const [searching, setSearching] = useState(false);
  const canBook = effectiveRole === "teacher" || effectiveRole === "lead" || effectiveRole === "admin";

  const handleFilterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validInterval({ day: dayInput, start: startInput, end: endInput })) {
      setFormError(
        tr(lang, "Проверьте дату и интервал времени.", "Check the date and time interval."),
      );
      return;
    }
    setFormError("");
    const capacity = Math.max(1, Number(capacityInput) || 1);
    const nextFilter = {
      day: dayInput,
      start: startInput,
      end: endInput,
      capacity,
      equipment: equipmentInput,
    };
    setBookingFilter(nextFilter);

    setRooms(null);
    setSearching(true);
    try {
      const result = await searchAvailableRooms({
        from: `${dayInput}T${startInput}:00+03:00`,
        to: `${dayInput}T${endInput}:00+03:00`,
        capacity,
        equipment: equipmentInput || undefined,
      }, lang);
      setRooms(result.items);
    } catch (error) {
      setFormError(mapApiErrorMessage(error instanceof PortalApiError ? error.code : "unavailable", lang));
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Подбор аудиторий", "Find a room")}
        subtitle={tr(
          lang,
          "Свободные слоты, оборудование и подача заявки на бронирование",
          "Available slots, room equipment and booking requests",
        )}
        actions={
          <>
            <ClassroomReservationButton />
            <Link href="/navigation" className="btn-glass-pill">
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Навигация по кампусу", "Campus navigation")}</span>
            </Link>
            <Link href="/requests" className="btn-glass-pill">
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Мои заявки", "Requests")}</span>
            </Link>
          </>
        }
      />

      <GlassPanel>
        <form onSubmit={handleFilterSubmit} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
          <label className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Дата", "Date")}
            <input
              type="date"
              value={dayInput}
              onChange={(e) => setDayInput(e.target.value)}
              required
              className="glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Начало", "Start")}
            <input
              type="time"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              required
              className="glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink tabular-nums"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Конец", "End")}
            <input
              type="time"
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              required
              className="glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink tabular-num"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Мест от", "Min seats")}
            <input
              type="number"
              min={1}
              max={200}
              value={capacityInput}
              onChange={(e) => setCapacityInput(e.target.value)}
              className="glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink tabular-nums"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Оборудование", "Equipment")}
            <select
              value={equipmentInput}
              onChange={(e) => setEquipmentInput(e.target.value)}
              className="glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
            >
              <option value="">{tr(lang, "Любое", "Any")}</option>
              <option value="projector">{word(lang, EQUIPMENT_LABELS.projector)}</option>
              <option value="board">{word(lang, EQUIPMENT_LABELS.board)}</option>
              <option value="computers">{word(lang, EQUIPMENT_LABELS.computers)}</option>
            </select>
          </label>
          <div className="flex gap-2">
            <PrimaryPill type="submit" loading={searching} className="w-full justify-center">
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Найти", "Search")}</span>
            </PrimaryPill>
          </div>
        </form>
        {formError && (
          <p role="alert" className="mt-2 text-[13px] text-danger font-medium">
            {formError}
          </p>
        )}
      </GlassPanel>

      {rooms && (
        <div className="grid gap-3">
          {rooms.length === 0 ? (
            <StateBlock
              variant="empty"
              message={tr(
                lang,
                "Нет свободных аудиторий под выбранные параметры.",
                "No available rooms match the selected filters.",
              )}
            />
          ) : (
            rooms.map((room) => (
              <InteractiveCard
                key={room.id}
                accent="teal"
                tilt={false}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="grid gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[18px] font-semibold text-ink">{room.label}</h2>
                    <Chip>
                      {room.capacity} {tr(lang, "мест", "seats")}
                    </Chip>
                  </div>
                  <p className="text-[13px] text-ink-muted flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                    <span>{lang === "ru" ? room.buildingRu : room.buildingEn}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {room.equipment.map((eq) => (
                      <Chip key={eq} neutral>
                        {eq in EQUIPMENT_LABELS ? word(lang, EQUIPMENT_LABELS[eq as keyof typeof EQUIPMENT_LABELS]) : eq}
                      </Chip>
                    ))}
                  </div>
                </div>

                {canBook && (
                  <PrimaryPill
                    onClick={() => {
                      if (!bookingFilter) {
                        setBookingFilter({
                          day: dayInput,
                          start: startInput,
                          end: endInput,
                          capacity: Math.max(1, Number(capacityInput) || 1),
                          equipment: equipmentInput,
                        });
                      }
                      openDialog("booking-request", room.id);
                    }}
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                    <span>{tr(lang, "Подать заявку", "Request booking")}</span>
                  </PrimaryPill>
                )}
              </InteractiveCard>
            ))
          )}
        </div>
      )}
    </div>
  );
}
