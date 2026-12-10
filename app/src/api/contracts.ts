import { z } from "zod";

const id = z.string();
const text = z.string();
const localized = { titleRu: text, titleEn: text };
export const items = <S extends z.ZodTypeAny>(item: S) => z.object({
  items: z.array(item), nextCursor: text.nullish(),
});
export const group = z.object({ id, name: text, faculty: text.nullish(), department: text.nullish(), program: text.optional() });
export const studyModes = ["fullTime", "partTime", "correspondence"] as const;
export const studentProfile = z.object({
  fullName: text, groupId: text, groupName: text, studentIdNumber: text, studyMode: z.enum(studyModes),
});
export const studentProfileEnvelope = z.object({ studentProfile: studentProfile.nullable() });
export type StudentProfile = z.infer<typeof studentProfile>;
export type StudentProfileDraft = Pick<StudentProfile, "fullName" | "studentIdNumber"> & {
  group: string;
  studyMode: StudentProfile["studyMode"] | "";
};
export const groupList = z.union([items(group), z.array(group).transform(rows => ({ items: rows }))]);
export const academic = z.object({ selectedGroupId: text.nullish(), groups: z.array(z.union([text, z.object({ id })])).default([]) });
export const lesson = z.object({
  id, groupId: id.default(""), title: text, startsAt: text, endsAt: text,
  kind: z.enum(["lecture", "seminar", "practice"]).default("seminar"),
  room: text.nullish(), roomId: id.nullish(), teacher: text.nullish(), topic: text.nullish(),
  status: z.enum(["scheduled", "moved", "rescheduled", "cancelled"]).default("scheduled").transform(s => s === "rescheduled" ? "moved" : s), previousTime: text.nullish(),
});
export type Lesson = z.infer<typeof lesson>;
export const taskDue = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("date"), date: text.regex(/^\d{4}-\d{2}-\d{2}$/), timeZone: text }),
  z.object({ kind: z.literal("dateTime"), at: text.datetime({ offset: true }), timeZone: text }),
]);
export const task = z.object({
  due: taskDue.nullish(), offeringId: id.nullish(), status: z.enum(["todo", "inProgress", "done"]).optional(),
  id, title: text, description: text, dueDate: text.nullish(), minutes: z.number(),
  priority: z.enum(["low", "normal", "high"]), category: z.enum(["homework", "prep", "other"]),
  subject: text.nullish(), ownerGroup: id.nullish(), done: z.boolean(), revision: z.number(),
  kind: z.enum(["personalTask", "groupAssignment"]).optional(),
  reminderEnabled: z.boolean().optional(), reminderOffsetMinutes: z.number().nullish(),
});
export type Task = z.infer<typeof task>;
export const event = z.object({
  id, title: text, day: text, start: text, end: text,
  kind: z.enum(["personal", "groupEvent"]), group: id.nullish(),
});
export type CalendarEvent = z.infer<typeof event>;
export const note = z.object({ id, title: text, subtitle: text, text, date: text, saved: z.boolean() });
export type Note = z.infer<typeof note>;
export const blockFields = {
  taskId: id, taskTitle: text, day: text, startMinute: z.number(), endMinute: z.number(),
};
export const block = z.object({ id, ...blockFields });
export const proposal = z.object({
  id, revision: z.number(),
  items: z.array(z.object({ itemId: id, ...blockFields })),
  unscheduled: z.array(z.object({ taskId: id, taskTitle: text, minutes: z.number() })),
});
export const preferences = z.object({
  startTime: text, endTime: text, timeZone: text, weekends: z.boolean(),
});
export const assistant = z.object({
  text, intent: z.enum(["workload_plan", "create_event", "feature_help"]).nullish(),
  sources: z.array(z.object({ id, kind: text, label: text.nullish(), groupId: id.nullish(), startsAt: text.nullish(), href: text.nullish() })),
  action: z.object({ kind: z.literal("create_ticket"), service: text, location: text, description: text }).nullish(),
});
export const room = z.object({
  id, label: text, buildingRu: text.default(""), buildingEn: text.default(""), capacity: z.number(),
  equipment: z.array(text), accessible: z.boolean().nullish(),
});
export type Room = z.infer<typeof room>;
const portalBooking = z.object({
  id, authorUserId: id, title: text, roomId: id, startsAt: text, endsAt: text,
  status: text, revision: z.number(), decisionReason: text.nullish(), kind: z.enum(["booking", "transfer"]),
});
export const booking = z.union([portalBooking, z.object({
  id, authorId: id, roomId: id, startsAt: text, endsAt: text, kind: z.enum(["booking", "transfer"]),
  lessonId: id.nullish(), status: text, revision: z.number(), reason: text.nullish(),
}).transform(row => ({ ...row, authorUserId: row.authorId, title: row.lessonId || row.roomId, decisionReason: row.reason }))]);
export const roomDetail = room.extend({ lessons: z.array(lesson), bookings: z.array(booking) });
export const ticket = z.object({
  id, service: text, location: text, description: text, status: text, createdAt: text,
});
export const teacher = z.object({
  id, displayName: text, disciplines: z.array(text), department: text.optional(), officeRoomId: id.nullish(),
});
export const search = z.object({ groups: z.array(group), rooms: z.array(room), teachers: z.array(teacher) });
export const news = z.union([
  z.object({ id, ...localized, bodyRu: text, bodyEn: text, publishedAt: text }),
  z.object({ id, title: text, body: text, publishedAt: text }).transform(({ id, title, body, publishedAt }) => ({
    id, titleRu: title, titleEn: title, bodyRu: body, bodyEn: body, publishedAt,
  })),
]);
export const grade = z.object({ gradeId: id, termId: text.optional(), assessmentKind: text.nullish(), subject: text, value: text, scale: text, assessedAt: text });
export const team = z.object({
  id, nameRu: text, nameEn: text, projectRu: text, projectEn: text, skillRu: text, skillEn: text,
  interestRu: text, interestEn: text, fieldRu: text, fieldEn: text,
});
export const groupPost = z.object({ id, groupId: id, title: text, createdAt: text });
export const meeting = z.object({ lessonId: id, started: z.boolean(), url: text });
export const retake = z.object({
  id, title: text, day: text, start: text, end: text, room: text,
  request: z.object({ id, status: text, revision: z.number().optional() }).nullable(),
});
export const retakes = z.object({ slots: z.array(retake) });
export const notice = z.object({
  id, type: text, text, dueAt: text, createdAt: text, readAt: text.nullable(),
  group: text.nullish(), sourceRef: text.nullish(),
});
export type Notice = z.infer<typeof notice>;
export const noticePreferences = z.object({
  revision: z.number(), types: z.record(z.object({ enabled: z.boolean(), leadMinutes: z.number() })),
});

export function query(path: string, params: Record<string, string | number | undefined>) {
  const values = Object.entries(params).flatMap(([key, value]) => value === undefined ? [] :
    [`${encodeURIComponent(key)}=${encodeURIComponent(value)}`]);
  return values.length ? `${path}?${values.join("&")}` : path;
}

export const segment = encodeURIComponent;
