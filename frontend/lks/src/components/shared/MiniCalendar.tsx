"use client";

import React from "react";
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
  const { lang, day: selectedDay, lessons, events, retakes, placed, group } = usePortal();
  const first = monthStart(anchor);
  const start = weekStart(first);
  const lastOfMonth = addDays(addMonths(first, 1), -1);
  const firstOffset = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const count = Math.ceil((dayNum(lastOfMonth) + firstOffset) / 7) * 7;

  const headers = Array.from({ length: 7 }, (_, i) =>
    capitalize(formatDay(addDays(start, i), lang, { weekday: "short" })).replace(/\.$/, ""),
  );

  return (
    <div className={`grid grid-cols-7 text-center ${big ? "mt-4 gap-1.5" : "gap-0.5"}`}>
      {headers.map((h) => (
        <span
          key={h}
          className={`font-semibold text-ink-muted ${big ? "py-1.5 text-[12px]" : "py-1 text-[11px]"}`}
        >
          {h}
        </span>
      ))}
      {Array.from({ length: count }, (_, index) => {
        const cellDay = addDays(start, index);
        const inMonth = cellDay.slice(0, 7) === first.slice(0, 7);
        const hasEvents =
          computeCalendarEventsForDay({
            day: cellDay,
            lessons,
            events,
            retakes,
            placed,
            group,
          }).length > 0;
        const pressed = cellDay === selectedDay;
        const isToday = cellDay === TODAY;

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
            className={`relative grid place-items-center content-center gap-0.5 tabular-num transition-colors cursor-pointer ${
              big
                ? "min-h-[96px] sm:min-h-[108px] rounded-[12px] border border-hairline text-[15px]"
                : "min-h-[32px] rounded-[10px] text-[13px]"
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
                  ? big
                    ? "grid h-8 w-8 place-items-center rounded-full bg-accent-cta text-white"
                    : "grid h-6 w-6 place-items-center rounded-full bg-accent-cta text-white"
                  : ""
              }
            >
              {dayNum(cellDay)}
            </span>
            {hasEvents && (
              <span
                aria-hidden="true"
                className={`absolute rounded-full bg-accent ${big ? "bottom-2 h-1.5 w-1.5" : "bottom-1 h-1 w-1"}`}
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
