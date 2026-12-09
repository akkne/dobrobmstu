import { addDays, fromDay, mins } from "@/lib/i18n/format";
import { baseCalendarEventsForDay } from "@/lib/domain/calendar";
import { TODAY } from "@/lib/domain/demo-data";
import type {
  CalendarEvent,
  Lesson,
  PlannerPrefs,
  PortalTask,
  RetakeRecord,
} from "@/lib/schemas/portal";

export interface PlanSlot {
  task: PortalTask;
  day: string;
  start: number;
  end: number;
}

export interface MissedPlanTask {
  task: PortalTask;
  minutes: number;
}

export interface StudyPlanResult {
  slots: PlanSlot[];
  missed: MissedPlanTask[];
}

export function computeStudyPlan(params: {
  pendingTasks: PortalTask[];
  lessons: Lesson[];
  events: CalendarEvent[];
  retakes: RetakeRecord[];
  group: string;
  prefs: PlannerPrefs;
}): StudyPlanResult {
  const { pendingTasks, lessons, events, retakes, group, prefs } = params;
  const priorityRank: Record<"high" | "normal" | "low", number> = {
    high: 0,
    normal: 1,
    low: 2,
  };
  const ordered = [...pendingTasks].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      priorityRank[a.priority ?? "normal"] - priorityRank[b.priority ?? "normal"],
  );
  const startOfWindow = mins(prefs.start);
  const endOfWindow = mins(prefs.end);
  const slots: PlanSlot[] = [];
  const missed: MissedPlanTask[] = [];
  const maxHorizon = addDays(TODAY, 30);

  for (const task of ordered) {
    const windows: Array<{ day: string; start: number; end: number }> = [];
    const lastDay = task.date < maxHorizon ? task.date : maxHorizon;

    for (let day = lastDay; day >= TODAY; day = addDays(day, -1)) {
      if (!prefs.weekends && [0, 6].includes(fromDay(day).getUTCDay())) continue;
      let cursor = startOfWindow;
      const commitments = baseCalendarEventsForDay({ day, lessons, events, retakes, group })
        .filter((item) => item.status !== "cancelled")
        .map(({ start, end }) => ({ start: Math.max(480, start - 10), end: end + 5 }));
      const occupied = [...commitments, ...slots.filter((item) => item.day === day)].sort(
        (a, b) => a.start - b.start,
      );

      for (const item of occupied) {
        if (item.end <= cursor) continue;
        if (item.start >= endOfWindow) break;
        if (item.start - cursor >= 10) {
          windows.push({ day, start: cursor, end: item.start - 5 });
        }
        cursor = Math.max(cursor, item.end + 5);
      }
      if (endOfWindow - cursor >= 5) {
        windows.push({ day, start: cursor, end: endOfWindow });
      }
    }

    const single = windows.find((slot) => slot.end - slot.start >= task.minutes);
    let remaining = task.minutes;
    for (const { day, start, end } of single ? [single] : windows) {
      const chunk = Math.min(remaining, end - start);
      slots.push({ task, day, start, end: start + chunk });
      remaining -= chunk;
      if (!remaining) break;
    }
    if (remaining > 0) {
      missed.push({ task, minutes: remaining });
    }
  }

  slots.sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
  return { slots, missed };
}
