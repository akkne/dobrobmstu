"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { readClassroomSchedule } from "@/lib/api/classroom-reservation";
import { readRoomCard } from "@/lib/api/portal";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function RoomDetailView() {
  const { id } = useParams<{ id: string }>();
  const { lang, day } = usePortal();
  const [roomDay, setRoomDay] = useState(day);
  const room = useRoutingQuery(`${id}:${lang}`, (signal) => readRoomCard(id, lang, signal));
  const schedule = useRoutingQuery(room.status === "ready" ? `${id}:${lang}:${roomDay}` : null,
    (signal) => readClassroomSchedule(id,
      { from: `${roomDay}T00:00:00+03:00`, to: `${addDays(roomDay, 1)}T00:00:00+03:00` }, { lang, signal }));
  const time = new Intl.DateTimeFormat(lang, { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  return <div className="grid gap-5">
    <PageHeader title={room.status === "ready" ? room.value.label : tr(lang, "Аудитория", "Classroom")}
      backHref="/rooms" backLabel={tr(lang, "Аудитории", "Classrooms")}
      actions={<Link href="/navigation" className="btn-glass-pill">{tr(lang, "Карта кампуса", "Campus map")}</Link>} />
    {room.status === "loading" && <StateBlock variant="loading" message={tr(lang, "Загрузка аудитории…", "Loading room…")} />}
    {room.status === "error" && <StateBlock variant="error" message={tr(lang, "Не удалось загрузить аудиторию.", "Could not load room.")} />}
    {room.status === "ready" && <InteractiveCard tilt={false} className="grid gap-4">
      <p>{lang === "ru" ? room.value.buildingRu : room.value.buildingEn}
        {room.value.capacity > 0 && <> · {room.value.capacity} {tr(lang, "мест", "seats")}</>}</p>
      {room.value.equipment.length > 0 && <p>{room.value.equipment.join(", ")}</p>}
      <div className="flex items-center gap-3">
        <RoundButton aria-label={tr(lang, "Предыдущий день", "Previous day")} onClick={() => setRoomDay(value => addDays(value, -1))}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </RoundButton>
        <strong>{formatDay(roomDay, lang, { day: "numeric", month: "long", weekday: "short" })}</strong>
        <RoundButton aria-label={tr(lang, "Следующий день", "Next day")} onClick={() => setRoomDay(value => addDays(value, 1))}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </RoundButton>
      </div>
      {schedule.status === "loading" && <StateBlock variant="loading" message={tr(lang, "Загрузка занятости…", "Loading occupancy…")} />}
      {schedule.status === "error" && <StateBlock variant="error" message={tr(lang, "Не удалось загрузить занятость.", "Could not load occupancy.")} />}
      {schedule.status === "ready" && (schedule.value.items.length > 0 ? <ul className="grid gap-2">
        {schedule.value.items.map((item, index) => <li key={`${item.startsAt}:${item.kind}:${index}`}>
          {time.format(new Date(item.startsAt))}–{time.format(new Date(item.endsAt))}
          {" · "}{item.kind === "lesson" ? tr(lang, "Занятие", "Class") : tr(lang, "Бронь", "Reservation")}
        </li>)}
      </ul> : <StateBlock variant="empty" message={tr(lang, "На этот день записей нет.", "No entries for this day.")} />)}
    </InteractiveCard>}
  </div>;
}
