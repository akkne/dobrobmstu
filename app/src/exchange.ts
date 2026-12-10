import { z } from "zod";
import type { Lesson, Task } from "./api/contracts";
import { portalTime, validDate, validInterval } from "./dates";

export type ExportEvent = { id: string; title: string; day: string; start: string; end: string };

export function calendarFile(entries: ExportEvent[]) {
  const clean = (value: string) => value.replace(/\\/g, "\\\\").replace(/[\r\n]+/g, "\\n").replace(/[,;]/g, "\\$&");
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const time = stamp(new Date().toISOString());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//burmalstu//Calendar//EN", "CALSCALE:GREGORIAN"];
  for (const entry of entries) {
    lines.push("BEGIN:VEVENT", `UID:${clean(entry.id)}@burmalstu`, `DTSTAMP:${time}`,
      `DTSTART:${stamp(portalTime(entry.day, entry.start))}`, `DTEND:${stamp(portalTime(entry.day, entry.end))}`,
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
    id: item.id, title: item.title, day: item.startsAt.slice(0, 10), start: item.startsAt.slice(11, 16), end: item.endsAt.slice(11, 16),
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

  const parseStamp = (value?: string): [string, string] | null => {
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(?:\d{2})?(Z)?$/.exec(value ?? "");
    if (!match) return null;
    const [, year, month, day, hour, minute, utc] = match;
    const date = `${year}-${month}-${day}`;
    const time = `${hour}:${minute}`;
    if (!validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    if (!utc) return [date, time];
    const moscow = new Date(Date.parse(`${date}T${time}Z`) + 3 * 3600000).toISOString();
    return [moscow.slice(0, 10), moscow.slice(11, 16)];
  };

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      item = {};
    } else if (line === "END:VEVENT" && item) {
      const start = parseStamp(item.DTSTART);
      const end = parseStamp(item.DTEND);
      if (start && end && start[0] === end[0] && !item.RRULE && item.SUMMARY) {
        const entry: ExportEvent = {
          id: `ics-${(item.UID || item.DTSTART + item.SUMMARY).slice(0, 170)}`,
          day: start[0],
          start: start[1],
          end: end[1],
          title: item.SUMMARY.replace(/\\[nN]/g, " ").replace(/\\([\\;,])/g, "$1").slice(0, 100),
        };
        if (validInterval(entry)) entries.push(entry);
      }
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
