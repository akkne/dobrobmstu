import { z } from "zod";
import { apiJson } from "@/lib/api/client";
import { supportServices } from "@/lib/api/support";
import type { Language } from "@/lib/schemas/portal";

export const supportStatuses = ["new", "in_progress", "waiting_requester", "closed"] as const;
export const supportPriorities = ["low", "normal", "high", "urgent"] as const;
export const queueViews = ["attention", "all", "open", "mine", "unassigned", "overdue", "access", "awaiting_reply"] as const;
export const bookingStatuses = ["pending", "approved", "rejected", "conflict", "cancelled"] as const;
export const bookingKinds = ["booking", "transfer"] as const;

const instant = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();
const supportBase = "/api/v1/support/staff";
const schedulingBase = "/api/v1/admin/scheduling";

const workTicketSchema = z.object({
  id: z.string().uuid(),
  service: z.enum(supportServices),
  location: z.string().nullable(),
  description: z.string().nullable(),
  contactEmail: z.string().nullable(),
  status: z.enum(supportStatuses),
  priority: z.enum(supportPriorities),
  topic: z.string().nullable(),
  building: z.string().nullable(),
  assigneeId: z.string().uuid().nullable(),
  relatedTicketId: z.string().uuid().nullable(),
  revision: count,
  openedAt: instant,
  replyDueAt: instant,
  resolutionDueAt: instant,
  firstReplyAt: instant.nullable(),
  closedAt: instant.nullable(),
  reopenCount: count,
});

const workPageSchema = z.object({
  items: z.array(workTicketSchema), total: count, nextOffset: count.nullable(), updatedAt: instant,
});

const journalSchema = z.object({
  action: z.string(), revision: count, actorId: z.string().uuid().nullable(),
  text: z.string().nullable(), value: z.string().nullable(), createdAt: instant,
});

const threadSchema = z.object({
  ticket: workTicketSchema, history: z.array(journalSchema), beforeRevision: count.nullable(),
});

const workPeriodSchema = z.object({
  opened: count, closed: count, reopened: count, replied: count, closedTickets: count, reopenedAfterClose: count, meanReplyHours: z.number().nullable(),
  meanResolutionHours: z.number().nullable(), aiKept: count, aiWithdrawn: count, aiAnswered: count, aiUnavailable: count,
});

const workOverviewSchema = z.object({
  updatedAt: instant, from: instant, previousFrom: instant,
  open: count, unassigned: count, awaitingReply: count, overdue: count, access: count, waitingForAi: count,
  current: workPeriodSchema, previous: workPeriodSchema, openByService: z.record(count),
});

export type WorkOverview = z.infer<typeof workOverviewSchema>;
export type WorkPage = z.infer<typeof workPageSchema>;
export type WorkThread = z.infer<typeof threadSchema>;
export type WorkTicket = z.infer<typeof workTicketSchema>;
export type QueueView = typeof queueViews[number];
export type WorkAction =
  | { action: "assign"; assigneeId: string | null }
  | { action: "transfer"; service: WorkTicket["service"] }
  | { action: "classify"; priority: WorkTicket["priority"]; topic: string; building: string }
  | { action: "link"; relatedTicketId: string | null }
  | { action: "reply" | "clarify" | "note" | "external_reply"; text: string }
  | { action: "close" | "reopen" };

export function readWorkPage(query: string, lang: Language, signal: AbortSignal): Promise<WorkPage> {
  return apiJson(`${supportBase}/work?${query}`, workPageSchema, { lang, signal });
}

export function readWorkOverview(days: string, lang: Language, signal: AbortSignal): Promise<WorkOverview> {
  return apiJson(`${supportBase}/overview?days=${days}`, workOverviewSchema, { lang, signal });
}

export function readWorkThread(id: string, lang: Language, signal: AbortSignal, before?: number): Promise<WorkThread> {
  const path = `${supportBase}/work/${encodeURIComponent(id)}`;
  return apiJson(before ? `${path}?before=${before}` : path, threadSchema, { lang, signal });
}

export function writeWorkThread(
  id: string, revision: number, action: WorkAction, command: string, lang: Language, signal: AbortSignal,
): Promise<WorkThread> {
  return apiJson(`${supportBase}/work/${encodeURIComponent(id)}`, threadSchema, {
    method: "POST", body: { revision, ...action }, idempotencyKey: command, lang, signal,
  });
}

const bookingSchema = z.object({
  id: z.string().uuid(), kind: z.enum(bookingKinds), roomId: z.string(), lessonId: z.string().nullable(),
  startsAt: instant, endsAt: instant, status: z.enum(bookingStatuses), revision: count,
  reason: z.string().nullable(), decidedAt: instant.nullable(),
});
const bookingPageSchema = z.object({
  items: z.array(z.object({ request: bookingSchema, room: z.string().nullable(), createdAt: instant.nullable() })),
  nextCursor: count.nullable(), updatedAt: instant,
});
const bookingBucketSchema = z.object({ kind: z.enum(bookingKinds), status: z.enum(bookingStatuses), count });
const bookingOverviewSchema = z.object({
  pending: count, oldestAt: instant.nullable(), unknownAge: count, updatedAt: instant,
  current: z.array(bookingBucketSchema), previous: z.array(bookingBucketSchema),
});
const occupancySchema = z.object({
  items: z.array(z.object({ kind: z.enum(["lesson", "reservation"]), startsAt: instant, endsAt: instant })),
  nextCursor: z.string().nullable(),
});
export type BookingPage = z.infer<typeof bookingPageSchema>;
export type Booking = z.infer<typeof bookingSchema>;
export type BookingOverview = z.infer<typeof bookingOverviewSchema>;

export function readBookingPage(query: string, lang: Language, signal: AbortSignal): Promise<BookingPage> {
  return apiJson(`${schedulingBase}/requests?${query}`, bookingPageSchema, { lang, signal });
}

export function readBookingOverview(days: string, lang: Language, signal: AbortSignal): Promise<BookingOverview> {
  return apiJson(`${schedulingBase}/overview?days=${days}`, bookingOverviewSchema, { lang, signal });
}

export function readBooking(id: string, lang: Language, signal: AbortSignal): Promise<Booking> {
  return apiJson(`/api/v1/requests/${encodeURIComponent(id)}`, bookingSchema, { lang, signal });
}

export function readOccupancy(id: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof occupancySchema>> {
  return apiJson(`${schedulingBase}/requests/${encodeURIComponent(id)}/occupancy`, occupancySchema, { lang, signal });
}

export function decideBooking(
  booking: Booking, decision: "approve" | "reject", reason: string, command: string, lang: Language, signal: AbortSignal,
): Promise<Booking> {
  return apiJson(`/api/v1/requests/${encodeURIComponent(booking.id)}/decision`, bookingSchema, {
    method: "POST", body: { decision, revision: booking.revision, reason }, idempotencyKey: command, lang, signal,
  });
}
