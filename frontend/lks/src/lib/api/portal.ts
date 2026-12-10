import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import {
  ApiLessonSchema,
  AssistantActionSchema,
  AssistantSourceSchema,
  BookingStatusSchema,
  GroupOptionSchema,
  type GroupOption,
  type Language,
  type Lesson,
} from "@/lib/schemas/portal";

const GroupsListSchema = z.union([
  z.object({ items: z.array(GroupOptionSchema) }),
  z.array(GroupOptionSchema).transform((items) => ({ items })),
]);

const ScheduleListSchema = z.object({
  items: z.array(ApiLessonSchema),
});

const AssistantReplySchema = z.object({
  text: z.string(),
  sources: z.array(AssistantSourceSchema),
  action: AssistantActionSchema.nullable().optional(),
});

const RoomApiSchema = z.object({
  id: z.string(),
  label: z.string(),
  buildingRu: z.string(),
  buildingEn: z.string(),
  capacity: z.number().int(),
  equipment: z.array(z.string()),
  accessible: z.boolean(),
});

const BookingApiSchema = z.object({
  id: z.string(),
  authorUserId: z.string(),
  authorName: z.string(),
  kind: z.enum(["booking", "transfer"]),
  roomId: z.string(),
  title: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  lessonId: z.string().nullable().optional(),
  status: BookingStatusSchema,
  revision: z.number().int(),
  decisionReason: z.string().nullable().optional(),
});

const TicketApiSchema = z.object({
  id: z.string(),
  service: z.string(),
  location: z.string(),
  description: z.string(),
  status: z.enum(["pending", "in_progress", "resolved"]),
  createdAt: z.string(),
  revision: z.number().int(),
});

const NewsApiSchema = z.object({
  items: z.array(z.union([
    z.object({
      id: z.string(),
      title: z.string(),
      body: z.string(),
      publishedAt: z.string(),
    }).transform(({ id, title, body, publishedAt }) => ({
      id, titleRu: title, titleEn: title, bodyRu: body, bodyEn: body, publishedAt,
    })),
    z.object({
      id: z.string(),
      titleRu: z.string(),
      titleEn: z.string(),
      bodyRu: z.string(),
      bodyEn: z.string(),
      publishedAt: z.string(),
    }),
  ])),
});

const GradesApiSchema = z.object({
  items: z.array(
    z.object({
      gradeId: z.string(),
      offeringId: z.string(),
      subject: z.string(),
      assessmentId: z.string(),
      value: z.string(),
      scale: z.string(),
      assessedAt: z.string(),
    }),
  ),
});

export function apiLessonToUi(item: z.infer<typeof ApiLessonSchema>): Lesson {
  return {
    id: item.id,
    day: item.startsAt.slice(0, 10),
    start: item.startsAt.slice(11, 16),
    end: item.endsAt.slice(11, 16),
    title: item.title,
    kind: item.kind,
    room: item.room ?? null,
    teacher: item.teacher ?? null,
    topic: item.topic ?? null,
    status: item.status === "rescheduled" ? "moved" : item.status,
    previousTime: item.previousTime ?? null,
  };
}

function compareApiLessons(
  a: z.infer<typeof ApiLessonSchema>,
  b: z.infer<typeof ApiLessonSchema>,
): number {
  const aMs = Date.parse(a.startsAt);
  const bMs = Date.parse(b.startsAt);
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return aMs - bMs;
  }
  const byStart = a.startsAt.localeCompare(b.startsAt);
  if (byStart !== 0) return byStart;
  const byEnd = a.endsAt.localeCompare(b.endsAt);
  if (byEnd !== 0) return byEnd;
  return a.id.localeCompare(b.id);
}

export async function fetchGroups(
  lang: Language,
  query?: string,
  signal?: AbortSignal,
): Promise<{ items: GroupOption[] }> {
  const qs = query ? `?q=${encodeURIComponent(query)}&limit=100` : "?limit=100";
  return apiJson(`/api/v1/groups${qs}`, GroupsListSchema, { lang, signal });
}

export async function fetchGroupSchedule(
  groupId: string,
  fromIso: string,
  toIso: string,
  lang: Language,
  signal?: AbortSignal,
): Promise<Lesson[]> {
  const encodedGroupId = encodeURIComponent(groupId).replace(/%2F/gi, "/");
  const url = `/api/v1/groups/${encodedGroupId}/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`;
  const res = await apiJson(url, ScheduleListSchema, { lang, signal });
  return [...res.items].sort(compareApiLessons).map(apiLessonToUi);
}

export async function selectAcademicGroup(
  groupId: string,
  lang: Language,
  signal?: AbortSignal,
): Promise<void> {
  await apiVoid("/api/v1/academic/me/group", {
    method: "PUT",
    body: { groupId },
    lang,
    signal,
  });
}

export async function askLiveAssistant(
  question: string,
  groupId: string | null,
  lang: Language,
  signal?: AbortSignal,
) {
  return apiJson("/api/v1/assistant/questions", AssistantReplySchema, {
    method: "POST",
    body: groupId ? { question, groupId } : { question },
    lang,
    signal,
  });
}

export async function searchAvailableRooms(
  params: { from: string; to: string; capacity: number; equipment?: string },
  lang: Language,
) {
  const qs = new URLSearchParams({
    from: params.from,
    to: params.to,
    capacity: String(params.capacity),
  });
  if (params.equipment) qs.set("equipment", params.equipment);
  return apiJson(`/api/v1/rooms?${qs.toString()}`, z.object({ items: z.array(RoomApiSchema) }), {
    lang,
  });
}

export async function listBookingRequests(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/requests", z.object({ items: z.array(BookingApiSchema) }), {
    lang,
    signal,
  });
}

export async function createBookingRequestApi(
  body: {
    kind: "booking" | "transfer";
    roomId: string;
    title: string;
    startsAt: string;
    endsAt: string;
    lessonId?: string;
  },
  idempotencyKey: string,
  lang: Language,
) {
  return apiJson("/api/v1/requests", BookingApiSchema, {
    method: "POST",
    body,
    idempotencyKey,
    lang,
  });
}

export async function fetchBookingRequestApi(requestId: string, lang: Language) {
  return apiJson(`/api/v1/requests/${encodeURIComponent(requestId)}`, BookingApiSchema, { lang });
}

export async function decideBookingRequestApi(
  requestId: string,
  decision: "approve" | "reject",
  revision: number,
  idempotencyKey: string,
  lang: Language,
) {
  return apiJson(
    `/api/v1/requests/${encodeURIComponent(requestId)}/decision`,
    BookingApiSchema,
    {
      method: "POST",
      body: { decision, revision },
      idempotencyKey,
      lang,
    },
  );
}

export async function cancelBookingRequestApi(
  requestId: string,
  revision: number,
  idempotencyKey: string,
  lang: Language,
) {
  return apiJson(
    `/api/v1/requests/${encodeURIComponent(requestId)}/cancel`,
    BookingApiSchema,
    {
      method: "POST",
      body: { revision },
      idempotencyKey,
      lang,
    },
  );
}

export async function listTicketsApi(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/tickets", z.object({ items: z.array(TicketApiSchema) }), {
    lang,
    signal,
  });
}

export async function createTicketApi(
  body: { service: string; location: string; description: string },
  lang: Language,
) {
  return apiJson("/api/v1/tickets", TicketApiSchema, {
    method: "POST",
    body,
    lang,
  });
}

export async function fetchCampusNews(lang: Language) {
  return apiJson("/api/v1/news", NewsApiSchema, { lang });
}

export async function fetchStudentGrades(lang: Language) {
  return apiJson("/api/v1/academic/me/grades", GradesApiSchema, { lang });
}
