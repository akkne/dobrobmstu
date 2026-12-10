import { z } from "zod";
import { apiJson } from "./client";
import type { Language } from "@/lib/schemas/portal";

const rule = z.object({ enabled: z.boolean(), leadMinutes: z.number().int().min(0).max(1440) });
const types = z.object({
  classStart: rule, scheduleChange: rule, grades: rule, event: rule, deadline: rule, digest: rule,
});
const preferences = z.object({ revision: z.number().int().nonnegative(), types });
const path = "/api/v1/notifications/preferences";

export type NotificationPreferences = z.infer<typeof preferences>;
export const notificationTypes = types.keyof().options;

export function loadPreferences(lang: Language, signal: AbortSignal): Promise<NotificationPreferences> {
  return apiJson(path, preferences, { lang, signal });
}

export function savePreferences(lang: Language, body: NotificationPreferences): Promise<NotificationPreferences> {
  return apiJson(path, preferences, { method: "PUT", lang, body });
}
