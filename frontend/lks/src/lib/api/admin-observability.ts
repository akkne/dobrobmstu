import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";

const instant = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative();
const delivery = "/api/v1/admin/delivery";
const operations = "/api/v1/admin/operations";
const timingSchema = z.object({ previous: z.boolean(), count, meanSeconds: z.number() });
const deliveryBucketSchema = z.object({ type: z.string(), state: z.string(), previous: z.boolean(), count });
const deliveryOverviewSchema = z.object({
  updatedAt: instant, from: instant, previousFrom: instant, pending: count, oldestDueAt: instant.nullable(), failures: count,
  telegram: z.array(deliveryBucketSchema.extend({ attempts: count })),
  push: z.array(deliveryBucketSchema), timing: z.array(timingSchema),
});
const issueSchema = z.object({
  noticeId: z.string().uuid(), type: z.string(), state: z.string(), createdAt: instant, dueAt: instant,
  expiresAt: instant, deliveredAt: instant.nullable(), attempts: count,
});
const issuesSchema = z.object({ items: z.array(issueSchema), nextOffset: count.nullable(), updatedAt: instant });

const operationSchema = z.object({ operation: z.string(), outcome: z.string(), count, p95UpperMs: count.nullable() });
const failureSchema = z.object({ operation: z.string(), status: count, requestId: z.string(), at: instant });
const trafficSchema = z.object({
  updatedAt: instant, from: instant, previousFrom: instant, coverageFrom: instant,
  current: z.array(operationSchema), previous: z.array(operationSchema), lastFailures: z.array(failureSchema),
});
const healthSchema = z.object({
  updatedAt: instant,
  items: z.array(z.object({ service: z.string(), state: z.enum(["ready", "degraded", "unavailable", "unconfigured"]),
    status: count.nullable(), ms: z.number().nullable() })),
});
const activitySchema = z.object({
  updatedAt: instant, coverageFrom: instant, limited: z.boolean(),
  week: z.array(z.object({ role: z.string(), section: z.string(), current: count, previous: count })),
  month: z.array(z.object({ role: z.string(), section: z.string(), current: count, previous: count })),
});
const accountsSchema = z.object({
  updatedAt: instant, telegramLinks: count, emailVerification: z.boolean(),
  roles: z.array(z.object({ role: z.string(), count, disabled: count, unverified: count })),
});
const newsSchema = z.object({ updatedAt: instant, drafts: count, published: count, current: count, previous: count });
const liveSchema = z.object({ updatedAt: instant, active: count, started: count, previousStarted: count });
const gradesSchema = z.object({
  updatedAt: instant, lastImportAt: instant.nullable(),
  rows: z.array(z.object({ previous: z.boolean(), files: count, created: count, updated: count, unchanged: count })),
});
const scheduleSchema = z.object({
  updatedAt: instant, lastChange: instant.nullable(), lastImportAt: instant.nullable(), oldestPendingAt: instant.nullable(), pending: count, scheduled: count,
});
const librarySchema = z.object({
  updatedAt: instant, active: count, withdrawn: count, rejected: count, pending: count,
  oldestPendingAt: instant.nullable(), lastImportedAt: instant.nullable(),
});
const contextSchema = z.object({
  updatedAt: instant, pending: count, retrying: count, oldestPendingAt: instant.nullable(),
  rejected: count, lastEventAt: instant.nullable(),
});

const integrationsSchema = z.object({
  updatedAt: instant, lastSuccessfulAt: instant.nullable(), pending: count, retrying: count,
  oldestPendingAt: instant.nullable(), unresolved: count,
  failures: z.array(z.object({ code: z.string(), count })),
});

export type DeliveryOverview = z.infer<typeof deliveryOverviewSchema>;
export type Traffic = z.infer<typeof trafficSchema>;
export type Activity = z.infer<typeof activitySchema>;
export type AccountOverview = z.infer<typeof accountsSchema>;
export type ActivitySection = "portal" | "schedule" | "calls" | "assistant" | "support" | "news";

export function readDeliveryOverview(days: string, lang: Language, signal: AbortSignal): Promise<DeliveryOverview> {
  return apiJson(`${delivery}/overview?days=${days}`, deliveryOverviewSchema, { lang, signal });
}

export function readDeliveryIssues(query: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof issuesSchema>> {
  return apiJson(`${delivery}/issues?${query}`, issuesSchema, { lang, signal });
}

export function readTraffic(days: string, lang: Language, signal: AbortSignal): Promise<Traffic> {
  return apiJson(`${operations}/traffic?days=${days}`, trafficSchema, { lang, signal });
}

export function readHealth(_key: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof healthSchema>> {
  return apiJson(`${operations}/health`, healthSchema, { lang, signal });
}

export function readActivity(_key: string, lang: Language, signal: AbortSignal): Promise<Activity> {
  return apiJson(`${operations}/activity`, activitySchema, { lang, signal });
}

export function readAccounts(_key: string, lang: Language, signal: AbortSignal): Promise<AccountOverview> {
  return apiJson("/api/v1/admin/users/overview", accountsSchema, { lang, signal });
}

export function readNewsOverview(days: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof newsSchema>> {
  return apiJson(`/api/v1/admin/news/overview?days=${days}`, newsSchema, { lang, signal });
}

export function readLiveOverview(days: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof liveSchema>> {
  return apiJson(`/api/v1/live-rooms/overview?days=${days}`, liveSchema, { lang, signal });
}

export function readGradesOverview(days: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof gradesSchema>> {
  return apiJson(`/api/v1/admin/academic/grades/import/overview?days=${days}`, gradesSchema, { lang, signal });
}

export function readScheduleOverview(_key: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof scheduleSchema>> {
  return apiJson("/api/v1/admin/scheduling/data-overview", scheduleSchema, { lang, signal });
}

export function readLibraryOverview(_key: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof librarySchema>> {
  return apiJson(`${operations}/sources/library`, librarySchema, { lang, signal });
}

export function readContextOverview(_key: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof contextSchema>> {
  return apiJson(`${operations}/sources/context`, contextSchema, { lang, signal });
}

export function recordPortalActivity(section: ActivitySection, lang: Language, signal: AbortSignal): Promise<void> {
  return apiVoid("/api/v1/portal-activity", { method: "POST", body: { section }, lang, signal });
}

export function readIntegrationOverview(_key: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof integrationsSchema>> {
  return apiJson(`${operations}/sources/integrations`, integrationsSchema, { lang, signal });
}
