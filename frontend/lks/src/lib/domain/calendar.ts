import type { RequestedRetake } from "@/lib/api/workspace";
import { mins } from "@/lib/i18n/format";
import type {
  CalendarEvent,
  Lesson,
  LessonKind,
} from "@/lib/schemas/portal";

export interface CalendarTimelineItem {
  id: string;
  groupId?: string;
  day: string;
  start: number;
  end: number;
  title: string;
  kind: LessonKind;
  action: "lesson" | "event-details" | "retakes";
  room: string | null;
  status?: "scheduled" | "moved" | "cancelled";
  lane: number;
  lanes: number;
}

export function classStatus(item: Lesson): "scheduled" | "moved" | "cancelled" {
  return item.status ?? "scheduled";
}

export function baseCalendarEventsForDay(params: {
  day: string;
  lessons: Lesson[];
  events: CalendarEvent[];
  retakes: RequestedRetake[];
  group: string;
}): Array<Omit<CalendarTimelineItem, "lane" | "lanes">> {
  const { day, lessons, events, retakes, group } = params;
  const classes = lessons
    .filter((item) => item.day === day)
    .map((item) => ({
      id: item.id,
      groupId: item.groupId,
      day: item.day,
      start: mins(item.start),
      end: mins(item.end),
      title: item.title,
      kind: item.kind as LessonKind,
      action: "lesson" as const,
      room: item.room,
      status: classStatus(item),
    }));

  const extra = events
    .filter((item) => item.day === day && (!item.group || item.group === group))
    .map((item) => ({
      id: item.id,
      day: item.day,
      start: mins(item.start),
      end: mins(item.end),
      title: item.title,
      kind: item.kind as LessonKind,
      action: "event-details" as const,
      room: "",
    }));

  const confirmedRetakes = retakes
    .filter((item) => item.group === group && item.status === "approved")
    .map((item) => item.details)
    .filter((slot): slot is NonNullable<typeof slot> => Boolean(slot && slot.day === day))
    .map((slot) => ({
      id: slot.id,
      day: slot.day,
      start: mins(slot.start),
      end: mins(slot.end),
      title: slot.title,
      kind: "retake" as const,
      action: "retakes" as const,
      room: slot.room,
    }));

  return [...classes, ...extra, ...confirmedRetakes];
}

export function computeCalendarEventsForDay(params: {
  day: string;
  lessons: Lesson[];
  events: CalendarEvent[];
  retakes: RequestedRetake[];
  group: string;
}): CalendarTimelineItem[] {
  const scheduled = baseCalendarEventsForDay(params);

  const sorted: CalendarTimelineItem[] = scheduled
    .map((item) => ({ ...item, lane: 0, lanes: 1 }))
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));

  let slice: CalendarTimelineItem[] = [];
  let laneEnds: number[] = [];
  let rangeEnd = 0;

  for (const item of sorted) {
    if (item.start >= rangeEnd) {
      for (const prev of slice) prev.lanes = laneEnds.length;
      slice = [];
      laneEnds = [];
    }
    const free = laneEnds.findIndex((end) => end <= item.start);
    item.lane = free < 0 ? laneEnds.length : free;
    laneEnds[item.lane] = item.end;
    rangeEnd = Math.max(rangeEnd, item.end);
    slice.push(item);
  }
  for (const item of slice) item.lanes = laneEnds.length;
  return sorted;
}
