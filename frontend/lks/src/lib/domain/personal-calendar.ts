import type { PersonalCalendarItem, PersonalEvent } from "@/lib/api/planner";
import { addDays } from "@/lib/i18n/format";

export function localDate(value: string | Date): string {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

export function localTime(value: string): string {
  const date = new Date(value);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export const localInstant = (day: string, time = "00:00") => new Date(`${day}T${time}:00`).toISOString();
export const eventDate = (event: PersonalEvent) =>
  event.interval.kind === "allDay" ? event.interval.startDate : localDate(event.interval.startsAt);

export function calendarItemsOn(items: PersonalCalendarItem[], day: string) {
  const start = localInstant(day);
  const end = localInstant(addDays(day, 1));
  return items.filter((item) => {
    if (item.interval?.kind === "allDay") {
      return item.interval.startDate <= day && item.interval.endDateExclusive > day;
    }
    return new Date(item.startsAt).getTime() < new Date(end).getTime() &&
      (item.kind === "deadline" ? localDate(item.startsAt) === day : new Date(item.endsAt).getTime() > new Date(start).getTime());
  }).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export function planningError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function newCommandKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}
