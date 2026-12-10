"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import {
  addDays,
  addMonths,
  addYears,
  capitalize,
  dayNum,
  formatDay,
  monthStart,
  monthTitle,
  sameWeek,
  weekStart,
} from "@/lib/i18n/format";
import { TODAY } from "@/lib/domain/demo-data";
import { computeCalendarEventsForDay } from "@/lib/domain/calendar";
import { readPersonalCalendar, type PersonalCalendarItem } from "@/lib/api/planner";
import { calendarItemsOn, localDate, localInstant } from "@/lib/domain/personal-calendar";
import { usePortal } from "@/lib/store/PortalContext";

type PickerMode = "days" | "months" | "years";

export function MonthGrid({
  anchor,
  onSelectDay,
  big = false,
  highlightWeek = false,
}: {
  anchor: string;
  onSelectDay: (day: string) => void;
  big?: boolean;
  highlightWeek?: boolean;
}) {
  const {
    lang,
    day: selectedDay,
    lessons,
    events,
    retakes,
    placed,
    group,
    authMode,
    ssoUser,
    personalCalendarRevision,
  } = usePortal();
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
    ]).then((responses) => {
      if (!request.signal.aborted) {
        setPlanner({
          key: rangeKey,
          items: responses.flatMap((response) =>
            response.status === "fulfilled" ? response.value.items : [],
          ),
        });
      }
    });
    return () => request.abort();
  }, [live, lang, count, rangeKey, start]);
  const today = live ? localDate(new Date()) : TODAY;

  const headers = Array.from({ length: 7 }, (_, i) =>
    capitalize(formatDay(addDays(start, i), lang, { weekday: "short" })).replace(/\.$/, ""),
  );

  return (
    <div className={`grid grid-cols-7 gap-y-0.5 text-center ${big ? "mt-3 gap-x-1" : "gap-x-0"}`}>
      {headers.map((h) => (
        <span key={h} className="py-1 text-[11px] font-semibold text-ink-muted">
          {h}
        </span>
      ))}
      {Array.from({ length: count }, (_, index) => {
        const cellDay = addDays(start, index);
        const colIdx = index % 7;
        const inMonth = cellDay.slice(0, 7) === first.slice(0, 7);
        const hasEvents = live
          ? calendarItemsOn(liveItems, cellDay).length > 0 ||
            lessons.some((lesson) => lesson.day === cellDay && lesson.status !== "cancelled")
          : computeCalendarEventsForDay({
              day: cellDay,
              lessons,
              events,
              retakes,
              placed,
              group,
            }).length > 0;
        const pressed = cellDay === selectedDay;
        const isToday = cellDay === today;
        const inActiveWeek = highlightWeek && sameWeek(cellDay, selectedDay);

        const weekBandClass = inActiveWeek
          ? `bg-selected/55 ${colIdx === 0 ? "rounded-l-[10px]" : ""} ${colIdx === 6 ? "rounded-r-[10px]" : ""}`
          : "";

        return (
          <div key={cellDay} className={`p-[1px] ${weekBandClass}`}>
            <button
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
              className={`relative flex w-full flex-col items-center justify-center gap-0.5 rounded-[9px] text-[13px] tabular-num transition-all duration-150 cursor-pointer ${
                big ? "min-h-[61px] border border-hairline" : "min-h-[34px] py-0.5"
              } ${
                pressed
                  ? "bg-accent-cta text-accent-cta-ink font-bold shadow-cta"
                  : isToday
                    ? "bg-accent-soft/70 text-accent-text font-bold ring-1 ring-inset ring-accent"
                    : inMonth
                      ? "text-ink hover:bg-selected/65"
                      : "text-ink-muted/75 hover:bg-hover"
              }`}
            >
              <span className="leading-none">{dayNum(cellDay)}</span>
              <span className="flex h-1 items-center justify-center" aria-hidden="true">
                {hasEvents && (
                  <span
                    className={`h-1 w-1 rounded-full ${
                      pressed ? "bg-accent-cta-ink/90" : "bg-accent"
                    }`}
                  />
                )}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function MiniCalendar({
  onSelectDay,
  highlightWeek = false,
  onGoToday,
}: {
  onSelectDay: (day: string) => void;
  highlightWeek?: boolean;
  onGoToday?: () => void;
}) {
  const { lang, day: selectedDay, mini, setMini, authMode, ssoUser } = usePortal();
  const [pickerMode, setPickerMode] = useState<PickerMode>("days");
  const [direction, setDirection] = useState<1 | -1>(1);
  const prevSelectedDayRef = useRef(selectedDay);

  const live = authMode === "live" && !!ssoUser;
  const today = live ? localDate(new Date()) : TODAY;
  const anchorYear = Number(mini.slice(0, 4)) || 2026;
  const decadeStart = Math.floor(anchorYear / 12) * 12;

  useEffect(() => {
    if (prevSelectedDayRef.current !== selectedDay) {
      prevSelectedDayRef.current = selectedDay;
      setPickerMode("days");
    }
  }, [selectedDay]);

  const showTodayShortcut =
    pickerMode !== "days" ||
    mini.slice(0, 7) !== today.slice(0, 7) ||
    selectedDay !== today;

  const stepPeriod = (offset: 1 | -1) => {
    setDirection(offset);
    if (pickerMode === "days") {
      setMini(addMonths(mini, offset));
    } else if (pickerMode === "months") {
      setMini(addYears(mini, offset));
    } else {
      setMini(addYears(mini, offset * 12));
    }
  };

  const handleHeaderModeClick = () => {
    setPickerMode((prev) => (prev === "days" ? "months" : prev === "months" ? "years" : "days"));
  };

  const handleJumpToday = () => {
    setDirection(today >= mini ? 1 : -1);
    setPickerMode("days");
    if (onGoToday) {
      onGoToday();
    } else {
      onSelectDay(today);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (pickerMode !== "days") return;
    if (e.key === "PageUp") {
      e.preventDefault();
      stepPeriod(-1);
    } else if (e.key === "PageDown") {
      e.preventDefault();
      stepPeriod(1);
    }
  };

  const headerTitle =
    pickerMode === "days"
      ? monthTitle(mini, lang)
      : pickerMode === "months"
        ? String(anchorYear)
        : `${decadeStart}–${decadeStart + 11}`;

  const headerAriaLabel =
    pickerMode === "days"
      ? tr(lang, `Выбрать месяц (${headerTitle})`, `Choose month (${headerTitle})`)
      : pickerMode === "months"
        ? tr(lang, `Выбрать год (${headerTitle})`, `Choose year (${headerTitle})`)
        : tr(lang, `Вернуться к дням (${headerTitle})`, `Back to days (${headerTitle})`);

  const viewKey =
    pickerMode === "days"
      ? `days-${mini.slice(0, 7)}`
      : pickerMode === "months"
        ? `months-${anchorYear}`
        : `years-${decadeStart}`;

  return (
    <div className="grid gap-2.5" onKeyDown={handleKeyDown}>
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={handleHeaderModeClick}
          aria-label={headerAriaLabel}
          aria-expanded={pickerMode !== "days"}
          className="inline-flex min-w-0 items-center gap-1 rounded-full px-2.5 py-1 -ml-1.5 text-[14.5px] font-bold text-ink hover:bg-selected/70 hover:text-accent-text transition-colors cursor-pointer"
        >
          <span className="truncate">{headerTitle}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-200 ${
              pickerMode !== "days" ? "rotate-180 text-accent" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {showTodayShortcut && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="rounded-full border border-hairline bg-inset/80 px-2.5 py-1 text-[11px] font-semibold text-accent-text hover:bg-selected transition-colors cursor-pointer"
            >
              {tr(lang, "Сегодня", "Today")}
            </button>
          )}
          <RoundButton
            ghost
            className="!h-7 !w-7"
            aria-label={
              pickerMode === "days"
                ? tr(lang, "Предыдущий месяц", "Previous month")
                : pickerMode === "months"
                  ? tr(lang, "Предыдущий год", "Previous year")
                  : tr(lang, "Предыдущие годы", "Previous years")
            }
            onClick={() => stepPeriod(-1)}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </RoundButton>
          <RoundButton
            ghost
            className="!h-7 !w-7"
            aria-label={
              pickerMode === "days"
                ? tr(lang, "Следующий месяц", "Next month")
                : pickerMode === "months"
                  ? tr(lang, "Следующий год", "Next year")
                  : tr(lang, "Следующие годы", "Next years")
            }
            onClick={() => stepPeriod(1)}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </RoundButton>
        </div>
      </div>

      <div className="overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewKey}
            initial={{ opacity: 0, x: direction * 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -12 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          >
            {pickerMode === "days" ? (
              <MonthGrid
                anchor={mini}
                highlightWeek={highlightWeek}
                onSelectDay={(d) => {
                  onSelectDay(d);
                  setPickerMode("days");
                }}
              />
            ) : pickerMode === "months" ? (
              <div
                role="grid"
                aria-label={tr(lang, "Выбор месяца", "Choose month")}
                className="grid grid-cols-3 gap-1.5 pt-1"
              >
                {Array.from({ length: 12 }, (_, idx) => {
                  const mDay = addMonths(`${String(anchorYear).padStart(4, "0")}-01-01`, idx);
                  const monthKey = mDay.slice(0, 7);
                  const isSelectedMonth = monthKey === selectedDay.slice(0, 7);
                  const isCurrentMonth = monthKey === today.slice(0, 7);
                  return (
                    <button
                      key={mDay}
                      type="button"
                      aria-pressed={isSelectedMonth}
                      onClick={() => {
                        setMini(mDay);
                        setPickerMode("days");
                      }}
                      className={`min-h-[38px] rounded-[11px] px-2 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        isSelectedMonth
                          ? "bg-accent-cta text-accent-cta-ink shadow-cta"
                          : isCurrentMonth
                            ? "bg-accent-soft/70 text-accent-text ring-1 ring-inset ring-accent"
                            : "border border-hairline bg-bento-cell text-ink hover:bg-selected/60"
                      }`}
                    >
                      {capitalize(formatDay(mDay, lang, { month: "short" })).replace(/\.$/, "")}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                role="grid"
                aria-label={tr(lang, "Выбор года", "Choose year")}
                className="grid grid-cols-3 gap-1.5 pt-1"
              >
                {Array.from({ length: 12 }, (_, idx) => {
                  const year = decadeStart + idx;
                  const yearStr = String(year).padStart(4, "0");
                  const isSelectedYear = yearStr === selectedDay.slice(0, 4);
                  const isCurrentYear = yearStr === today.slice(0, 4);
                  return (
                    <button
                      key={year}
                      type="button"
                      aria-pressed={isSelectedYear}
                      onClick={() => {
                        setMini(`${yearStr}-${mini.slice(5, 7)}-01`);
                        setPickerMode("months");
                      }}
                      className={`min-h-[38px] rounded-[11px] px-2 py-1.5 text-[13px] font-semibold tabular-num transition-colors cursor-pointer ${
                        isSelectedYear
                          ? "bg-accent-cta text-accent-cta-ink shadow-cta"
                          : isCurrentYear
                            ? "bg-accent-soft/70 text-accent-text ring-1 ring-inset ring-accent"
                            : "border border-hairline bg-bento-cell text-ink hover:bg-selected/60"
                      }`}
                    >
                      {year}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
