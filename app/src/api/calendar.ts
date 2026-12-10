import { z } from "zod";
import type { Gateway } from "./client";
import { query } from "./contracts";
import { portalTime } from "../dates";

export const interval = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("timed"), startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }) }),
  z.object({ kind: z.literal("allDay"), startDate: z.string(), endDateExclusive: z.string(), timeZone: z.string() }),
]);
export const personalEvent = z.object({
  id: z.string(), title: z.string(), revision: z.number().int(), interval, busy: z.boolean(),
  locationText: z.string().nullish(), description: z.string().nullish(),
});
export const publishedMaterials = z.object({ topic: z.string().nullable(), description: z.string().nullable(), homework: z.string().nullable() });
const entry = z.object({
  kind: z.enum(["lesson", "personalEvent", "deadline", "studyBlock"]), sourceId: z.string(), revision: z.number().int().optional(),
  title: z.string().nullish(), startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }),
  materials: publishedMaterials.optional(), interval: interval.nullish(), room: z.string().nullish(), conflict: z.boolean().optional(), taskSubject: z.string().nullish(),
});
export type AgendaItem = z.infer<typeof entry>;
const calendar = z.object({
  items: z.array(entry), undatedTasks: z.array(z.object({ id: z.string(), title: z.string() })).default([]),
  sources: z.object({ scheduling: z.string(), directory: z.string(), planner: z.string() }),
});

export function readCalendar(api: Gateway, start: string, end: string) {
  return api.request(query("/me/calendar", { from: portalTime(start), to: portalTime(end), includeUndated: "true" }), calendar);
}

export function campusDateTime(instant: string) {
  const local = new Date(Date.parse(instant) + 3 * 3_600_000).toISOString();
  return { day: local.slice(0, 10), time: local.slice(11, 16) };
}

export function agendaDay(item: AgendaItem) {
  return item.interval?.kind === "allDay" ? item.interval.startDate : campusDateTime(item.startsAt).day;
}
