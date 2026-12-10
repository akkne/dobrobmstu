import type { Language } from "./api/client";

export function isoFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function fromDay(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export function dayNum(day: string): number {
  return fromDay(day).getUTCDate();
}

export function addDays(day: string, offset: number): string {
  const d = fromDay(day);
  d.setUTCDate(d.getUTCDate() + offset);
  return isoFromDate(d);
}

export function addMonths(day: string, offset: number): string {
  const d = fromDay(day);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return isoFromDate(d);
}

export function weekStart(day: string): string {
  return addDays(day, -((fromDay(day).getUTCDay() + 6) % 7));
}

export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function formatDay(day: string, lang: Language, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "ru-RU", {
    timeZone: "UTC",
    ...options,
  }).format(fromDay(day));
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function monthTitle(day: string, lang: Language): string {
  return capitalize(
    formatDay(day, lang, { month: "long", year: "numeric" }).replace(/\sг\.?$/, ""),
  );
}

export function dateShort(day: string, lang: Language): string {
  return formatDay(day, lang, { day: "numeric", month: "short" }).replace(/\.$/, "");
}

export function dateLabel(day: string, lang: Language): string {
  return formatDay(day, lang, { day: "numeric", month: "long" });
}

export function validDate(day: string | null | undefined): day is string {
  return (
    typeof day === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    isoFromDate(fromDay(day)) === day
  );
}

export function weekLabel(day: string, lang: Language): string {
  const start = weekStart(day);
  const end = addDays(start, 6);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return lang === "en"
      ? `${formatDay(start, lang, { month: "short" })} ${dayNum(start)}–${dayNum(end)}`
      : `${dayNum(start)}–${dateLabel(end, lang)}`;
  }
  return `${dateShort(start, lang)} – ${dateShort(end, lang)}`;
}

export function mins(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function clock(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function formatDuration(minutes: number, lang: Language): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h ? (lang === "en" ? `${h}h` : `${h} ч`) : "";
  const remainder = m || !h ? (lang === "en" ? `${m}m` : `${m} мин`) : "";
  return [hours, remainder].filter(Boolean).join(" ");
}

export type DeadlineUrgency = "overdue" | "today" | "soon" | "upcoming";

export function deadlineRemainingMinutes(day: string | null | undefined, now = new Date()): number | null {
  if (!day || !validDate(day.slice(0, 10))) return null;
  const [year, month, date] = day.slice(0, 10).split("-").map(Number);
  const currentDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const deadlineDay = Date.UTC(year, month - 1, date);
  const dayDiff = Math.round((deadlineDay - currentDay) / 86_400_000);
  return (dayDiff + 1) * 1440 - now.getHours() * 60 - now.getMinutes();
}

export function formatRemainingTime(remainingMinutes: number, lang: Language): string {
  const overdue = remainingMinutes < 0;
  const absolute = Math.abs(Math.round(remainingMinutes));
  const days = Math.floor(absolute / 1440);
  const hours = Math.floor((absolute % 1440) / 60);
  const span = days >= 7
    ? lang === "en" ? `${days}d` : `${days} д`
    : days >= 1
      ? hours > 0
        ? lang === "en" ? `${days}d ${hours}h` : `${days} д ${hours} ч`
        : lang === "en" ? `${days}d` : `${days} д`
      : formatDuration(absolute, lang);
  if (overdue) return lang === "en" ? `${span} overdue` : `просрочено ${span}`;
  return lang === "en" ? `${span} left` : `осталось ${span}`;
}

export function deadlineUrgency(remainingMinutes: number): DeadlineUrgency {
  if (remainingMinutes < 0) return "overdue";
  if (remainingMinutes < 1440) return "today";
  if (remainingMinutes < 2880) return "soon";
  return "upcoming";
}

export function deadlineUrgencyPercent(remainingMinutes: number): number {
  if (remainingMinutes <= 0) return 100;
  return Math.max(10, Math.min(100, Math.round((1 - Math.min(remainingMinutes, 7 * 1440) / (7 * 1440)) * 100)));
}

export function localClock(value: string): boolean {
  return /^(0[8-9]|1\d|20):[0-5]\d$/.test(value) && mins(value) <= 1200;
}

export function validInterval(entry: { day: string; start: string; end: string }): boolean {
  return (
    validDate(entry.day) &&
    localClock(entry.start) &&
    localClock(entry.end) &&
    entry.start < entry.end
  );
}

export function formatTimeRange(
  item: { day: string; start: string; end: string },
  lang: Language,
): string {
  return `${dateLabel(item.day, lang)} · ${item.start}–${item.end}`;
}

export function safeMeetingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
}

export function portalTime(day: string, time = "00:00") {
  return `${day}T${time}:00+03:00`;
}
