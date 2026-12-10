import { DEMO_NOW_CLOCK, TODAY } from "@/lib/domain/demo-data";
import type { PlanSlot } from "@/lib/domain/planner";
import { addDays, fromDay, mins, validDate, weekStart } from "@/lib/i18n/format";
import type {
  CalendarEvent,
  Lesson,
  PlannerPrefs,
  PortalTask,
  TaskCategory,
  TaskPriority,
} from "@/lib/schemas/portal";

export type LoadIntensity = "light" | "balanced" | "elevated" | "high";
export type WorkloadTaskGroup = TaskCategory | "noSubject";

export type ActivitySliceId =
  | "lecture"
  | "seminar"
  | "practice"
  | "online"
  | "unknown"
  | "homework"
  | "prep"
  | "other"
  | "personal";

export interface TaskCategoryStats {
  category: WorkloadTaskGroup;
  count: number;
  pendingCount: number;
  doneCount: number;
  pendingMinutes: number;
  totalMinutes: number;
  sharePct: number;
}

export interface PriorityStats {
  priority: TaskPriority;
  count: number;
  pendingMinutes: number;
  sharePct: number;
}

export interface DailyLoadPoint {
  day: string;
  lectureMin: number;
  seminarMin: number;
  practiceMin: number;
  onlineMin: number;
  unknownMin?: number;
  scheduledTaskMinutes?: number;
  forecastTaskMinutes?: number;
  taskMin: number;
  personalMin: number;
  classesCount: number;
  tasksCount: number;
  totalMin: number;
  intensity: LoadIntensity;
}

export interface ActivitySlice {
  id: ActivitySliceId;
  minutes: number;
  count: number;
  sharePct: number;
}

export interface SubjectLoadItem {
  subject: string;
  offeringId?: string;
  classMinutes: number;
  taskMinutes: number;
  totalMinutes: number;
  taskCount: number;
  sharePct: number;
}

export type DeadlineUrgency = "overdue" | "today" | "soon" | "upcoming";

export interface DeadlineLoadItem {
  day: string;
  minutes: number;
  remainingMinutes: number;
  urgency: DeadlineUrgency;
  urgencyPct: number;
  count: number;
  highPriorityCount: number;
}

export interface WorkloadSummary {
  weekStartDay: string;
  intensity: LoadIntensity;
  intensityScore: number;
  weeklyTotalMinutes: number;
  classMinutes: number;
  weeklyTaskMinutes: number;
  taskPendingMinutes: number;
  personalMinutes: number;
  dailyAverageMinutes: number;
  dailyCapacityMinutes: number;
  peakDay: DailyLoadPoint | null;
  completedTasks: number;
  totalTasks: number;
  completionPct: number;
  dailySeries: DailyLoadPoint[];
  taskCategories: TaskCategoryStats[];
  priorities: PriorityStats[];
  activityMix: ActivitySlice[];
  subjectLoads: SubjectLoadItem[];
  deadlineLoads: DeadlineLoadItem[];
}

export function classifyIntensity(minutesPerDay: number): LoadIntensity {
  if (minutesPerDay < 150) return "light";
  if (minutesPerDay < 270) return "balanced";
  if (minutesPerDay < 390) return "elevated";
  return "high";
}

const DAY_MINUTES = 1440;
const DEADLINE_HORIZON_MINUTES = 7 * DAY_MINUTES;

function durationMinutes(start: string, end: string): number {
  return Math.max(0, mins(end) - mins(start));
}

function computeDeadlineRemainingMinutes(
  deadlineDay: string,
  currentDay: string,
  currentMinutes: number,
): number {
  const dayDiff = Math.round(
    (fromDay(deadlineDay).getTime() - fromDay(currentDay).getTime()) / 86_400_000,
  );
  return (dayDiff + 1) * DAY_MINUTES - currentMinutes;
}

function classifyDeadlineUrgency(remainingMinutes: number): DeadlineUrgency {
  if (remainingMinutes < 0) return "overdue";
  if (remainingMinutes < DAY_MINUTES) return "today";
  if (remainingMinutes < 2 * DAY_MINUTES) return "soon";
  return "upcoming";
}

function computeDeadlineUrgencyPct(remainingMinutes: number): number {
  if (remainingMinutes <= 0) return 100;
  const clamped = Math.min(remainingMinutes, DEADLINE_HORIZON_MINUTES);
  return Math.max(
    10,
    Math.min(100, Math.round((1 - clamped / DEADLINE_HORIZON_MINUTES) * 100)),
  );
}

export function computeWorkloadAnalytics(params: {
  referenceDay: string;
  lessons: Lesson[];
  visibleTasks: PortalTask[];
  pendingTasks: PortalTask[];
  events: CalendarEvent[];
  placed: PlanSlot[];
  plannerPrefs: PlannerPrefs;
  nowDay?: string;
  nowMinutes?: number;
}): WorkloadSummary {
  const {
    referenceDay,
    lessons,
    visibleTasks,
    pendingTasks,
    events,
    placed,
    plannerPrefs,
    nowDay,
    nowMinutes,
  } = params;

  const safeDay = validDate(referenceDay) ? referenceDay : TODAY;
  const safeNowDay = validDate(nowDay) ? nowDay : TODAY;
  const safeNowMinutes =
    nowMinutes !== undefined && Number.isFinite(nowMinutes)
      ? Math.max(0, Math.min(1439, Math.floor(nowMinutes)))
      : mins(DEMO_NOW_CLOCK);
  const wStart = weekStart(safeDay);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(wStart, i));
  const dailyMap = new Map<string, DailyLoadPoint>();

  for (const d of weekDays) {
    dailyMap.set(d, {
      day: d,
      lectureMin: 0,
      seminarMin: 0,
      practiceMin: 0,
      onlineMin: 0,
      taskMin: 0,
      personalMin: 0,
      classesCount: 0,
      tasksCount: 0,
      totalMin: 0,
      intensity: "light",
    });
  }

  let classMinutes = 0;
  let lectureTotal = 0;
  let seminarTotal = 0;
  let practiceTotal = 0;
  let onlineTotal = 0;
  let lectureCount = 0;
  let seminarCount = 0;
  let practiceCount = 0;
  let onlineCount = 0;

  for (const lesson of lessons) {
    if (lesson.status === "cancelled") continue;
    const entry = dailyMap.get(lesson.day);
    if (!entry) continue;
    const dur = durationMinutes(lesson.start, lesson.end);
    entry.classesCount += 1;
    classMinutes += dur;
    if (lesson.room === null) {
      entry.onlineMin += dur;
      onlineTotal += dur;
      onlineCount += 1;
    } else if (lesson.kind === "lecture") {
      entry.lectureMin += dur;
      lectureTotal += dur;
      lectureCount += 1;
    } else if (lesson.kind === "seminar") {
      entry.seminarMin += dur;
      seminarTotal += dur;
      seminarCount += 1;
    } else {
      entry.practiceMin += dur;
      practiceTotal += dur;
      practiceCount += 1;
    }
  }

  let personalMinutes = 0;
  let personalCount = 0;
  for (const ev of events) {
    const entry = dailyMap.get(ev.day);
    if (!entry) continue;
    const dur = durationMinutes(ev.start, ev.end);
    entry.personalMin += dur;
    personalMinutes += dur;
    personalCount += 1;
  }

  const activePlaced = placed.filter((slot) => !slot.task.done);
  let weeklyTaskMinutes = 0;
  if (activePlaced.length > 0) {
    const countedTasksPerDay = new Map<string, Set<string>>();
    for (const slot of activePlaced) {
      const entry = dailyMap.get(slot.day);
      if (!entry) continue;
      const dur = Math.max(0, slot.end - slot.start);
      entry.taskMin += dur;
      weeklyTaskMinutes += dur;
      let seen = countedTasksPerDay.get(slot.day);
      if (!seen) {
        seen = new Set<string>();
        countedTasksPerDay.set(slot.day, seen);
      }
      if (!seen.has(slot.task.id)) {
        seen.add(slot.task.id);
        entry.tasksCount += 1;
      }
    }
  } else {
    for (const task of pendingTasks) {
      const entry = dailyMap.get(task.date);
      if (!entry) continue;
      entry.taskMin += task.minutes;
      entry.tasksCount += 1;
      weeklyTaskMinutes += task.minutes;
    }
  }

  const dailySeries = weekDays.map((d) => {
    const item = dailyMap.get(d)!;
    item.totalMin =
      item.lectureMin +
      item.seminarMin +
      item.practiceMin +
      item.onlineMin +
      item.taskMin +
      item.personalMin;
    item.intensity = classifyIntensity(item.totalMin);
    return item;
  });

  const weeklyTotalMinutes = dailySeries.reduce((sum, d) => sum + d.totalMin, 0);
  const activeStudyDays = dailySeries.filter((d) => {
    const dow = fromDay(d.day).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    return plannerPrefs.weekends || !isWeekend || d.totalMin > 0;
  });
  const denominator = Math.max(1, plannerPrefs.weekends ? 7 : Math.max(5, activeStudyDays.length));
  const dailyAverageMinutes = Math.round(weeklyTotalMinutes / denominator);
  const intensity = classifyIntensity(dailyAverageMinutes);
  const intensityScore = Math.min(100, Math.round((dailyAverageMinutes / 420) * 100));
  const dailyCapacityMinutes = Math.max(60, durationMinutes(plannerPrefs.start, plannerPrefs.end));

  const nonZeroDays = dailySeries.filter((d) => d.totalMin > 0);
  const peakDay =
    nonZeroDays.length > 0
      ? nonZeroDays.reduce((best, cur) => (cur.totalMin > best.totalMin ? cur : best))
      : null;

  const taskPendingMinutes = pendingTasks.reduce((sum, t) => sum + t.minutes, 0);
  const completedTasks = visibleTasks.filter((t) => t.done).length;
  const totalTasks = visibleTasks.length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const categories: TaskCategory[] = ["homework", "prep", "other"];
  const taskCategories: TaskCategoryStats[] = categories.map((category) => {
    const matching = visibleTasks.filter((t) => t.group === category);
    const pending = matching.filter((t) => !t.done);
    const pendingMinutes = pending.reduce((sum, t) => sum + t.minutes, 0);
    const totalMinutes = matching.reduce((sum, t) => sum + t.minutes, 0);
    return {
      category,
      count: matching.length,
      pendingCount: pending.length,
      doneCount: matching.length - pending.length,
      pendingMinutes,
      totalMinutes,
      sharePct: taskPendingMinutes > 0 ? Math.round((pendingMinutes / taskPendingMinutes) * 100) : 0,
    };
  });

  const priorityOrder: TaskPriority[] = ["high", "normal", "low"];
  const priorities: PriorityStats[] = priorityOrder.map((priority) => {
    const matching = pendingTasks.filter((t) => (t.priority ?? "normal") === priority);
    const pendingMinutes = matching.reduce((sum, t) => sum + t.minutes, 0);
    return {
      priority,
      count: matching.length,
      pendingMinutes,
      sharePct: taskPendingMinutes > 0 ? Math.round((pendingMinutes / taskPendingMinutes) * 100) : 0,
    };
  });

  const hwStats = taskCategories.find((c) => c.category === "homework")!;
  const prepStats = taskCategories.find((c) => c.category === "prep")!;
  const otherStats = taskCategories.find((c) => c.category === "other")!;
  const mixRaw: Array<Omit<ActivitySlice, "sharePct">> = [
    { id: "lecture", minutes: lectureTotal, count: lectureCount },
    { id: "seminar", minutes: seminarTotal, count: seminarCount },
    { id: "practice", minutes: practiceTotal, count: practiceCount },
    { id: "online", minutes: onlineTotal, count: onlineCount },
    { id: "homework", minutes: hwStats.pendingMinutes, count: hwStats.pendingCount },
    { id: "prep", minutes: prepStats.pendingMinutes, count: prepStats.pendingCount },
    { id: "other", minutes: otherStats.pendingMinutes, count: otherStats.pendingCount },
    { id: "personal", minutes: personalMinutes, count: personalCount },
  ];
  const mixTotal = mixRaw.reduce((sum, s) => sum + s.minutes, 0);
  const activityMix: ActivitySlice[] = mixRaw
    .filter((s) => s.minutes > 0)
    .map((s) => ({
      ...s,
      sharePct: mixTotal > 0 ? Math.round((s.minutes / mixTotal) * 100) : 0,
    }));

  const subjectMap = new Map<
    string,
    { classMinutes: number; taskMinutes: number; taskCount: number }
  >();
  for (const lesson of lessons) {
    if (lesson.status === "cancelled") continue;
    const dur = durationMinutes(lesson.start, lesson.end);
    const current = subjectMap.get(lesson.title) ?? {
      classMinutes: 0,
      taskMinutes: 0,
      taskCount: 0,
    };
    current.classMinutes += dur;
    subjectMap.set(lesson.title, current);
  }
  const knownSubjects = Array.from(subjectMap.keys());
  for (const task of pendingTasks) {
    const explicit = task.subject?.trim();
    const matched =
      explicit ||
      knownSubjects.find((s) => task.title.toLowerCase().includes(s.toLowerCase())) ||
      "";
    const current = subjectMap.get(matched) ?? {
      classMinutes: 0,
      taskMinutes: 0,
      taskCount: 0,
    };
    current.taskMinutes += task.minutes;
    current.taskCount += 1;
    subjectMap.set(matched, current);
  }
  const subjectTotalAll = Array.from(subjectMap.values()).reduce(
    (sum, item) => sum + item.classMinutes + item.taskMinutes,
    0,
  );
  const subjectLoads: SubjectLoadItem[] = Array.from(subjectMap.entries())
    .map(([subject, item]) => {
      const totalMinutes = item.classMinutes + item.taskMinutes;
      return {
        subject,
        classMinutes: item.classMinutes,
        taskMinutes: item.taskMinutes,
        totalMinutes,
        taskCount: item.taskCount,
        sharePct: subjectTotalAll > 0 ? Math.round((totalMinutes / subjectTotalAll) * 100) : 0,
      };
    })
    .sort((a, b) => b.totalMinutes - a.totalMinutes);

  const deadlineMap = new Map<string, DeadlineLoadItem>();
  for (const task of pendingTasks) {
    if (!validDate(task.date)) continue;
    let current = deadlineMap.get(task.date);
    if (!current) {
      const remainingMinutes = computeDeadlineRemainingMinutes(
        task.date,
        safeNowDay,
        safeNowMinutes,
      );
      current = {
        day: task.date,
        minutes: 0,
        remainingMinutes,
        urgency: classifyDeadlineUrgency(remainingMinutes),
        urgencyPct: computeDeadlineUrgencyPct(remainingMinutes),
        count: 0,
        highPriorityCount: 0,
      };
    }
    current.minutes += task.minutes;
    current.count += 1;
    if (task.priority === "high") current.highPriorityCount += 1;
    deadlineMap.set(task.date, current);
  }
  const deadlineLoads = Array.from(deadlineMap.values()).sort((a, b) =>
    a.day.localeCompare(b.day),
  );

  return {
    weekStartDay: wStart,
    intensity,
    intensityScore,
    weeklyTotalMinutes,
    classMinutes,
    weeklyTaskMinutes,
    taskPendingMinutes,
    personalMinutes,
    dailyAverageMinutes,
    dailyCapacityMinutes,
    peakDay,
    completedTasks,
    totalTasks,
    completionPct,
    dailySeries,
    taskCategories,
    priorities,
    activityMix,
    subjectLoads,
    deadlineLoads,
  };
}
