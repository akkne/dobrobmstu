import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import { TaskDue } from "@/lib/api/planner";
import type { Language } from "@/lib/schemas/portal";

const base = "/api/v1/planner";
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minutes = z.number().int().nonnegative();
const intensity = z.enum(["light", "balanced", "elevated", "high"]);
const category = z.enum(["homework", "prep", "other"]);
const priority = z.enum(["low", "normal", "high"]);
const status = z.enum(["todo", "inProgress", "done"]);
const daily = z.object({
  day, lectureMin: minutes, seminarMin: minutes, practiceMin: minutes, onlineMin: minutes,
  unknownMin: minutes, taskMin: minutes, personalMin: minutes, scheduledTaskMinutes: minutes,
  forecastTaskMinutes: minutes, capacityMinutes: minutes, classesCount: minutes,
  tasksCount: minutes, totalMin: minutes, intensity,
});
const pending = z.object({ count: minutes, pendingMinutes: minutes, sharePct: minutes });
const workload = z.object({
  asOf: z.string().datetime({ offset: true }),
  weekStartDay: day,
  weekEndExclusive: day,
  timeZone: z.string(),
  totals: z.object({
    weeklyTotalMinutes: minutes, classMinutes: minutes, weeklyTaskMinutes: minutes,
    openTaskMinutes: minutes, personalMinutes: minutes, dailyAverageMinutes: minutes,
    dailyCapacityMinutes: minutes, maxStudyMinutesPerDay: minutes, intensity, intensityScore: minutes,
    peakDay: daily.nullable(), completedTasks: minutes, totalTasks: minutes, completionPct: minutes,
    openTasksWithoutEstimate: minutes, openTasksWithoutDue: minutes, overdueTasks: minutes,
  }),
  dailySeries: daily.array().length(7),
  taskCategories: pending.extend({ category, pendingCount: minutes, doneCount: minutes, totalMinutes: minutes }).array(),
  taskGroups: pending.extend({
    category: z.enum(["homework", "prep", "other", "noSubject"]),
    pendingCount: minutes, doneCount: minutes, totalMinutes: minutes,
  }).array().optional(),
  priorities: pending.extend({ priority }).array(),
  activityMix: z.object({
    id: z.enum(["lecture", "seminar", "practice", "online", "unknown", "homework", "prep", "other", "personal"]),
    minutes, count: minutes, sharePct: minutes,
  }).array(),
  subjectLoads: z.object({
    offeringId: z.string(), subject: z.string(), classMinutes: minutes,
    taskMinutes: minutes, totalMinutes: minutes, taskCount: minutes, sharePct: minutes,
  }).array(),
  offerings: z.object({ id: z.string(), title: z.string() }).array(),
  deadlineLoads: z.object({
    day, nearestDueAt: z.string().datetime({ offset: true }), remainingMinutes: z.number().int(),
    minutes, count: minutes, highPriorityCount: minutes, urgencyPct: minutes,
    urgency: z.enum(["overdue", "today", "soon", "upcoming"]),
  }).array(),
});
export type WorkloadSnapshot = z.infer<typeof workload>;

const work = z.object({
  id: z.string().uuid(), title: z.string(), description: z.string().nullish(),
  category, subjectLabel: z.string().nullish(), offeringId: z.string().nullish(),
  due: TaskDue.nullish(), revision: minutes,
});
const personal = work.extend({ estimatedMinutes: minutes.nullish(), priority, status });
const progress = z.object({ revision: minutes, status, estimatedMinutes: minutes.nullish(), personalPriority: priority.nullish() });
const assignment = work.extend({
  myProgress: progress, audience: z.object({ kind: z.string(), id: z.string(), groupId: z.string().optional() }),
});
export type WorkloadTask = z.infer<typeof personal> & { kind: "personalTask" | "groupAssignment"; groupId?: string };
export type WorkloadTaskInput = Pick<WorkloadTask, "title" | "description" | "category" | "due" | "estimatedMinutes" | "priority" | "offeringId" | "subjectLabel">;

const weeklyWindow = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  start: z.string().regex(/^\d\d:\d\d$/), end: z.string().regex(/^\d\d:\d\d$/),
});
const preferences = z.object({
  revision: minutes, timeZone: z.string(), weeklyWindows: weeklyWindow.array(),
  preferredBlockMinutes: minutes, minBlockMinutes: minutes, breakMinutes: minutes, maxStudyMinutesPerDay: minutes,
});
export type PlanningPreferences = z.infer<typeof preferences>;

export function readWorkload(date: string, lang: Language, signal?: AbortSignal) {
  const query = date ? `?${new URLSearchParams({ date })}` : "";
  return apiJson(`${base}/workload${query}`, workload, { lang, signal });
}

async function listWork<S extends z.ZodTypeAny>(resource: string, schema: S, lang: Language, signal?: AbortSignal) {
  const page = z.object({ items: schema.array(), nextCursor: z.string().nullable() });
  const result: z.infer<S>[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: "100" });
    if (cursor) query.set("cursor", cursor);
    const response = await apiJson(`${base}/${resource}?${query}`, page, { lang, signal });
    result.push(...response.items);
    cursor = response.nextCursor;
    if (cursor) {
      if (seen.has(cursor)) throw new Error("Repeated planner page");
      seen.add(cursor);
    }
  } while (cursor && !signal?.aborted);
  return result;
}

export async function readWorkloadTasks(lang: Language, signal?: AbortSignal): Promise<WorkloadTask[]> {
  const [tasks, assignments] = await Promise.all([
    listWork("tasks", personal, lang, signal),
    listWork("assignments", assignment, lang, signal),
  ]);
  return [
    ...tasks.map(task => ({ ...task, kind: "personalTask" as const })),
    ...assignments.map(({ myProgress, audience, ...task }) => ({
      groupId: audience.kind === "group" ? audience.id : audience.groupId,
      ...task, kind: "groupAssignment" as const, revision: myProgress.revision, status: myProgress.status,
      priority: myProgress.personalPriority ?? "normal", estimatedMinutes: myProgress.estimatedMinutes,
    })),
  ];
}

const taskPath = (id: string) => `${base}/tasks/${encodeURIComponent(id)}`;

export function saveWorkloadTask(body: WorkloadTaskInput, task: WorkloadTask | null, lang: Language, signal?: AbortSignal) {
  return apiJson(task ? taskPath(task.id) : `${base}/tasks`, personal, {
    method: task ? "PATCH" : "POST", body: { ...body, revision: task?.revision }, lang, signal,
  });
}

export function changeWorkloadStatus(task: WorkloadTask, done: boolean, lang: Language, signal?: AbortSignal) {
  const body = { revision: task.revision, status: done ? "done" : "todo" };
  if (task.kind === "groupAssignment") {
    return apiJson(`${base}/assignments/${encodeURIComponent(task.id)}/my-progress`, progress, {
      method: "PUT", body, lang, signal,
    });
  }
  return apiJson(taskPath(task.id), personal, { method: "PATCH", body, lang, signal });
}

export const deleteWorkloadTask = (task: WorkloadTask, lang: Language, signal?: AbortSignal) =>
  apiVoid(`${taskPath(task.id)}?revision=${task.revision}`, { method: "DELETE", lang, signal });

export const readWorkloadPreferences = (lang: Language, signal?: AbortSignal) =>
  apiJson(`${base}/preferences`, preferences, { lang, signal });

export const saveWorkloadPreferences = (body: PlanningPreferences, lang: Language, signal?: AbortSignal) =>
  apiJson(`${base}/preferences`, preferences, { method: "PUT", body, lang, signal });


export function publishWorkloadAssignment(body: WorkloadTaskInput, groupId: string, lang: Language, signal?: AbortSignal) {
  const { estimatedMinutes, priority, ...assignmentInput } = body;
  void estimatedMinutes;
  void priority;
  return apiJson(`${base}/assignments`, assignment, {
    method: "POST",
    body: { ...assignmentInput, audience: { kind: "group", id: groupId }, kind: "organizational" },
    lang, signal,
  });
}
