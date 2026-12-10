import { classStatus } from "@/lib/domain/calendar";
import type { PlanSlot, StudyPlanResult } from "@/lib/domain/planner";
import { TICKET_STATUS, WORKFLOW_STATUS, tr, word } from "@/lib/i18n/dictionaries";
import { clock, dateShort, mins } from "@/lib/i18n/format";
import type {
  BookingRecord,
  CalendarEvent,
  Language,
  Lesson,
  PortalTask,
  TicketRecord,
} from "@/lib/schemas/portal";

export interface NextClass {
  lesson: Lesson;
  isOngoing: boolean;
  isNextStudyDay: boolean;
}

export function findNextClass(lessons: Lesson[], today: string, nowClock: string): NextClass | null {
  const now = mins(nowClock);
  const active = lessons
    .filter((item) => classStatus(item) !== "cancelled")
    .sort((a, b) => a.day.localeCompare(b.day) || mins(a.start) - mins(b.start));

  const current = active.find((item) => item.day === today && mins(item.end) > now);
  if (current) {
    return { lesson: current, isOngoing: mins(current.start) <= now, isNextStudyDay: false };
  }
  const later = active.find((item) => item.day > today);
  return later ? { lesson: later, isOngoing: false, isNextStudyDay: true } : null;
}

export interface DeadlineItem {
  task: PortalTask;
  isOverdue: boolean;
  isDueToday: boolean;
  missedMinutes: number;
  nextSlot: PlanSlot | null;
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 } as const;

export function getNearestDeadlines(
  pendingTasks: PortalTask[],
  plan: StudyPlanResult,
  today: string,
  limit = 3,
): DeadlineItem[] {
  return [...pendingTasks]
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        PRIORITY_RANK[a.priority ?? "normal"] - PRIORITY_RANK[b.priority ?? "normal"],
    )
    .slice(0, limit)
    .map((task) => ({
      task,
      isOverdue: task.date < today,
      isDueToday: task.date === today,
      missedMinutes: plan.missed.find((m) => m.task.id === task.id)?.minutes ?? 0,
      nextSlot: plan.slots.find((s) => s.task.id === task.id) ?? null,
    }));
}

export type ImportantTone = "success" | "warning" | "danger";

export interface ImportantItem {
  id: string;
  tone: ImportantTone;
  text: string;
  meta: string;
  href: string;
}

export function buildImportantItems(params: {
  lessons: Lesson[];
  bookings: BookingRecord[];
  tickets: TicketRecord[];
  lang: Language;
}): ImportantItem[] {
  const { lessons, bookings, tickets, lang } = params;
  const items: ImportantItem[] = [];

  for (const l of lessons) {
    const status = classStatus(l);
    if (status === "scheduled") continue;
    const when = `${dateShort(l.day, lang)}, ${l.start}–${l.end}`;
    if (status === "moved") {
      const room = l.room ? `, ${l.room}` : "";
      items.push({
        id: `lesson-${l.id}`,
        tone: "warning",
        text: tr(
          lang,
          `«${l.title}» перенесена: ${l.previousTime ?? ""} → ${l.start}–${l.end}${room}`,
          `“${l.title}” moved: ${l.previousTime ?? ""} → ${l.start}–${l.end}${room}`,
        ),
        meta: dateShort(l.day, lang),
        href: `/lesson/${encodeURIComponent(l.id)}`,
      });
    } else {
      items.push({
        id: `lesson-${l.id}`,
        tone: "danger",
        text: tr(lang, `«${l.title}» отменена (${when})`, `“${l.title}” cancelled (${when})`),
        meta: dateShort(l.day, lang),
        href: `/lesson/${encodeURIComponent(l.id)}`,
      });
    }
  }

  for (const b of bookings) {
    if (b.status !== "approved" && b.status !== "rejected" && b.status !== "conflict") continue;
    const reason = b.decisionReason ? ` · ${b.decisionReason}` : "";
    items.push({
      id: `booking-${b.id}`,
      tone: b.status === "approved" ? "success" : "danger",
      text: `${word(lang, WORKFLOW_STATUS[b.status])}: ${b.title} · ${b.room}${reason}`,
      meta: `${dateShort(b.day, lang)}, ${b.start}–${b.end}`,
      href: "/requests",
    });
  }

  for (const t of tickets) {
    if (t.status !== "resolved" && t.status !== "in_progress") continue;
    items.push({
      id: `ticket-${t.id}`,
      tone: t.status === "resolved" ? "success" : "warning",
      text: `${t.service} · ${word(lang, TICKET_STATUS[t.status])}: ${t.description}`,
      meta: t.location,
      href: "/tickets",
    });
  }

  return items;
}

export interface TodayFeedItem {
  id: string;
  source: "lesson" | "task" | "event";
  start: number;
  end: number;
  title: string;
  subtitle: string;
  ref: string;
}

export function buildTodayPlanFeed(params: {
  today: string;
  lessons: Lesson[];
  placed: PlanSlot[];
  plan: StudyPlanResult;
  events: CalendarEvent[];
  group: string;
  lang: Language;
}): TodayFeedItem[] {
  const { today, lessons, placed, plan, events, group, lang } = params;
  const feed: TodayFeedItem[] = [];

  for (const l of lessons) {
    if (l.day !== today || classStatus(l) === "cancelled") continue;
    feed.push({
      id: `lesson-${l.id}`,
      source: "lesson",
      start: mins(l.start),
      end: mins(l.end),
      title: l.title,
      subtitle: l.room ?? tr(lang, "Онлайн", "Online"),
      ref: l.id,
    });
  }

  const taskSlots = placed.some((s) => s.day === today && !s.task.done) ? placed : plan.slots;
  taskSlots.forEach((s, idx) => {
    if (s.day !== today || s.task.done) return;
    feed.push({
      id: `task-${s.task.id}-${idx}`,
      source: "task",
      start: s.start,
      end: s.end,
      title: s.task.title,
      subtitle: s.task.subject ?? tr(lang, "Учебная задача", "Study task"),
      ref: s.task.id,
    });
  });

  for (const e of events) {
    if (e.day !== today || (e.group && e.group !== group)) continue;
    feed.push({
      id: `event-${e.id}`,
      source: "event",
      start: mins(e.start),
      end: mins(e.end),
      title: e.title,
      subtitle: `${clock(mins(e.start))}–${clock(mins(e.end))}`,
      ref: e.id,
    });
  }

  return feed.sort((a, b) => a.start - b.start);
}

export function findNextScheduleChange(lessons: Lesson[], today: string): Lesson | null {
  const changed = lessons
    .filter((l) => classStatus(l) !== "scheduled")
    .sort((a, b) => a.day.localeCompare(b.day) || mins(a.start) - mins(b.start));
  return changed.find((l) => l.day >= today) ?? changed.at(-1) ?? null;
}
