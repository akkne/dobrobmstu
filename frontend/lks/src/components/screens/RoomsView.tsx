"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Accessibility, Building2, CalendarPlus, List, Map as MapIcon, MapPin, Navigation, Search } from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { searchAvailableRooms } from "@/lib/api/portal";
import { isRoomAvailable } from "@/lib/domain/calendar";
import { ALTERNATIVE_LESSONS, INITIAL_LESSONS, ROOM_CATALOG, TODAY } from "@/lib/domain/demo-data";
import { EQUIPMENT_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { validInterval } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function RoomsView() {
  const {
    lang,
    authMode,
    ssoUser,
    effectiveRole,
    bookings,
    bookingFilter,
    setBookingFilter,
    openDialog,
  } = usePortal();

  const [dayInput, setDayInput] = useState(bookingFilter?.day ?? TODAY);
  const [startInput, setStartInput] = useState(bookingFilter?.start ?? "17:00");
  const [endInput, setEndInput] = useState(bookingFilter?.end ?? "18:00");
  const [capacityInput, setCapacityInput] = useState(String(bookingFilter?.capacity ?? 10));
  const [equipmentInput, setEquipmentInput] = useState(bookingFilter?.equipment ?? "");
  const [formError, setFormError] = useState("");
  const [liveFreeIds, setLiveFreeIds] = useState<string[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [displayMode, setDisplayMode] = useState<"list" | "map">("list");
  const [selectedMapRoom, setSelectedMapRoom] = useState<string>(ROOM_CATALOG[0]?.id ?? "637k");

  const canBook = effectiveRole === "teacher" || effectiveRole === "lead";
  const allLessons = useMemo(() => [...INITIAL_LESSONS, ...ALTERNATIVE_LESSONS], []);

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

    if (authMode === "live" && ssoUser) {
      setSearching(true);
      try {
        const res = await searchAvailableRooms(
          {
            from: `${dayInput}T${startInput}:00+03:00`,
            to: `${dayInput}T${endInput}:00+03:00`,
            capacity,
            equipment: equipmentInput || undefined,
          },
          lang,
        );
        setLiveFreeIds(res.items.map((r) => r.id));
      } catch {
        setLiveFreeIds(null);
      } finally {
        setSearching(false);
      }
    } else {
      setLiveFreeIds(null);
    }
  };

  const roomsWithAvailability = useMemo(() => {
    return ROOM_CATALOG.map((room) => {
      const meetsSpecs =
        !bookingFilter ||
        (room.capacity >= bookingFilter.capacity &&
          (!bookingFilter.equipment ||
            room.equipment.includes(
              bookingFilter.equipment as "projector" | "board" | "computers",
            )));
      const available = bookingFilter
        ? liveFreeIds !== null
          ? liveFreeIds.includes(room.id)
          : meetsSpecs &&
            isRoomAvailable({
              roomId: room.id,
              interval: bookingFilter,
              allLessons,
              bookings,
            })
        : true;
      return { room, available };
    }).filter(({ room, available }) => {
      if (!bookingFilter) return true;
      return (
        available &&
        room.capacity >= bookingFilter.capacity &&
        (!bookingFilter.equipment ||
          room.equipment.includes(bookingFilter.equipment as "projector" | "board" | "computers"))
      );
    });
  }, [bookingFilter, liveFreeIds, allLessons, bookings]);

  const activeMapEntry = ROOM_CATALOG.find((r) => r.id === selectedMapRoom) ?? ROOM_CATALOG[0];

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
            <Link href="/navigation" className="btn-glass-pill">
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Навигация по кампусу", "Campus navigation")}</span>
            </Link>
            <SegmentedControl
              layoutId="rooms-display-mode"
              ariaLabel={tr(lang, "Режим отображения аудиторий", "Rooms display mode")}
              value={displayMode}
              onChange={setDisplayMode}
              options={[
                { value: "list", label: tr(lang, "Список", "List") },
                { value: "map", label: tr(lang, "Карта кампуса", "Campus map") },
              ]}
            />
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

      {displayMode === "list" ? (
        <div className="grid gap-3">
          {roomsWithAvailability.length === 0 ? (
            <StateBlock
              variant="empty"
              message={tr(
                lang,
                "Нет свободных аудиторий под выбранные параметры.",
                "No available rooms match the selected filters.",
              )}
            />
          ) : (
            roomsWithAvailability.map(({ room }) => (
              <InteractiveCard
                key={room.id}
                accent="teal"
                tilt={false}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="grid gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[18px] font-semibold text-ink">{room.name}</h2>
                    <Chip>
                      {room.capacity} {tr(lang, "мест", "seats")}
                    </Chip>
                    {room.accessible && (
                      <Chip neutral>
                        <Accessibility className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        {tr(lang, "МГН", "Accessible")}
                      </Chip>
                    )}
                  </div>
                  <p className="text-[13px] text-ink-muted flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                    <span>{word(lang, room.location)}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {room.equipment.map((eq) => (
                      <Chip key={eq} neutral>
                        {word(lang, EQUIPMENT_LABELS[eq])}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/room/${encodeURIComponent(room.id)}`} className="btn-glass-pill">
                    <List className="h-4 w-4" aria-hidden="true" />
                    <span>{tr(lang, "Карточка", "Details")}</span>
                  </Link>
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
                </div>
              </InteractiveCard>
            ))
          )}
        </div>
      ) : (
        <GlassPanel className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <MapIcon className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Интерактивная схема корпусов", "Interactive campus schematic")}</span>
            </h2>
            <p className="text-[12px] text-ink-muted">
              {tr(
                lang,
                "Выберите точку аудитории с клавиатуры или мышью.",
                "Select a room marker using keyboard or pointer.",
              )}
            </p>
          </div>

          <div
            role="region"
            aria-label={tr(lang, "Схема аудиторий кампуса", "Campus rooms layout")}
            className="glass-inset rounded-[18px] p-4 grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {ROOM_CATALOG.map((room) => {
              const isFree = roomsWithAvailability.some((r) => r.room.id === room.id);
              const selected = activeMapEntry?.id === room.id;
              return (
                <button
                  key={room.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedMapRoom(room.id)}
                  className={`rounded-[14px] p-3.5 text-left transition-all cursor-pointer border ${
                    selected
                      ? "bg-selected border-accent text-ink shadow-glass"
                      : "bg-glass-strong border-glass-border hover:bg-hover text-ink"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[15px]">
                      <Building2 className="h-4 w-4 text-accent" aria-hidden="true" />
                      {room.name}
                    </span>
                    <Chip neutral={!isFree}>
                      {isFree ? tr(lang, "Свободна", "Available") : tr(lang, "Занята", "Busy")}
                    </Chip>
                  </div>
                  <p className="mt-1 text-[12px] text-ink-muted">{word(lang, room.location)}</p>
                </button>
              );
            })}
          </div>

          {activeMapEntry && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
              <div>
                <strong className="text-[15px] text-ink">
                  {activeMapEntry.name} · {activeMapEntry.capacity} {tr(lang, "мест", "seats")}
                </strong>
                <p className="text-[13px] text-ink-muted">{word(lang, activeMapEntry.location)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/room/${encodeURIComponent(activeMapEntry.id)}`}
                  className="btn-glass-pill"
                >
                  {tr(lang, "Открыть карточку", "Open room details")}
                </Link>
                {canBook && (
                  <GlassPill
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
                      openDialog("booking-request", activeMapEntry.id);
                    }}
                  >
                    {tr(lang, "Забронировать", "Book")}
                  </GlassPill>
                )}
              </div>
            </div>
          )}
        </GlassPanel>
      )}
    </div>
  );
}
