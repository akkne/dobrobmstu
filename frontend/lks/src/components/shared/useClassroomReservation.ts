"use client";

import { useEffect, useRef, useState } from "react";
import {
  findClassrooms,
  readClassroomSchedule,
  reservationError,
  reserveClassroom,
  type ClassroomAvailability,
  type ClassroomReservation,
  type ClassroomRoom,
  type ClassroomSchedule,
  type ReservationError,
} from "@/lib/api/classroom-reservation";
import { addDays, isoFromDate, validDate } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";

type Draft = { day: string; start: string; end: string; capacity: string; equipment: string };
type Search =
  | { status: "idle" | "loading" }
  | { status: "ready"; page: ClassroomAvailability }
  | { status: "error"; error: ReservationError };
type Confirmation =
  | { status: "idle" | "loading" }
  | { status: "error"; error: ReservationError }
  | { status: "confirmed"; reservation: ClassroomReservation };
type Calendar =
  | { status: "idle" | "loading" }
  | { status: "error" }
  | { status: "ready"; page: ClassroomSchedule };

const time = (day: string, value: string) => `${day}T${value}:00+03:00`;
const moscowDay = (instant: number) => isoFromDate(new Date(instant + 3 * 60 * 60 * 1000));

export function useClassroomReservation(lang: Language) {
  const [draft, setDraft] = useState<Draft>(() => ({
    day: addDays(moscowDay(Date.now()), 1),
    start: "17:00",
    end: "18:00",
    capacity: "1",
    equipment: "",
  }));
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const [selected, setSelected] = useState<ClassroomRoom | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>({ status: "idle" });
  const [calendar, setCalendar] = useState<Calendar>({ status: "idle" });
  const request = useRef<AbortController | null>(null);
  const keys = useRef(new Map<string, string>());

  useEffect(() => () => request.current?.abort(), []);

  const startsAt = time(draft.day, draft.start);
  const endsAt = time(draft.day, draft.end);
  const isPending = search.status === "loading" || confirmation.status === "loading" || calendar.status === "loading";

  function update(field: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setSearch({ status: "idle" });
    setSelected(null);
    setConfirmation({ status: "idle" });
    setCalendar({ status: "idle" });
  }

  async function find(cursor?: string) {
    if (request.current) return;
    if (!validDate(draft.day) || !(Date.parse(startsAt) > Date.now()) ||
        !(Date.parse(endsAt) > Date.parse(startsAt)) || !/^[1-9]\d*$/.test(draft.capacity) ||
        Number(draft.capacity) > 2_147_483_647) {
      setSearch({ status: "error", error: "invalid" });
      return;
    }

    const prior = cursor && search.status === "ready" ? search.page.items : [];
    const controller = new AbortController();
    request.current = controller;
    setSearch({ status: "loading" });
    setSelected(null);
    setConfirmation({ status: "idle" });
    setCalendar({ status: "idle" });
    try {
      const page = await findClassrooms(
        { from: startsAt, to: endsAt, capacity: draft.capacity, equipment: draft.equipment, cursor },
        { lang, signal: controller.signal },
      );
      const rooms = new Map([...prior, ...page.items].map((room) => [room.id, room]));
      if (!controller.signal.aborted) {
        setSearch({ status: "ready", page: { ...page, items: Array.from(rooms.values()) } });
      }
    } catch (error) {
      if (!controller.signal.aborted) setSearch({ status: "error", error: reservationError(error) });
    } finally {
      request.current = null;
    }
  }

  function select(room: ClassroomRoom) {
    setSelected(room);
    setConfirmation({ status: "idle" });
    setCalendar({ status: "idle" });
  }

  async function readCalendar(reservation: ClassroomReservation, controller: AbortController) {
    const day = moscowDay(Date.parse(reservation.startsAt));
    setCalendar({ status: "loading" });
    try {
      const page = await readClassroomSchedule(
        reservation.roomId,
        { from: time(day, "00:00"), to: time(addDays(day, 1), "00:00") },
        { lang, signal: controller.signal },
      );
      if (!controller.signal.aborted) setCalendar({ status: "ready", page });
    } catch {
      if (!controller.signal.aborted) setCalendar({ status: "error" });
    }
  }

  async function confirm() {
    if (!selected || request.current || confirmation.status === "confirmed") return;
    const controller = new AbortController();
    request.current = controller;
    const body = { roomId: selected.id, startsAt, endsAt };
    const identity = JSON.stringify(body);
    const key = keys.current.get(identity) ?? crypto.randomUUID();
    keys.current.set(identity, key);
    setConfirmation({ status: "loading" });
    try {
      const reservation = await reserveClassroom(body, key, { lang, signal: controller.signal });
      if (controller.signal.aborted) return;
      setConfirmation({ status: "confirmed", reservation });
      await readCalendar(reservation, controller);
    } catch (error) {
      if (!controller.signal.aborted) setConfirmation({ status: "error", error: reservationError(error) });
    } finally {
      request.current = null;
    }
  }

  async function refreshCalendar() {
    if (confirmation.status !== "confirmed" || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    try {
      await readCalendar(confirmation.reservation, controller);
    } finally {
      request.current = null;
    }
  }

  return { draft, update, search, find, selected, select, confirmation, confirm, calendar, refreshCalendar, isPending };
}
