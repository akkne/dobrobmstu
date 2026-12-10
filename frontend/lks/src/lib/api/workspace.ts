import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import {
  CalendarEventSchema, NoteSchema, TaskSchema, type CalendarEvent, type Language, type PortalTask,
} from "@/lib/schemas/portal";

export type WorkspaceOptions = { lang: Language; signal?: AbortSignal };

const taskPath = "/api/v1/planner/tasks";
const notesPath = "/api/v1/notes";
const eventsPath = "/api/v1/planner/events";
const list = <S extends z.ZodTypeAny>(item: S) => z.object({ items: z.array(item) });
const row = (base: string, id?: string) => id ? `${base}/${encodeURIComponent(id)}` : base;

const apiTask = TaskSchema.omit({ date: true, group: true, ownerGroup: true, subject: true }).extend({
  dueDate: z.string().nullish(),
  category: TaskSchema.shape.group,
  ownerGroup: z.string().nullish(),
  subject: z.string().nullish(),
}).transform(({ dueDate, category, ownerGroup, subject, ...task }): PortalTask => ({
  ...task, date: dueDate?.slice(0, 10) ?? "", group: category,
  ownerGroup: ownerGroup ?? undefined, subject: subject ?? undefined,
}));
const apiEvent = CalendarEventSchema.extend({ group: z.string().nullable() })
  .transform((event): CalendarEvent => ({ ...event, group: event.group ?? "" }));

export async function readNotes(options: WorkspaceOptions) {
  return (await apiJson(notesPath, list(NoteSchema), options)).items;
}

export async function readTasks(options: WorkspaceOptions) {
  return (await apiJson(taskPath, list(apiTask), options)).items;
}

export async function readEvents(group: string, options: WorkspaceOptions) {
  const path = group ? `${eventsPath}?groupId=${encodeURIComponent(group)}` : eventsPath;
  return (await apiJson(path, list(apiEvent), options)).items;
}

export function writeTask(input: Omit<PortalTask, "id" | "done"> & { id?: string }, options: WorkspaceOptions) {
  const { id, title, description, date, minutes, priority, subject, group, ownerGroup, revision } = input;
  return apiJson(row(taskPath, id), apiTask, {
    ...options, method: id ? "PATCH" : "POST", body: {
      title, description, dueDate: date || null, minutes, priority, subject, category: group,
      ...(id ? { revision, clearDue: !date } : { ownerGroup: ownerGroup || undefined }),
    },
  });
}

export function markTask(id: string, done: boolean, revision: number | undefined, options: WorkspaceOptions) {
  return apiJson(row(taskPath, id), apiTask, { ...options, method: "PATCH", body: { done, revision } });
}

export function writeEvent(event: Omit<CalendarEvent, "id">, options: WorkspaceOptions) {
  const { title, day, start, end, kind, group } = event;
  return apiJson(eventsPath, apiEvent, {
    ...options, method: "POST",
    body: { title, day, start, end, kind, groupId: kind === "groupEvent" ? group : undefined },
  });
}

export function writeNote(input: { id?: string; title: string; subtitle: string; text: string }, options: WorkspaceOptions) {
  const { id, ...body } = input;
  return apiJson(row(notesPath, id), NoteSchema, { ...options, method: id ? "PATCH" : "POST", body });
}

export function bookmarkNote(id: string, saved: boolean, options: WorkspaceOptions) {
  return apiJson(row(notesPath, id), NoteSchema, { ...options, method: "PATCH", body: { saved } });
}

export function removeWorkspaceRecord(kind: "notes" | "tasks" | "events", id: string, options: WorkspaceOptions) {
  const paths = { notes: notesPath, tasks: taskPath, events: eventsPath };
  return apiVoid(row(paths[kind], id), { ...options, method: "DELETE" });
}
