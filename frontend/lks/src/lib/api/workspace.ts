import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import { writePersonalEvent } from "@/lib/api/planner";
import type { WorkloadTask } from "@/lib/api/workload";
import { dateInZone } from "@/lib/domain/personal-calendar";
import {
  CalendarEventSchema,
  type CalendarEvent,
  type Language,
  type PortalTask,
} from "@/lib/schemas/portal";

export type WorkspaceOptions = { lang: Language; signal?: AbortSignal };

const groupEventsPath = "/api/v1/group-events";
const list = <S extends z.ZodTypeAny>(item: S) => z.object({ items: z.array(item) });
const row = (base: string, id?: string) => (id ? `${base}/${encodeURIComponent(id)}` : base);
const apiEvent = CalendarEventSchema.extend({ group: z.string().nullable() }).transform(
  (event): CalendarEvent => ({ ...event, group: event.group ?? "" }),
);

export function toPortalTask(task: WorkloadTask): PortalTask {
  const { id, title, description, due, category, subjectLabel, estimatedMinutes, priority, revision, status, groupId } = task;
  return {
    id, title, description: description ?? "", group: category, subject: subjectLabel ?? undefined,
    date: due?.kind === "date" ? due.date : due?.kind === "dateTime" ? dateInZone(due.at, "Europe/Moscow") : "",
    minutes: estimatedMinutes ?? null, done: status === "done", priority, revision, ownerGroup: groupId,
  };
}

export async function readEvents(group: string, options: WorkspaceOptions) {
  if (!group) return [];
  return (await apiJson(`${groupEventsPath}?groupId=${encodeURIComponent(group)}`, list(apiEvent), options)).items;
}

export async function writeEvent(event: Omit<CalendarEvent, "id">, options: WorkspaceOptions): Promise<CalendarEvent> {
  const { title, day, start, end, kind, group } = event;
  if (kind === "groupEvent") {
    return apiJson(groupEventsPath, apiEvent, {
      ...options, method: "POST", body: { title, day, start, end, kind, groupId: group },
    });
  }
  const created = await writePersonalEvent({
    title, busy: true,
    interval: { kind: "timed", startsAt: `${day}T${start}:00+03:00`, endsAt: `${day}T${end}:00+03:00` },
  }, options.lang, { key: crypto.randomUUID(), signal: options.signal });
  return { ...event, id: created.id, title: created.title };
}

export const removeGroupEvent = (id: string, options: WorkspaceOptions) =>
  apiVoid(row(groupEventsPath, id), { ...options, method: "DELETE" });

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
