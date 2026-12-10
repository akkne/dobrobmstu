import { mins } from "@/lib/i18n/format";
import { RETAKE_SLOTS, ROOM_CATALOG } from "@/lib/domain/demo-data";
import type {
  BookingRecord,
  CalendarEvent,
  Lesson,
  LessonKind,
  PlacedSlot,
  PortalTask,
  RetakeRecord,
  RoomCatalogEntry,
} from "@/lib/schemas/portal";

export interface CalendarTimelineItem {
  id: string;
  groupId?: string;
  day: string;
  start: number;
  end: number;
  title: string;
  kind: LessonKind;
  action: "lesson" | "plan-task" | "event-details" | "retakes";
  room: string | null;
  status?: "scheduled" | "moved" | "cancelled";
  lane: number;
  lanes: number;
}

export function getRoom(roomId: string): RoomCatalogEntry | undefined {
  return ROOM_CATALOG.find((room) => room.id === roomId);
}

export function classStatus(item: Lesson): "scheduled" | "moved" | "cancelled" {
  return item.status ?? "scheduled";
}

export function baseCalendarEventsForDay(params: {
  day: string;
  lessons: Lesson[];
  events: CalendarEvent[];
  retakes: RetakeRecord[];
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
    .map((item) => RETAKE_SLOTS.find((slot) => slot.id === item.slot))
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
  retakes: RetakeRecord[];
  placed: Array<{ task: PortalTask; day: string; start: number; end: number }>;
  group: string;
}): CalendarTimelineItem[] {
  const { day, placed } = params;
  const scheduled = baseCalendarEventsForDay(params);

  for (const entry of placed.filter((slot) => !slot.task.done && slot.day === day)) {
    scheduled.push({
      id: entry.task.id,
      day: entry.day,
      start: entry.start,
      end: entry.end,
      title: entry.task.title,
      kind: "planned",
      action: "plan-task",
      room: "",
    });
  }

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

export function serializePlacedSlots(
  placed: Array<{ task: PortalTask; day: string; start: number; end: number }>,
): PlacedSlot[] {
  return placed.map(({ task, day, start, end }) => ({
    taskId: task.id,
    day,
    start,
    end,
  }));
}

export function roomEntriesForDay(
  roomId: string,
  day: string,
  allLessons: Lesson[],
): Lesson[] {
  const room = getRoom(roomId);
  if (!room) return [];
  const norm = room.name.toLowerCase().replace(/к/g, "k");
  return allLessons.filter(
    (item) =>
      item.day === day &&
      item.room?.toLowerCase().replace(/к/g, "k").includes(norm) &&
      classStatus(item) !== "cancelled",
  );
}

export function isRoomAvailable(params: {
  roomId: string;
  interval: { day: string; start: string; end: string };
  allLessons: Lesson[];
  bookings: BookingRecord[];
  ignoreId?: string;
}): boolean {
  const { roomId, interval, allLessons, bookings, ignoreId = "" } = params;
  const taken = bookings.filter(
    (item) =>
      item.room === roomId &&
      item.day === interval.day &&
      item.status === "approved" &&
      item.id !== ignoreId,
  );
  return ![...roomEntriesForDay(roomId, interval.day, allLessons), ...taken].some(
    (item) => interval.start < item.end && item.start < interval.end,
  );
}
