import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import { PublishedLessonMaterials } from "@/lib/api/teaching";
import type { Language } from "@/lib/schemas/portal";

export const Interval = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("timed"), startsAt: z.string(), endsAt: z.string() }),
  z.object({ kind: z.literal("allDay"), startDate: z.string(), endDateExclusive: z.string(), timeZone: z.string() }),
]);
const Event = z.object({
  id: z.string().uuid(),
  title: z.string(),
  revision: z.number().int(),
  description: z.string().nullish(),
  locationText: z.string().nullish(),
  busy: z.boolean(),
  interval: Interval,
});
export type PersonalEvent = z.infer<typeof Event>;
const Clarification = z.object({
  status: z.literal("needsClarification"),
  fields: z.array(z.object({ field: z.string(), message: z.string() })),
});
const Item = z.object({ itemId: z.string().uuid(), title: z.string(), startsAt: z.string(), endsAt: z.string() });
const Window = z.object({ startsAt: z.string(), endsAt: z.string() });
const Proposal = z.object({
  id: z.string().uuid(),
  revision: z.number().int(),
  expiresAt: z.string(),
  items: z.array(Item),
  limits: z.object({ timeZone: z.string(), maxStudyMinutesPerDay: z.number(), breakMinutes: z.number() }),
  unscheduled: z.array(z.object({ title: z.string(), remainingMinutes: z.number().int() })),
  constraints: z.object({
    additionalBusyIntervals: z.array(Window).optional(),
    allowedWindows: z.array(Window).optional(),
    dailyLimits: z.array(z.object({ date: z.string().nullable(), minutes: z.number() })).optional(),
  }),
});
export type PlanPreview = z.infer<typeof Proposal>;
const Confirmation = z.object({ blockIds: z.array(z.string()), createdTaskIds: z.array(z.string()).optional() });
export const TaskDue = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("date"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), timeZone: z.string() }),
  z.object({ kind: z.literal("dateTime"), at: z.string().datetime({ offset: true }), timeZone: z.string() }),
]);
const Calendar = z.object({
  items: z.array(z.object({
    kind: z.enum(["lesson", "personalEvent", "studyBlock", "deadline"]),
    sourceId: z.string(),
    revision: z.number().int().positive().optional(),
    title: z.string().nullish(),
    startsAt: z.string(),
    endsAt: z.string(),
    room: z.string().nullish(),
    materials: PublishedLessonMaterials.optional(),
    interval: Interval.nullish(),
    conflict: z.boolean().optional(),
    due: TaskDue.optional(),
    taskSubject: z.string().nullish(),
  })),
  sources: z.object({ scheduling: z.string(), directory: z.string(), planner: z.string() }),
  undatedTasks: z.object({ id: z.string(), title: z.string(), taskSubject: z.string().nullish() }).array().default([]),
});
export type PersonalCalendarItem = z.infer<typeof Calendar>["items"][number];
export type UndatedCalendarTask = z.infer<typeof Calendar>["undatedTasks"][number];

export const addNaturalEvent = (text: string, key: string, lang: Language, signal?: AbortSignal) =>
  apiJson("/api/v1/assistant/planner/events", z.discriminatedUnion("status", [
    Clarification, z.object({ status: z.literal("created"), event: Event }),
  ]), { method: "POST", body: { text }, idempotencyKey: key, lang, signal });

export const generatePersonalPlan = (
  from: string, to: string, text: string, lang: Language, signal?: AbortSignal,
) => apiJson("/api/v1/assistant/planner/proposals", z.discriminatedUnion("status", [
  Clarification, z.object({ status: z.literal("draft"), proposal: Proposal }),
]), { method: "POST", body: { from, to, text }, lang, signal });

export const generateManualPlan = (from: string, to: string, lang: Language, signal?: AbortSignal) =>
    apiJson("/api/v1/planner/proposals", Proposal.extend({ status: z.literal("draft") }), {
      method: "POST", body: { from, to }, lang, signal,
    });

export const confirmPersonalPlan = (
  id: string, revision: number, itemIds: string[], key: string, lang: Language, signal?: AbortSignal,
) => apiJson(`/api/v1/planner/proposals/${encodeURIComponent(id)}/confirm`, Confirmation, {
  method: "POST", body: { revision, itemIds }, idempotencyKey: key, lang, signal,
});

export const readPersonalCalendar = (from: string, to: string, lang: Language, signal?: AbortSignal, includeUndated = false) =>
  apiJson(`/api/v1/me/calendar?${new URLSearchParams(includeUndated ? { from, to, includeUndated: "true" } : { from, to })}`,
    Calendar, { lang, signal });

export const readPersonalEvent = (id: string, lang: Language, signal?: AbortSignal) =>
  apiJson(`/api/v1/planner/events/${encodeURIComponent(id)}`, Event, { lang, signal });

export const writePersonalEvent = (
  body: { title: string; interval: z.infer<typeof Interval>; busy: boolean; revision?: number },
  lang: Language, options: { id?: string; key: string; signal?: AbortSignal },
) => apiJson(options.id ? `/api/v1/planner/events/${encodeURIComponent(options.id)}` : "/api/v1/planner/events", Event, {
  method: options.id ? "PATCH" : "POST",
  body, idempotencyKey: options.key, lang, signal: options.signal,
});

export const removePersonalEvent = (id: string, rev: number, lang: Language, signal?: AbortSignal) =>
  apiVoid(`/api/v1/planner/events/${encodeURIComponent(id)}?revision=${rev}`, { method: "DELETE", lang, signal });

export const removeStudyBlock = (id: string, rev: number, lang: Language, signal?: AbortSignal) =>
  apiVoid(`/api/v1/planner/study-blocks/${encodeURIComponent(id)}?revision=${rev}`, { method: "DELETE", lang, signal });


const Task = z.object({ id: z.string().uuid(), title: z.string(), estimatedMinutes: z.number().nullish() });
export type PersonalTask = z.infer<typeof Task>;
export const readPersonalTask = (id: string, lang: Language, signal?: AbortSignal) =>
  apiJson(`/api/v1/planner/tasks/${encodeURIComponent(id)}`, Task, { lang, signal });
