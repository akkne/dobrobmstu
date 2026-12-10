import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import {
  CalendarEventSchema,
  TaskSchema,
  type CalendarEvent,
  type Language,
  type PortalTask,
} from "@/lib/schemas/portal";

export type WorkspaceOptions = { lang: Language; signal?: AbortSignal };

const taskPath = "/api/v1/planner/tasks";
const eventsPath = "/api/v1/planner/events";
const list = <S extends z.ZodTypeAny>(item: S) => z.object({ items: z.array(item) });
const row = (base: string, id?: string) => (id ? `${base}/${encodeURIComponent(id)}` : base);

const apiTask = TaskSchema.omit({ date: true, group: true, ownerGroup: true, subject: true })
  .extend({
    dueDate: z.string().nullish(),
    category: TaskSchema.shape.group,
    ownerGroup: z.string().nullish(),
    subject: z.string().nullish(),
  })
  .transform(
    ({ dueDate, category, ownerGroup, subject, ...task }): PortalTask => ({
      ...task,
      date: dueDate?.slice(0, 10) ?? "",
      group: category,
      ownerGroup: ownerGroup ?? undefined,
      subject: subject ?? undefined,
    }),
  );
const apiEvent = CalendarEventSchema.extend({ group: z.string().nullable() }).transform(
  (event): CalendarEvent => ({ ...event, group: event.group ?? "" }),
);

export async function readTasks(options: WorkspaceOptions) {
  return (await apiJson(taskPath, list(apiTask), options)).items;
}

export async function readEvents(group: string, options: WorkspaceOptions) {
  const path = group ? `${eventsPath}?groupId=${encodeURIComponent(group)}` : eventsPath;
  return (await apiJson(path, list(apiEvent), options)).items;
}

export function writeTask(
  input: Omit<PortalTask, "id" | "done"> & { id?: string },
  options: WorkspaceOptions,
) {
  const { id, title, description, date, minutes, priority, subject, group, ownerGroup, revision } =
    input;
  return apiJson(row(taskPath, id), apiTask, {
    ...options,
    method: id ? "PATCH" : "POST",
    body: {
      title,
      description,
      dueDate: date || null,
      minutes,
      priority,
      subject,
      category: group,
      ...(id ? { revision, clearDue: !date } : { ownerGroup: ownerGroup || undefined }),
    },
  });
}

export function markTask(
  id: string,
  done: boolean,
  revision: number | undefined,
  options: WorkspaceOptions,
) {
  return apiJson(row(taskPath, id), apiTask, {
    ...options,
    method: "PATCH",
    body: { done, revision },
  });
}

export function writeEvent(event: Omit<CalendarEvent, "id">, options: WorkspaceOptions) {
  const { title, day, start, end, kind, group } = event;
  return apiJson(eventsPath, apiEvent, {
    ...options,
    method: "POST",
    body: { title, day, start, end, kind, groupId: kind === "groupEvent" ? group : undefined },
  });
}

export function removeWorkspaceRecord(
  kind: "tasks" | "events",
  id: string,
  options: WorkspaceOptions,
) {
  const paths = { tasks: taskPath, events: eventsPath };
  return apiVoid(row(paths[kind], id), { ...options, method: "DELETE" });
}

const groupPost = z.object({
  id: z.string(), groupId: z.string(), title: z.string(), createdAt: z.string(),
}).transform(({ groupId, ...post }) => ({ ...post, group: groupId }));
const meeting = z.object({ lessonId: z.string(), url: z.string(), started: z.boolean() })
  .transform(({ lessonId, ...details }) => ({ ...details, lesson: lessonId }));
const retakeStatus = z.enum(["pending", "approved", "rejected"]);
const retakeSlot = z.object({
  id: z.string(), title: z.string(), day: z.string(), start: z.string(), end: z.string(), room: z.string(),
});
const retakes = z.object({ slots: z.array(retakeSlot.extend({
  request: z.object({ id: z.string(), status: retakeStatus }).nullable(),
})) });
const retakeResult = z.object({ id: z.string(), groupId: z.string(), slotId: z.string(), status: retakeStatus });

export type PublishedRetake = z.infer<typeof retakeSlot>;
export type RequestedRetake = { id: string; slot: string; group: string; status: z.infer<typeof retakeStatus>; details: PublishedRetake };

export function readRetakes(groupId: string, options: WorkspaceOptions) {
  return apiJson(`/api/v1/retakes?groupId=${encodeURIComponent(groupId)}`, retakes, options);
}

export function changeRetake(
  input: { slotId: string; groupId: string } | { requestId: string; decision: "approve" | "reject" },
  options: WorkspaceOptions,
) {
  const base = "/api/v1/retakes/requests";
  if ("requestId" in input) {
    return apiJson(`${row(base, input.requestId)}/decision`, retakeResult,
      { ...options, method: "POST", body: { decision: input.decision } });
  }
  return apiJson(base, retakeResult, { ...options, method: "POST", body: input });
}

export function readGroupPosts(groupId: string, options: WorkspaceOptions) {
  return apiJson(`/api/v1/group-posts?groupId=${encodeURIComponent(groupId)}`, list(groupPost), options);
}

export function publishGroupPost(groupId: string, title: string, options: WorkspaceOptions) {
  return apiJson("/api/v1/group-posts", groupPost, { ...options, method: "POST", body: { groupId, title } });
}

export function readMeetings(options: WorkspaceOptions) {
  return apiJson("/api/v1/meetings", list(meeting), options);
}

export function saveLessonMeeting(lessonId: string, input: { url: string } | { started: boolean }, options: WorkspaceOptions) {
  const path = row("/api/v1/meetings", lessonId);
  return "url" in input ? apiJson(path, meeting, { ...options, method: "PUT", body: input })
    : apiJson(`${path}/state`, meeting, { ...options, method: "POST", body: input });
}
