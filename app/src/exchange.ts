import { z } from "zod";
import type { interval } from "./api/calendar";
import type { Lesson, Task } from "./api/contracts";
import { addDays, portalTime, validDate } from "./dates";

export type ExportEvent = { id: string; title: string; interval: z.infer<typeof interval> };

export function calendarFile(entries: ExportEvent[]) {
  const clean = (value: string) => value.replace(/\\/g, "\\\\").replace(/[\r\n]+/g, "\\n").replace(/[,;]/g, "\\$&");
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const time = stamp(new Date().toISOString());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//burmalstu//Calendar//EN", "CALSCALE:GREGORIAN"];
  for (const entry of entries) {
    const period = entry.interval;
    const dates = period.kind === "allDay" ? [
      "DTSTART;VALUE=DATE:" + period.startDate.replaceAll("-", ""), "DTEND;VALUE=DATE:" + period.endDateExclusive.replaceAll("-", ""),
    ] : ["DTSTART:" + stamp(period.startsAt), "DTEND:" + stamp(period.endsAt)];
    lines.push("BEGIN:VEVENT", `UID:${clean(entry.id)}@burmalstu`, `DTSTAMP:${time}`,
      ...dates,
      `SUMMARY:${clean(entry.title)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR", "");
  // RFC 5545 counts bytes, so each continuation has room for its leading space.
  const encoder = new TextEncoder();
  return lines.map((line) => {
    let output = "";
    let bytes = 0;
    for (const char of line) {
      const length = encoder.encode(char).length;
      if (bytes + length > 75) { output += "\r\n "; bytes = 1; }
      output += char;
      bytes += length;
    }
    return output;
  }).join("\r\n");
}

export function asEvent(item: Lesson): ExportEvent {
  return {
    id: item.id, title: item.title, interval: { kind: "timed", startsAt: item.startsAt, endsAt: item.endsAt },
  };
}

const importedTask = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().max(160).default(""),
  date: z.string().refine((value) => !value || validDate(value)),
  minutes: z.number().int().min(5).max(480),
  priority: z.enum(["high", "normal", "low"]).default("normal"),
  group: z.enum(["homework", "prep", "other"]).default("other"),
  subject: z.string().max(150).optional(),
  done: z.boolean().default(false),
});

export function parseTaskFile(text: string) {
  return z.array(importedTask).min(1).max(300).parse(JSON.parse(text));
}

export function taskFile(tasks: Task[], format: "json" | "csv" | "md") {
  if (format === "json") {
    return JSON.stringify(tasks.map(({ id, title, description, dueDate, minutes, priority, category, subject, done }) => ({
      id, title, description, date: dueDate?.slice(0, 10) ?? "", minutes, priority, group: category,
      subject: subject ?? undefined, done,
    })), null, 2);
  }
  if (format === "md") {
    return "# burmalstu\n\n" + tasks.map((item) =>
      `- [${item.done ? "x" : " "}] ${item.title.replace(/[\r\n]/g, " ")} — ${item.dueDate ?? ""} (${item.minutes} min)`).join("\n");
  }
  const cell = (value: unknown) =>
    `"${String(value ?? "").replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""')}"`;
  return "\uFEFF" + [
    ["Title", "Subject", "Due", "Priority", "Minutes", "Completed"],
    ...tasks.map((item) => [item.title, item.subject, item.dueDate, item.priority, item.minutes, item.done]),
  ].map((row) => row.map(cell).join(",")).join("\r\n");
}

export function parseCalendarIcsImport(text: string): ExportEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  if (!lines.includes("BEGIN:VCALENDAR")) {
    throw new Error("Not a calendar");
  }
  const entries: ExportEvent[] = [];
  let item: Record<string, string> | null = null;

  const parseStamp = (value?: string): string | null => {
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(?:\d{2})?(Z)?$/.exec(value ?? "");
    if (!match) return null;
    const [, year, month, day, hour, minute, utc] = match;
    const date = `${year}-${month}-${day}`;
    const time = `${hour}:${minute}`;
    if (!validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    return utc ? `${date}T${time}:00Z` : portalTime(date, time);
  };

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      item = {};
    } else if (line === "END:VEVENT" && item) {
      const start = parseStamp(item.DTSTART);
      const end = parseStamp(item.DTEND);
      const dateOnly = (value?: string) => {
        if (!value || !/^\d{8}$/.test(value)) return null;
        const day = value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6);
        return validDate(day) ? day : null;
      };
      const firstDay = dateOnly(item.DTSTART);
      const lastDay = dateOnly(item.DTEND) ?? (!item.DTEND && firstDay ? addDays(firstDay, 1) : null);
      let period: ExportEvent["interval"] | undefined;
      if (firstDay && lastDay && firstDay < lastDay) period = { kind: "allDay", startDate: firstDay, endDateExclusive: lastDay, timeZone: "Europe/Moscow" };
      if (start && end && Date.parse(start) < Date.parse(end)) period = { kind: "timed", startsAt: start, endsAt: end };
      if (period && !item.RRULE && item.SUMMARY) entries.push({
        id: item.UID || item.DTSTART + item.SUMMARY,
        title: item.SUMMARY.replace(/\\[nN]/g, " ").replace(/\\([\\;,])/g, "$1").slice(0, 200), interval: period,
      });
      item = null;
    } else if (item) {
      const split = line.indexOf(":");
      if (split < 0) continue;
      const [key, params] = line.slice(0, split).split(";", 2);
      if (
        ["UID", "DTSTART", "DTEND", "RRULE", "SUMMARY"].includes(key) &&
        (!params?.startsWith("TZID=") || params === "TZID=Europe/Moscow")
      ) {
        item[key] = line.slice(split + 1);
      }
    }
  }
  if (!entries.length || entries.length > 300) {
    throw new Error("Unsupported ICS events");
  }
  return entries;
}
