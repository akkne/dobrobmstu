import { z } from "zod";

export const LanguageSchema = z.enum(["ru", "en"]);
export type Language = z.infer<typeof LanguageSchema>;

export const ThemeSchema = z.enum(["light", "dark"]);
export type Theme = z.infer<typeof ThemeSchema>;

export const RoleSchema = z.enum(["student", "lead", "teacher", "admin"]);
export type DemoRole = z.infer<typeof RoleSchema>;

export const SsoRoleSchema = RoleSchema;
export type SsoRole = z.infer<typeof SsoRoleSchema>;

export const SsoUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  displayName: z.string(),
  role: SsoRoleSchema,
  leadGroupId: z.string().nullish(),
  emailVerified: z.boolean().optional().default(true),
  disabled: z.boolean().optional().default(false),
});
export type SsoUser = z.infer<typeof SsoUserSchema>;

export const SessionResponseSchema = z.object({
  user: SsoUserSchema,
  accessToken: z.string(),
  refreshToken: z.string(),
  accessExpiresAt: z.string().optional(),
  refreshExpiresAt: z.string().optional(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  code: z.string(),
  message: z.string(),
  requestId: z.string().optional(),
  fields: z.record(z.string()).optional(),
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const LessonKindSchema = z.enum([
  "lecture",
  "seminar",
  "practice",
  "planned",
  "personal",
  "retake",
  "groupEvent",
]);
export type LessonKind = z.infer<typeof LessonKindSchema>;

export const LessonSchema = z.object({
  id: z.string(),
  groupId: z.string().optional(),
  day: z.string(),
  start: z.string(),
  end: z.string(),
  title: z.string(),
  kind: z.enum(["lecture", "seminar", "practice"]),
  room: z.string().nullable(),
  teacher: z.string().optional().nullable(),
  topic: z.string().optional().nullable(),
  status: z.enum(["scheduled", "moved", "cancelled"]).optional(),
  previousTime: z.string().optional().nullable(),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const GroupOptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  program: z.string().optional(),
  faculty: z.string().optional(),
});
export type GroupOption = z.infer<typeof GroupOptionSchema>;

export const ApiLessonSchema = z.object({
  id: z.string(),
  groupId: z.string().optional(),
  title: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  kind: z.enum(["lecture", "seminar", "practice"]).optional().default("seminar"),
  room: z.string().nullable().optional().default(null),
  roomId: z.string().nullable().optional(),
  teacher: z.string().nullable().optional(),
  topic: z.string().nullable().optional(),
  status: z.enum(["scheduled", "moved", "rescheduled", "cancelled"]).optional().default("scheduled"),
  previousTime: z.string().nullable().optional(),
});

export const TeacherInfoSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  department: z.string(),
  disciplines: z.array(z.string()),
  officeRoomId: z.string().nullable(),
});
export type TeacherInfo = z.infer<typeof TeacherInfoSchema>;

export const TaskPrioritySchema = z.enum(["high", "normal", "low"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskCategorySchema = z.enum(["homework", "prep", "other"]);
export type TaskCategory = z.infer<typeof TaskCategorySchema>;

export const TaskSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(100),
  description: z.string().max(160),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.number().int().min(5).max(480),
  done: z.boolean(),
  group: TaskCategorySchema,
  subject: z.string().max(150).optional(),
  priority: TaskPrioritySchema.optional().default("normal"),
  ownerGroup: z.string().optional(),
  revision: z.number().int().optional(),
});
export type PortalTask = z.infer<typeof TaskSchema>;

export const LocalizedTextSchema = z.union([z.string(), z.tuple([z.string(), z.string()])]);
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const AttachmentSchema = z.object({
  name: z.string().max(255),
  base64: z.string(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const ChatMessageSchema = z.object({
  id: z.string().optional(),
  text: LocalizedTextSchema,
  time: z.string(),
  sentAt: z.string().optional(),
  own: z.boolean().optional(),
  preview: z.string().optional(),
  file: AttachmentSchema.optional(),
  attachmentName: z.string().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const PersonRoleSchema = z.enum(["student", "lead", "teacher", "admin", "service"]);
export type PersonRole = z.infer<typeof PersonRoleSchema>;

export const StudyModeSchema = z.enum(["fullTime", "partTime", "correspondence"]);
export type StudyMode = z.infer<typeof StudyModeSchema>;

export const DirectoryPersonSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  displayName: z.string().optional(),
  role: PersonRoleSchema,
  groupId: z.string().nullish(),
  groupName: z.string().nullish(),
  leadGroupId: z.string().nullish(),
  studyMode: StudyModeSchema.nullish(),
  faculty: z.string().nullish(),
  department: z.string().nullish(),
  officeRoom: z.string().nullish(),
  disciplines: z.array(z.string()).optional(),
  contactEmail: z.string().nullish(),
  avatar: z.string().nullish(),
  scheduleTeacherId: z.string().nullish(),
  bio: LocalizedTextSchema.optional(),
});
export type DirectoryPerson = z.infer<typeof DirectoryPersonSchema>;

export const ContactThreadSchema = z.object({
  id: z.string(),
  name: LocalizedTextSchema,
  initials: LocalizedTextSchema,
  preview: LocalizedTextSchema,
  time: LocalizedTextSchema,
  memberIds: z.array(z.string()).optional(),
  unread: z.boolean(),
  peer: DirectoryPersonSchema.nullish(),
  messages: z.array(ChatMessageSchema),
});
export type ContactThread = z.infer<typeof ContactThreadSchema>;

export const PlacedSlotSchema = z.object({
  taskId: z.string(),
  day: z.string(),
  start: z.number().int().min(480).max(1200),
  end: z.number().int().min(480).max(1200),
});
export type PlacedSlot = z.infer<typeof PlacedSlotSchema>;

export const CalendarEventSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(240),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  kind: z.enum(["personal", "groupEvent"]),
  group: z.string().optional().default(""),
});
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export const BookingStatusSchema = z.enum(["pending", "approved", "rejected", "conflict", "cancelled"]);
export type BookingStatus = z.infer<typeof BookingStatusSchema>;

export const BookingRecordSchema = z.object({
  id: z.string(),
  title: z.string(),
  room: z.string(),
  day: z.string(),
  start: z.string(),
  end: z.string(),
  status: BookingStatusSchema,
  kind: z.enum(["booking", "transfer"]).optional().default("booking"),
  revision: z.number().int().optional().default(1),
  decisionReason: z.string().nullable().optional(),
});
export type BookingRecord = z.infer<typeof BookingRecordSchema>;

export const RetakeRecordSchema = z.object({
  id: z.string(),
  slot: z.string(),
  group: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
});
export type RetakeRecord = z.infer<typeof RetakeRecordSchema>;

export const GroupPostSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  group: z.string(),
  createdAt: z.string().optional(),
});
export type GroupPost = z.infer<typeof GroupPostSchema>;

export const MeetingRecordSchema = z.object({
  lesson: z.string(),
  started: z.boolean(),
  url: z.string(),
});
export type MeetingRecord = z.infer<typeof MeetingRecordSchema>;

export const TicketRecordSchema = z.object({
  id: z.string(),
  service: z.string(),
  location: z.string(),
  description: z.string(),
  status: z.enum(["pending", "in_progress", "resolved"]),
  createdAt: z.string(),
});
export type TicketRecord = z.infer<typeof TicketRecordSchema>;

export const PlannerPrefsSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  weekends: z.boolean(),
});
export type PlannerPrefs = z.infer<typeof PlannerPrefsSchema>;

export const ProfileInfoSchema = z.object({
  name: z.string().max(70),
  email: z.string().max(150),
  avatar: z.string().max(350000),
  notices: z.boolean(),
});
export type ProfileInfo = z.infer<typeof ProfileInfoSchema>;

export const AssistantSourceSchema = z.object({
  kind: z.string(),
  id: z.string(),
  groupId: z.string().nullable().optional(),
  startsAt: z.string().nullable().optional(),
  href: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
});
export type AssistantSource = z.infer<typeof AssistantSourceSchema>;

export const AssistantActionSchema = z.object({
  kind: z.literal("create_ticket"),
  service: z.string(),
  location: z.string(),
  description: z.string(),
});
export type AssistantAction = z.infer<typeof AssistantActionSchema>;

export const AssistantReplySchema = z.object({
  text: z.string().trim().min(1),
  sources: z.array(AssistantSourceSchema),
  action: AssistantActionSchema.nullable().optional(),
});
export type AssistantReply = z.infer<typeof AssistantReplySchema>;

export type AssistantHistoryEntry = { id: string; question: string } & (
  | { status: "answered"; reply: AssistantReply }
  | { status: "error"; code: string; requestId?: string }
);

export const OfflineStorageSchema = z.object({
  lang: LanguageSchema.optional(),
  theme: ThemeSchema.optional(),
  group: z.string().optional(),
  contact: z.string().optional(),
  placed: z.array(PlacedSlotSchema).optional(),
  tasks: z.array(TaskSchema).optional(),
  conversations: z
    .array(
      z.object({
        id: z.string(),
        name: LocalizedTextSchema.optional(),
        initials: LocalizedTextSchema.optional(),
        preview: LocalizedTextSchema.optional(),
        time: LocalizedTextSchema.optional(),
        unread: z.boolean(),
        peer: DirectoryPersonSchema.nullish(),
        messages: z.array(ChatMessageSchema),
      }),
    )
    .optional(),
  role: RoleSchema.optional(),
  profileInfo: ProfileInfoSchema.optional(),
  plannerPrefs: PlannerPrefsSchema.optional(),
  events: z.array(CalendarEventSchema).optional(),
  bookings: z.array(BookingRecordSchema).optional(),
  retakes: z.array(RetakeRecordSchema).optional(),
  groupPosts: z.array(GroupPostSchema).optional(),
  meetings: z.array(MeetingRecordSchema).optional(),
  tickets: z.array(TicketRecordSchema).optional(),
});

export type AsyncState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; code: string; message: string; requestId?: string };

export type GroupsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; items: GroupOption[] }
  | { status: "error"; code: string; fallbackMessage?: string; requestId?: string };

export type ScheduleState =
  | { status: "idle" }
  | { status: "loading"; groupId: string; rangeKey: string }
  | { status: "empty"; groupId: string; rangeKey: string }
  | { status: "ready"; groupId: string; rangeKey: string; items: Lesson[] }
  | {
      status: "error";
      groupId: string;
      rangeKey: string;
      code: string;
      fallbackMessage?: string;
      requestId?: string;
    };

export interface RoomCatalogEntry {
  id: string;
  name: string;
  location: [string, string];
  capacity: number;
  equipment: ("projector" | "board" | "computers")[];
  accessible: boolean;
}

export interface RetakeSlotEntry {
  id: string;
  title: string;
  day: string;
  start: string;
  end: string;
  room: string;
}

export interface UniversityWidgetMeta {
  id:
    | "campus-map"
    | "booking"
    | "faculty"
    | "qr-codes"
    | "documents"
    | "requests";
  icon: string;
  title: [string, string];
  description: [string, string];
}
