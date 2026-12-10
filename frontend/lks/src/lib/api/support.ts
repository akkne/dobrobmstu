import { z } from "zod";
import { apiJson, PortalApiError } from "@/lib/api/client";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export const supportServices = ["academic", "it", "facilities", "library"] as const;
const serviceSchema = z.enum(supportServices);
export type SupportService = z.infer<typeof serviceSchema>;

export function serviceName(service: SupportService, lang: Language): string {
  const names: Record<SupportService, [string, string]> = {
    academic: ["Учебный офис", "Academic office"],
    it: ["ИТ-поддержка", "IT support"],
    facilities: ["АХО / эксплуатация", "Facilities"],
    library: ["Библиотека", "Library"],
  };
  return tr(lang, ...names[service]);
}

const ticketSchema = z.object({
  id: z.string().uuid(),
  service: serviceSchema,
  location: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(["awaiting_ai", "ai_answered", "ai_unavailable", "kept", "withdrawn"]),
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
  advice: z.object({
    textRu: z.string(),
    textEn: z.string(),
    documentId: z.string().nullable(),
    documentVersion: z.string().nullable(),
    titleRu: z.string().nullable(),
    titleEn: z.string().nullable(),
  }).nullable(),
});

const pageSchema = z.object({ items: z.array(ticketSchema), nextCursor: z.string().nullable() });
export type SupportPage = z.infer<typeof pageSchema>;
export type SupportTicket = z.infer<typeof ticketSchema>;
export type SupportDraft = { service: SupportService; location: string; description: string };
export type SupportDecision = "keep" | "withdraw";

const path = "/api/v1/support/tickets";
const accessRequestReceipt = z.object({ id: z.string().uuid() });

export async function createAccessRequest(
  body: { contactEmail: string; description: string },
  lang: Language,
  idempotencyKey: string,
  signal: AbortSignal,
): Promise<string> {
  const { id } = await apiJson("/api/v1/support/access-requests", accessRequestReceipt, {
    method: "POST", body, lang, idempotencyKey, signal,
  });
  return id;
}

export async function listSupportTickets(lang: Language, cursor: string | null, signal?: AbortSignal): Promise<SupportPage> {
  const url = cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
  return apiJson(url, pageSchema, { lang, signal });
}

export async function requestSupportAdvice(body: SupportDraft, lang: Language, idempotencyKey: string): Promise<SupportTicket> {
  return apiJson(path, ticketSchema, { method: "POST", body, lang, idempotencyKey });
}

export async function decideSupportTicket(id: string, decision: SupportDecision, lang: Language): Promise<SupportTicket> {
  return apiJson(`${path}/${encodeURIComponent(id)}/decision`, ticketSchema, {
    method: "POST", body: { decision }, lang,
  });
}

export function supportError(error: unknown, lang: Language): string {
  const status = error instanceof PortalApiError ? error.status : 0;
  if (status === 401) return tr(lang, "Войдите в личный кабинет.", "Sign in to the portal.");
  if (status === 400) return tr(lang, "Проверьте данные обращения.", "Check the request details.");
  if (status === 409) return tr(lang, "Состояние обращения изменилось. Повторите действие.", "The request status changed. Try again.");
  if (status === 429) return tr(lang, "Повторите отправку через минуту.", "Try again in one minute.");
  return tr(lang, "Сервис обращений временно недоступен. Попробуйте ещё раз.", "Support is temporarily unavailable. Try again.");
}

const threadSchema = z.object({
  ticket: z.object({
    id: z.string().uuid(),
    revision: z.number().int(),
    status: z.enum(["new", "in_progress", "waiting_requester", "closed"]),
  }),
  history: z.array(z.object({
    revision: z.number().int(),
    action: z.enum(["reply", "clarify", "requester_reply", "close", "reopen", "resolved", "unresolved"]),
    text: z.string().nullable(),
    createdAt: z.string(),
  })),
  beforeRevision: z.number().int().nullable(),
});

export type SupportThread = z.infer<typeof threadSchema>;
export type ThreadAction = "requester_reply" | "resolved" | "unresolved";

export function readSupportThread(
  id: string, lang: Language, before?: number, signal?: AbortSignal,
): Promise<SupportThread> {
  const url = `${path}/${encodeURIComponent(id)}/thread`;
  return apiJson(before ? `${url}?before=${before}` : url, threadSchema, { lang, signal });
}

export function changeSupportThread(
  id: string, lang: Language, idempotencyKey: string,
  body: { revision: number; action: ThreadAction; text?: string },
): Promise<SupportThread> {
  return apiJson(`${path}/${encodeURIComponent(id)}/thread`, threadSchema, {
    method: "POST", body, lang, idempotencyKey,
  });
}
