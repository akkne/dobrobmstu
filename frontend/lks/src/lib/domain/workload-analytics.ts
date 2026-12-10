import type { TaskCategory, TaskPriority } from "@/lib/schemas/portal";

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
