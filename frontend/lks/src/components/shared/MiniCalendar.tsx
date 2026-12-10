"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import {
  addDays,
  addMonths,
  capitalize,
  dayNum,
  formatDay,
  monthStart,
  monthTitle,
  weekStart,
} from "@/lib/i18n/format";
import { TODAY } from "@/lib/domain/demo-data";
import { computeCalendarEventsForDay } from "@/lib/domain/calendar";
import { readPersonalCalendar, type PersonalCalendarItem } from "@/lib/api/planner";
import { calendarItemsOn, localDate, localInstant } from "@/lib/domain/personal-calendar";
import { usePortal } from "@/lib/store/PortalContext";

export function MonthGrid({
  anchor,
  onSelectDay,
  big = false,
}: {
  anchor: string;
  onSelectDay: (day: string) => void;
  big?: boolean;
}) {
  const { lang, day: selectedDay, lessons, events, retakes, placed, group, authMode, ssoUser, personalCalendarRevision } = usePortal();
  const first = monthStart(anchor);
  const start = weekStart(first);
  const lastOfMonth = addDays(addMonths(first, 1), -1);
  const firstOffset = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const count = Math.ceil((dayNum(lastOfMonth) + firstOffset) / 7) * 7;
  const live = authMode === "live" && !!ssoUser;
  const rangeKey = [ssoUser?.id, start, count, lang, personalCalendarRevision].join(":");
  const [planner, setPlanner] = useState<{ key: string; items: PersonalCalendarItem[] }>();
  const liveItems = planner?.key === rangeKey ? planner.items : [];
  useEffect(() => {
    if (!live) return;
    const request = new AbortController();
    const midpoint = addDays(start, Math.floor(count / 2));
    // At most six weeks are shown, split into ranges within Planner's 31-day limit.
    void Promise.allSettled([
      readPersonalCalendar(localInstant(addDays(start, -1)), localInstant(midpoint), lang, request.signal),
      readPersonalCalendar(localInstant(midpoint), localInstant(addDays(start, count + 1)), lang, request.signal),
    ]).then(responses => {
      if (!request.signal.aborted) setPlanner({
        key: rangeKey,
        items: responses.flatMap(response => response.status === "fulfilled" ? response.value.items : []),
      });
    });
    return () => request.abort();
  }, [live, lang, count, rangeKey, start]);
  const today = live ? localDate(new Date()) : TODAY;

  const headers = Array.from({ length: 7 }, (_, i) =>
    capitalize(formatDay(addDays(start, i), lang, { weekday: "short" })).replace(/\.$/, ""),
  );

  return (
    <div className={`grid grid-cols-7 gap-0.5 text-center ${big ? "mt-3" : ""}`}>
      {headers.map((h) => (
        <span key={h} className="py-1 text-[11px] font-semibold text-ink-muted">
          {h}
        </span>
      ))}
      {Array.from({ length: count }, (_, index) => {
        const cellDay = addDays(start, index);
        const inMonth = cellDay.slice(0, 7) === first.slice(0, 7);
        const hasEvents = live ? calendarItemsOn(liveItems, cellDay).length > 0 ||
          lessons.some(lesson => lesson.day === cellDay && lesson.status !== "cancelled") :
          computeCalendarEventsForDay({
            day: cellDay,
            lessons,
            events,
            retakes,
            placed,
            group,
          }).length > 0;
        const pressed = cellDay === selectedDay;
        const isToday = cellDay === today;

        return (
          <button
            key={cellDay}
            type="button"
            onClick={() => onSelectDay(cellDay)}
            aria-pressed={pressed}
            aria-current={isToday ? "date" : undefined}
            aria-label={formatDay(cellDay, lang, {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            className={`relative grid place-items-center content-center gap-0.5 rounded-[10px] text-[13px] tabular-num transition-colors cursor-pointer ${
              big ? "min-h-[61px] border border-hairline" : "min-h-[32px]"
            } ${
              pressed
                ? "bg-selected font-bold text-accent-text"
                : inMonth
                  ? "text-ink hover:bg-selected/60"
                  : "text-ink-muted hover:bg-hover"
            } ${isToday ? "font-bold" : ""}`}
          >
            <span
              className={
                isToday
                  ? "grid h-6 w-6 place-items-center rounded-full bg-accent-cta text-accent-cta-ink"
                  : ""
              }
            >
              {dayNum(cellDay)}
            </span>
            {hasEvents && (
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-1 w-1 rounded-full bg-accent"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function MiniCalendar({ onSelectDay }: { onSelectDay: (day: string) => void }) {
  const { lang, mini, setMini } = usePortal();

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-ink">{monthTitle(mini, lang)}</h3>
        <div className="flex items-center gap-1">
          <RoundButton
            ghost
            className="!h-7 !w-7"
            aria-label={tr(lang, "Предыдущий месяц", "Previous month")}
            onClick={() => setMini(addMonths(mini, -1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </RoundButton>
          <RoundButton
            ghost
            className="!h-7 !w-7"
            aria-label={tr(lang, "Следующий месяц", "Next month")}
            onClick={() => setMini(addMonths(mini, 1))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </RoundButton>
        </div>
      </div>
      <MonthGrid anchor={mini} onSelectDay={onSelectDay} />
    </div>
  );
}
