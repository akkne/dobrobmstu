import type { Language } from "@/lib/schemas/portal";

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

export function addYears(day: string, offset: number): string {
  const parts = day.split("-").map(Number);
  const year = (parts[0] ?? 2026) + offset;
  const month = parts[1] ?? 1;
  const dom = parts[2] ?? 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clamped = Math.min(dom, maxDay);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

export function weekStart(day: string): string {
  return addDays(day, -((fromDay(day).getUTCDay() + 6) % 7));
}

export function sameWeek(a: string, b: string): boolean {
  return weekStart(a) === weekStart(b);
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
  if (!validDate(day)) return "—";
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

export function formatRemainingTime(remainingMinutes: number, lang: Language): string {
  const overdue = remainingMinutes < 0;
  const abs = Math.abs(Math.round(remainingMinutes));
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);

  let span: string;
  if (days >= 7) {
    span = lang === "en" ? `${days}d` : `${days} д`;
  } else if (days >= 1) {
    span =
      hours > 0
        ? lang === "en"
          ? `${days}d ${hours}h`
          : `${days} д ${hours} ч`
        : lang === "en"
          ? `${days}d`
          : `${days} д`;
  } else {
    span = formatDuration(abs, lang);
  }

  if (overdue) {
    return lang === "en" ? `${span} overdue` : `просрочено ${span}`;
  }
  return lang === "en" ? `${span} left` : `осталось ${span}`;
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

const campusDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

export function campusDay(): string {
  return campusDate.format(new Date());
}
