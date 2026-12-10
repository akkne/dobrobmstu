import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";

const root = "/api/v1/integrations";
const uuid = z.string().uuid();
const date = z.string().datetime({ offset: true });
const list = <S extends z.ZodTypeAny>(item: S) => z.object({
  items: z.array(item),
  nextCursor: uuid.nullish(),
});

export const directionSchema = z.enum(["import_only", "export_only", "bidirectional"]);
export const conflictPolicySchema = z.enum(["external_wins_with_backup", "field_merge", "internal_wins", "external_wins", "manual"]);

const providerSchema = z.object({
  providerKey: z.string().regex(/^[a-z][a-z0-9_]*$/),
  authKind: z.enum(["oauth2_pkce", "app_specific_password"]),
  displayName: z.string(),
  isEnabled: z.boolean(),
  supportedDirections: z.array(directionSchema),
});

const connectionSchema = z.object({
  id: uuid,
  providerKey: z.string(),
  externalAccountLabel: z.string(),
  status: z.enum(["validating", "connected", "paused", "reauthorization_required", "disconnecting", "disconnected"]),
  lastHealthCheckAt: date.nullable(),
  lastErrorCode: z.string().nullable(),
});

const configSchema = z.object({
  id: uuid,
  isEnabled: z.boolean(),
  direction: directionSchema,
  conflictPolicy: conflictPolicySchema,
  automaticSync: z.boolean(),
  autoSyncIntervalMinutes: z.number().int(),
  revision: z.number().int(),
  lastSuccessAt: date.nullable(),
  lastAttemptAt: date.nullable(),
  syncPhase: z.string(),
  initialSyncJobId: uuid.nullish(),
});

const calendarSchema = z.object({
  id: uuid,
  displayName: z.string(),
  timeZone: z.string().nullable(),
  accessRole: z.enum(["reader", "free_busy", "writer", "owner"]),
  isDeletedUpstream: z.boolean(),
  capabilities: z.array(z.string()),
  syncConfig: configSchema.nullable(),
});

const statusSchema = z.enum(["pending", "running", "succeeded", "retry_scheduled", "dead_letter", "cancelled"]);
const jobSchema = z.object({
  id: uuid,
  kind: z.string(),
  status: statusSchema,
  createdAt: date,
  completedAt: date.nullable(),
  errorCode: z.string().nullable(),
});

const conflictSchema = z.object({
  id: uuid,
  syncConfigId: uuid,
  conflictType: z.string(),
  status: z.string(),
  createdAt: date,
});

const eventTimeSchema = z.object({
  startDate: z.string().nullable(),
  endDateExclusive: z.string().nullable(),
  startDateTime: date.nullable(),
  endDateTime: date.nullable(),
  floatingStart: z.string().nullable(),
  floatingEnd: z.string().nullable(),
  ianaTimeZone: z.string().nullable(),
});

const eventSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  status: z.enum(["confirmed", "tentative", "cancelled"]),
  time: eventTimeSchema,
  recurrence: z.array(z.string()).nullable(),
  recurringMasterExternalId: z.string().nullable(),
  originalOccurrence: eventTimeSchema.nullable(),
});

const calendarEventSchema = z.object({
  id: uuid,
  targetSyncConfigId: uuid.nullable(),
  originSyncConfigId: uuid.nullable(),
  revision: z.number().int(),
  event: eventSchema,
});

const connectResult = z.discriminatedUnion("flow", [
  z.object({
    flow: z.literal("oauth_redirect"),
    authorizationUrl: z.string().url().refine((value) => URL.canParse(value) && new URL(value).origin === "https://accounts.google.com"),
  }),
  z.object({ flow: z.literal("direct_connected"), connection: connectionSchema }),
]);

export type IntegrationDirection = z.infer<typeof directionSchema>;
export type ConflictPolicy = z.infer<typeof conflictPolicySchema>;
export type IntegrationProvider = z.infer<typeof providerSchema>;
export type IntegrationConnection = z.infer<typeof connectionSchema>;
export type IntegrationCalendar = z.infer<typeof calendarSchema>;
export type IntegrationJob = z.infer<typeof jobSchema>;
export type IntegrationConflict = z.infer<typeof conflictSchema>;
export type IntegrationCalendarEvent = z.infer<typeof calendarEventSchema>;
export type SyncEvent = z.infer<typeof eventSchema>;

type GetOptions = { lang: Language; signal?: AbortSignal };
type Settings = Pick<z.infer<typeof configSchema>, "isEnabled" | "direction" | "conflictPolicy" | "automaticSync" | "autoSyncIntervalMinutes">;

export async function listIntegrations(options: GetOptions): Promise<{
  providers: IntegrationProvider[];
  connections: IntegrationConnection[];
}> {
  const [providers, connections] = await Promise.all([
    apiJson(root + "/providers", list(providerSchema), options),
    apiJson(root + "/connections", list(connectionSchema), options),
  ]);
  return { providers: providers.items, connections: connections.items };
}

export async function connectIntegration(
  provider: IntegrationProvider,
  body: { requestedDirection: IntegrationDirection } | { email: string; appSpecificPassword: string },
  lang: Language,
  existing?: string,
  idempotencyKey: string = crypto.randomUUID(),
): Promise<z.infer<typeof connectResult>> {
  const path = existing ? "/connections/" + existing + "/reconnect" : "/connections/" + provider.providerKey + "/init";
  return apiJson(root + path, connectResult, { method: "POST", body, lang, idempotencyKey });
}

export async function listIntegrationCalendars(id: string, options: GetOptions, refresh = false): Promise<{
  items: IntegrationCalendar[]; refreshJobId?: string | null;
}> {
  return apiJson(root + "/connections/" + id + "/calendars" + (refresh ? "?refresh=true" : ""),
    list(calendarSchema).extend({ refreshJobId: uuid.nullish() }), options);
}

export async function saveCalendarIntegration(
  id: string, calendar: IntegrationCalendar, settings: Settings, lang: Language,
): Promise<z.infer<typeof configSchema>> {
  return apiJson(root + "/connections/" + id + "/calendars/" + calendar.id + "/sync-config", configSchema, {
    method: "PUT",
    body: { ...settings, expectedRevision: calendar.syncConfig?.revision },
    lang,
  });
}

export async function requestCalendarSync(
  id: string, full: boolean, lang: Language, idempotencyKey: string = crypto.randomUUID(),
): Promise<string> {
  const result = await apiJson(root + "/sync-configs/" + id + "/sync", z.object({ jobId: uuid }), {
    method: "POST", body: { mode: full ? "full_resync" : "incremental" }, lang, idempotencyKey,
  });
  return result.jobId;
}

export async function getIntegrationJob(id: string, options: GetOptions): Promise<IntegrationJob> {
  return apiJson(root + "/jobs/" + id, jobSchema, options);
}

export async function listIntegrationHistory(id: string, options: GetOptions, cursor?: string): Promise<{
  items: IntegrationJob[]; nextCursor?: string | null;
}> {
  const query = new URLSearchParams({ limit: "10" });
  if (cursor) query.set("cursor", cursor);
  return apiJson(root + "/connections/" + id + "/history?" + query, list(jobSchema), options);
}

export async function changeIntegrationStatus(id: string, action: "pause" | "resume", lang: Language): Promise<IntegrationConnection> {
  return apiJson(root + "/connections/" + id + "/" + action, connectionSchema, { method: "POST", lang });
}

export async function disconnectIntegration(id: string, purge: boolean, lang: Language): Promise<string> {
  const response = await apiJson(root + "/connections/" + id + "/disconnect", z.object({ cleanupJobId: uuid }), {
    method: "POST", body: { dataPolicy: purge ? "purge_imported" : "keep_detached" }, lang,
  });
  return response.cleanupJobId;
}

export async function deleteIntegration(id: string, lang: Language): Promise<void> {
  return apiVoid(root + "/connections/" + id + "/data", { method: "DELETE", lang });
}

export async function listIntegrationConflicts(options: GetOptions): Promise<IntegrationConflict[]> {
  return (await apiJson(root + "/conflicts", list(conflictSchema), options)).items;
}

export async function resolveIntegrationConflict(
  id: string, resolution: "keep_internal" | "accept_external" | "dismiss", lang: Language,
): Promise<string | null> {
  const response = await apiJson(root + "/conflicts/" + id + "/resolve", z.object({ syncJobId: uuid.nullable() }), {
    method: "POST", body: { resolution }, lang,
  });
  return response.syncJobId;
}

export async function listIntegrationEvents(options: GetOptions, cursor?: string, configId?: string): Promise<{
  items: IntegrationCalendarEvent[]; nextCursor?: string | null;
}> {
  const query = new URLSearchParams({ limit: "100" });
  if (cursor) query.set("cursor", cursor);
  if (configId) query.set("syncConfigId", configId);
  return apiJson(root + "/calendar-events?" + query, list(calendarEventSchema), options);
}

export async function saveIntegrationEvent(config: string, event: SyncEvent, lang: Language, item?: IntegrationCalendarEvent): Promise<void> {
  await apiJson(root + "/sync-configs/" + config + "/events" + (item ? "/" + item.id : ""),
    z.object({ id: uuid, revision: z.number().int() }), {
      method: item ? "PUT" : "POST", body: { event, expectedRevision: item?.revision }, lang,
    });
}

export async function deleteIntegrationEvent(config: string, item: IntegrationCalendarEvent, lang: Language): Promise<void> {
  await apiVoid(root + "/sync-configs/" + config + "/events/" + item.id + "?expectedRevision=" + item.revision,
    { method: "DELETE", lang });
}
