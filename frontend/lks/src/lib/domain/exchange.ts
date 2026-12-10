import { clock, validDate, validInterval } from "@/lib/i18n/format";
import { ASSIGNMENT_DOCX_BASE64, RETAKE_SLOTS, TODAY } from "@/lib/domain/demo-data";
import { classStatus } from "@/lib/domain/calendar";
import { TaskSchema, type CalendarEvent, type Lesson, type PortalTask, type RetakeRecord } from "@/lib/schemas/portal";

export function downloadBlob(name: string, body: string | Uint8Array, type: string): void {
  const payload = typeof body === "string" ? body : new Uint8Array(body);
  const href = URL.createObjectURL(new Blob([payload], { type }));
  const anchor = Object.assign(document.createElement("a"), { href, download: name });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function decodeBase64Bytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function buildStudentGuidePdf(): string {
  const text = [
    "BT /F1 23 Tf 56 760 Td (Burmalstu - Student guide) Tj",
    "/F1 12 Tf 0 -45 Td (1. Find your class in Calendar.) Tj",
    "0 -25 Td (2. Add deadlines and mark completed tasks in Study.) Tj",
    "0 -25 Td (3. Review suggested time blocks before adding them to Calendar.) Tj",
    "0 -38 Td (Offline demonstration. Times are shown in Moscow time.) Tj ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  return `${pdf}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

export function buildCalendarIcs(params: {
  lessons: Lesson[];
  events: CalendarEvent[];
  retakes: RetakeRecord[];
  placed: Array<{ task: PortalTask; day: string; start: number; end: number }>;
  group: string;
  includeExtra: boolean;
}): string {
  const { lessons, events, retakes, placed, group, includeExtra } = params;
  const escapeField = (value: string) =>
    value.replace(/[\\;,\r\n]/g, (ch) => (ch === "\r" ? "" : ch === "\n" ? "\\n" : `\\${ch}`));
  const stamp = (day: string, time: string) =>
    new Date(`${day}T${time}:00+03:00`).toISOString().replace(/[-:]|\.\d{3}/g, "");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Burmalstu//Timetable//EN",
    "CALSCALE:GREGORIAN",
  ];

  const extra: Array<{ id: string; day: string; start: string; end: string; title: string; room?: string }> =
    includeExtra
      ? [
          ...events.filter((item) => !item.group || item.group === group),
          ...retakes
            .filter((item) => item.group === group && item.status === "approved")
            .flatMap((item) => {
              const slot = RETAKE_SLOTS.find((s) => s.id === item.slot);
              return slot ? [slot] : [];
            }),
          ...placed
            .filter((slot) => !slot.task.done)
            .map((item) => ({
              id: `plan-${item.task.id}-${item.day}-${item.start}`,
              day: item.day,
              start: clock(item.start),
              end: clock(item.end),
              title: item.task.title,
            })),
        ]
      : [];

  for (const item of [...lessons.filter((l) => classStatus(l) !== "cancelled"), ...extra]) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@burmalstu.example`,
      `DTSTAMP:${stamp(TODAY, "14:56")}`,
      `DTSTART:${stamp(item.day, item.start)}`,
      `DTEND:${stamp(item.day, item.end)}`,
      `SUMMARY:${escapeField(item.title)}`,
    );
    if (item.room) lines.push(`LOCATION:${escapeField(item.room)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");

  const encoder = new TextEncoder();
  return (
    lines
      .map((line) => {
        let bytes = 0;
        let result = "";
        for (const character of line) {
          const width = encoder.encode(character).length;
          if (bytes + width > 75) {
            result += "\r\n ";
            bytes = 1;
          }
          result += character;
          bytes += width;
        }
        return result;
      })
      .join("\r\n") + "\r\n"
  );
}

export function downloadBuiltinDocument(params: {
  id: "guide" | "assignment" | "schedule";
  lessons: Lesson[];
  group: string;
}): void {
  const { id, lessons, group } = params;
  if (id === "guide") {
    downloadBlob("burmalstu-student-guide.pdf", buildStudentGuidePdf(), "application/pdf");
  } else if (id === "assignment") {
    downloadBlob(
      "burmalstu-seminar.docx",
      decodeBase64Bytes(ASSIGNMENT_DOCX_BASE64),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  } else {
    const suffix = group.endsWith("/4") ? "4" : group.endsWith("/5") ? "5" : "group";
    downloadBlob(
      `burmalstu-schedule-${suffix}.ics`,
      buildCalendarIcs({
        lessons,
        events: [],
        retakes: [],
        placed: [],
        group,
        includeExtra: false,
      }),
      "text/calendar;charset=utf-8",
    );
  }
}

export function exportTasksFile(type: "json" | "csv" | "md", rows: PortalTask[]): void {
  if (type === "json") {
    downloadBlob("burmalstu-tasks.json", JSON.stringify(rows, null, 2), "application/json");
  } else if (type === "csv") {
    const cell = (value: unknown) =>
      `"${String(value ?? "")
        .replace(/^([\s]*[=+@-])/, "'$1")
        .replaceAll('"', '""')}"`;
    const text = [
      ["Title", "Subject", "Due", "Priority", "Minutes", "Completed"],
      ...rows.map((item) => [
        item.title,
        item.subject ?? "",
        item.date,
        item.priority ?? "normal",
        item.minutes,
        item.done,
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    downloadBlob("burmalstu-tasks.csv", `\uFEFF${text}`, "text/csv;charset=utf-8");
  } else {
    const text = rows
      .map(
        (item) =>
          `- [${item.done ? "x" : " "}] ${item.title.replace(/[\r\n]/g, " ")} — ${item.date} (${item.minutes} min)`,
      )
      .join("\n");
    downloadBlob("burmalstu-tasks.md", `# Burmalstu\n\n${text}\n`, "text/markdown;charset=utf-8");
  }
}

export function parseTasksJsonImport(text: string): PortalTask[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.length > 300) {
    throw new Error("Invalid task import array");
  }
  return parsed.map((item) => TaskSchema.parse(item));
}

export function parseCalendarIcsImport(text: string): CalendarEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  if (!lines.includes("BEGIN:VCALENDAR")) {
    throw new Error("Not a calendar");
  }
  const entries: CalendarEvent[] = [];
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
        const entry: CalendarEvent = {
          id: `ics-${(item.UID || item.DTSTART + item.SUMMARY).slice(0, 170)}`,
          day: start[0],
          start: start[1],
          end: end[1],
          title: item.SUMMARY.replace(/\\[nN]/g, " ").replace(/\\([\\;,])/g, "$1").slice(0, 100),
          kind: "personal",
          group: "",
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

export function parseRoomCode(value: string, validRoomIds: string[]): string | undefined {
  const trimmed = value.trim();
  if (validRoomIds.includes(trimmed)) return trimmed;
  const match = /^(?:(?:BURMALSTU|POTOK):ROOM:|#room\?id=|\/room\/)([a-z0-9]+)$/i.exec(trimmed);
  if (match) {
    const id = match[1].toLowerCase();
    return validRoomIds.find((r) => r === id);
  }
  try {
    const url = new URL(trimmed);
    return parseRoomCode(url.hash || url.pathname, validRoomIds);
  } catch {
    return undefined;
  }
}
