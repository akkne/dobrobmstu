import { z } from "zod";
import type { Gateway } from "./client";
import { taskDue, type Task } from "./contracts";

const id = z.string();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minutes = z.number().int().nonnegative();
const intensity = z.enum(["light", "balanced", "elevated", "high"]);
const category = z.enum(["homework", "prep", "other"]);
const priority = z.enum(["low", "normal", "high"]);
const status = z.enum(["todo", "inProgress", "done"]);

export const workload = z.object({
  asOf: z.string().datetime({ offset: true }), weekStartDay: day, weekEndExclusive: day, timeZone: z.string(),
  totals: z.object({
    weeklyTotalMinutes: minutes, classMinutes: minutes, weeklyTaskMinutes: minutes, openTaskMinutes: minutes,
    personalMinutes: minutes, dailyAverageMinutes: minutes, dailyCapacityMinutes: minutes,
    maxStudyMinutesPerDay: minutes, intensity, intensityScore: minutes,
    peakDay: z.object({ day, totalMin: minutes, intensity }).passthrough().nullable(),
    completedTasks: minutes, totalTasks: minutes, completionPct: minutes,
    openTasksWithoutEstimate: minutes, openTasksWithoutDue: minutes, overdueTasks: minutes,
  }),
  dailySeries: z.array(z.object({
    day, lectureMin: minutes, seminarMin: minutes, practiceMin: minutes, onlineMin: minutes, unknownMin: minutes,
    taskMin: minutes, personalMin: minutes, scheduledTaskMinutes: minutes, forecastTaskMinutes: minutes,
    capacityMinutes: minutes, classesCount: minutes, tasksCount: minutes, totalMin: minutes, intensity,
  })),
  taskCategories: z.array(z.object({ category, count: minutes, pendingCount: minutes, pendingMinutes: minutes,
    sharePct: minutes, doneCount: minutes, totalMinutes: minutes })),
  priorities: z.array(z.object({ priority, count: minutes, pendingMinutes: minutes, sharePct: minutes })),
  activityMix: z.array(z.object({ id: z.string(), minutes, count: minutes, sharePct: minutes })),
  subjectLoads: z.array(z.object({ offeringId: id, subject: z.string(), classMinutes: minutes, taskMinutes: minutes,
    totalMinutes: minutes, taskCount: minutes, sharePct: minutes })),
  offerings: z.array(z.object({ id, title: z.string() })),
  deadlineLoads: z.array(z.object({ day, nearestDueAt: z.string().datetime({ offset: true }), remainingMinutes: z.number().int(),
    minutes, count: minutes, highPriorityCount: minutes, urgencyPct: minutes,
    urgency: z.enum(["overdue", "today", "soon", "upcoming"]) })),
});
export type Workload = z.infer<typeof workload>;

const audience = z.object({ kind: z.enum(["group", "subgroup", "offering"]), id, groupId: id.optional() }).optional();
const work = z.object({
  id: z.string().uuid(), title: z.string(), description: z.string().nullish(), category,
  subjectLabel: z.string().nullish(), offeringId: id.nullish(), audience, due: taskDue.nullish(), revision: minutes,
});
const personal = work.extend({ estimatedMinutes: minutes.nullish(), priority, status });
const progress = z.object({ revision: minutes, status, estimatedMinutes: minutes.nullish(), personalPriority: priority.nullish() });
const assignment = work.extend({ myProgress: progress });
const page = <S extends z.ZodTypeAny>(item: S) => z.object({ items: z.array(item), nextCursor: id.nullish() });
export type WorkTask = z.infer<typeof personal> & { kind: "personalTask" | "groupAssignment" };
export type WorkTaskInput = {
  title: string; description: string | null; category: z.infer<typeof category>; subjectLabel: string | null;
  offeringId: string | null; due: z.infer<typeof taskDue> | null; estimatedMinutes: number | null; status?: z.infer<typeof status>; priority: z.infer<typeof priority>;
};
export type Preferences = z.infer<typeof preferences>;

export const preferences = z.object({
  revision: minutes, timeZone: z.string(),
  weeklyWindows: z.array(z.object({ dayOfWeek: z.number().int().min(1).max(7), start: z.string().regex(/^\d\d:\d\d$/), end: z.string().regex(/^\d\d:\d\d$/) })),
  preferredBlockMinutes: minutes, minBlockMinutes: minutes, breakMinutes: minutes, maxStudyMinutesPerDay: minutes,
});

export function timeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Samara"; }
  catch { return "Europe/Samara"; }
}

export async function readWorkTasks(api: Gateway): Promise<WorkTask[]> {
  async function list<S extends z.ZodTypeAny>(resource: string, schema: S) {
    let cursor: string | null | undefined;
    const seen = new Set<string>();
    const results: z.infer<S>[] = [];
    do {
      const params = new URLSearchParams({ limit: "100" });
      if (cursor) params.set("cursor", cursor);
      const response = await api.request(`/planner/${resource}?${params}`, page(schema));
      results.push(...response.items);
      cursor = response.nextCursor;
      if (cursor) {
        if (seen.has(cursor)) throw new Error("Repeated planner page");
        seen.add(cursor);
      }
    } while (cursor);
    return results;
  }
  const [tasks, assignments] = await Promise.all([list("tasks", personal), list("assignments", assignment)]);
  return [
    ...tasks.map((item) => ({ ...item, kind: "personalTask" as const })),
    ...assignments.map(({ myProgress, ...item }) => ({ ...item, kind: "groupAssignment" as const,
      revision: myProgress.revision, status: myProgress.status, priority: myProgress.personalPriority ?? "normal",
      estimatedMinutes: myProgress.estimatedMinutes })),
  ];
}

export function asPortalTask(item: WorkTask): Task {
  return {
    id: item.id, title: item.title, description: item.description ?? "",
    dueDate: item.due?.kind === "date" ? item.due.date : item.due?.at ?? null,
    minutes: item.estimatedMinutes ?? 0, priority: item.priority, category: item.category,
    subject: item.subjectLabel ?? null, due: item.due, offeringId: item.offeringId, status: item.status,
    ownerGroup: item.audience?.kind === "group" ? item.audience.id : item.audience?.groupId ?? null,
    done: item.status === "done", revision: item.revision, kind: item.kind,
  };
}

export function saveWorkTask(api: Gateway, input: WorkTaskInput, record: Pick<Task, "id" | "revision"> | null) {
  return api.request(record ? `/planner/tasks/${encodeURIComponent(record.id)}` : "/planner/tasks", personal, {
    method: record ? "PATCH" : "POST", body: { ...input, description: input.description?.trim() || null, ...(record ? { revision: record.revision } : {}) },
  });
}

export function createGroupAssignment(api: Gateway, groupId: string, input: WorkTaskInput) {
  return api.request("/planner/assignments", assignment, {
    method: "POST",
    body: {
      title: input.title, description: input.description, category: input.category,
      subjectLabel: input.subjectLabel, offeringId: input.offeringId, due: input.due,
      kind: "organizational", audience: { kind: "group", id: groupId },
    },
  });
}

export function setWorkTaskDone(api: Gateway, record: Pick<Task, "id" | "revision" | "kind">, done: boolean) {
  return setWorkTaskStatus(api, record, done ? "done" : "todo");
}

export function setWorkTaskStatus(api: Gateway, record: Pick<Task, "id" | "revision" | "kind">, nextStatus: z.infer<typeof status>) {
  if (record.kind === "groupAssignment") {
    return api.request(`/planner/assignments/${encodeURIComponent(record.id)}/my-progress`, progress, {
      method: "PUT", body: { status: nextStatus, revision: record.revision },
    });
  }
  return api.request(`/planner/tasks/${encodeURIComponent(record.id)}`, personal, {
    method: "PATCH", body: { status: nextStatus, revision: record.revision },
  });
}

export function removeWorkTask(api: Gateway, record: Pick<Task, "id" | "revision">) {
  return api.command(`/planner/tasks/${encodeURIComponent(record.id)}?revision=${record.revision}`, { method: "DELETE" });
}

export function readWorkload(api: Gateway, date: string) {
  return api.request(`/planner/workload?${new URLSearchParams({ date })}`, workload);
}

export function readPreferences(api: Gateway) { return api.request("/planner/preferences", preferences); }
export function savePreferences(api: Gateway, value: Preferences) {
  return api.request("/planner/preferences", preferences, { method: "PUT", body: value });
}
