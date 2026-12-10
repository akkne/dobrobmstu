import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import {
  ApiLessonSchema,
  AssistantReplySchema,
  type AssistantReply,
  BookingStatusSchema,
  GroupOptionSchema,
  type GroupOption,
  type Language,
  type Lesson,
  TeacherInfoSchema,
  type TeacherInfo,
} from "@/lib/schemas/portal";

const GroupsListSchema = z.union([
  z.object({ items: z.array(GroupOptionSchema) }),
  z.array(GroupOptionSchema).transform((items) => ({ items })),
]);

const ScheduleListSchema = z.object({
  items: z.array(ApiLessonSchema),
});
const ScheduleTeachersListSchema = z.object({
  items: z.array(TeacherInfoSchema),
});

const RoomApiSchema = z.object({
  id: z.string(),
  label: z.string(),
  capacity: z.number().int(),
  equipment: z.array(z.string()),
  buildingRu: z.string().optional(),
  buildingEn: z.string().optional(),
});
const roomDirectoryCard = z.union([
  RoomApiSchema,
  z.object({ data: z.object({
    id: z.string(), number: z.string(), building: z.string(), capacity: z.number().int(), equipment: z.array(z.string()),
  }) }).transform(({ data }) => ({ ...data, label: data.number, buildingRu: data.building, buildingEn: data.building })),
]);

export const readRoomCard = (id: string, lang: Language, signal?: AbortSignal) =>
  apiJson(`/api/v1/directory/rooms/${encodeURIComponent(id)}`, roomDirectoryCard, { lang, signal });

export const searchRooms = (query: string, lang: Language, signal?: AbortSignal) =>
  apiJson(`/api/v1/search?q=${encodeURIComponent(query)}`, z.object({ rooms: z.array(RoomApiSchema) }), { lang, signal });

export type AvailableRoom = z.infer<typeof RoomApiSchema>;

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

export function apiLessonToUi(item: z.infer<typeof ApiLessonSchema>): Lesson {
  return {
    id: item.id,
    groupId: item.groupId,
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

const academicProfile = z.object({
  selectedGroupId: z.string().nullish(),
  groups: z.array(z.union([GroupOptionSchema, z.string()])),
});

export async function readAcademicProfile(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/academic/me", academicProfile, { lang, signal });
}

export function readGroupPreference(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/academic/me/group", z.object({ selectedGroupId: z.string().nullable() }), { lang, signal });
}

export function fetchStudyGroups(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/study-groups", z.object({ groups: z.array(GroupOptionSchema) }), { lang, signal });
}

export async function fetchGroups(
  lang: Language,
  query?: string,
  signal?: AbortSignal,
): Promise<{ items: GroupOption[]; catalog: GroupOption[] }> {
  const qs = query ? `?q=${encodeURIComponent(query)}&limit=2000` : "?limit=2000";
  const [available, catalog] = await Promise.all([
    apiJson(`/api/v1/groups${qs}`, GroupsListSchema, { lang, signal }),
    fetchStudyGroups(lang, signal).catch(() => undefined),
  ]);
  const byName = new Map(catalog?.groups.map((g) => [g.name, g]));
  return { catalog: catalog?.groups ?? [], items: available.items.map((g) => {
    const entry = byName.get(g.name);
    return { ...g, faculty: entry?.faculty, department: entry?.department };
  }) };
}

export async function fetchGroupSchedule(
  groupId: string,
  fromIso: string,
  toIso: string,
  lang: Language,
  signal?: AbortSignal,
): Promise<Lesson[]> {
  const url = `/api/v1/schedule-catalog/groups/schedule?group=${encodeURIComponent(groupId)}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`;
  const res = await apiJson(url, ScheduleListSchema, { lang, signal });
  return [...res.items].sort(compareApiLessons).map(apiLessonToUi);
}

export async function fetchTeachers(lang: Language, signal?: AbortSignal): Promise<TeacherInfo[]> {
  const res = await apiJson("/api/v1/schedule-catalog/teachers", ScheduleTeachersListSchema, { lang, signal });
  return res.items;
}

export async function fetchTeacherSchedule(
  teacherId: string,
  fromIso: string,
  toIso: string,
  lang: Language,
  signal?: AbortSignal,
): Promise<Lesson[]> {
  const res = await apiJson(
    `/api/v1/schedule-catalog/teachers/${encodeURIComponent(teacherId)}/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    ScheduleListSchema,
    { lang, signal },
  );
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
  previousScheduleDate?: string | null,
): Promise<AssistantReply> {
  return apiJson("/api/v1/assistant/questions", AssistantReplySchema, {
    method: "POST",
    body: { question, groupId: groupId ?? undefined, previousScheduleDate: previousScheduleDate ?? undefined },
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

export async function fetchCampusNews(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/news", NewsApiSchema, { lang, signal });
}
