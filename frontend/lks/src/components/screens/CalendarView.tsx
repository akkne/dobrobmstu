"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { MeetingNoticeBanner } from "@/components/shared/MeetingNoticeBanner";
import { MiniCalendar, MonthGrid } from "@/components/shared/MiniCalendar";
import { PlanPanel } from "@/components/shared/PlanPanel";
import { GlassPill, RoundButton } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { computeCalendarEventsForDay, type CalendarTimelineItem } from "@/lib/domain/calendar";
import { COMPACT_TITLES, DEMO_NOW_CLOCK, TODAY } from "@/lib/domain/demo-data";
import { CALENDAR_VIEWS, KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import {
  addDays,
  addMonths,
  capitalize,
  clock,
  dateLabel,
  dateShort,
  dayNum,
  formatDay,
  mins,
  monthTitle,
  weekLabel,
  weekStart,
} from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function CalendarView() {
  const router = useRouter();
  const {
    lang,
    day,
    selectDay,
    view,
    setView,
    movePeriod,
    lessons,
    events,
    retakes,
    placed,
    group,
    openDialog,
    scheduleError,
    retrySchedule,
  } = usePortal();

  const title =
    view === "year"
      ? day.slice(0, 4)
      : view === "day"
        ? `${dateLabel(day, lang)} ${day.slice(0, 4)}`
        : monthTitle(day, lang);

  const subtitle =
    view === "week"
      ? weekLabel(day, lang)
      : view === "day"
        ? capitalize(formatDay(day, lang, { weekday: "long" }))
        : "";

  const isWeek = view === "week";
  const wStart = weekStart(day);
  const weekend = [addDays(wStart, 5), addDays(wStart, 6)];
  const includeWeekend =
    weekend.includes(day) ||
    weekend.some(
      (d) =>
        computeCalendarEventsForDay({
          day: d,
          lessons,
          events,
          retakes,
          placed,
          group,
        }).length > 0,
    );
  const columns = isWeek
    ? Array.from({ length: includeWeekend ? 7 : 5 }, (_, idx) => addDays(wStart, idx))
    : [day];

  const handleEventClick = (item: CalendarTimelineItem) => {
    if (item.action === "lesson") {
      router.push(`/lesson/${encodeURIComponent(item.id)}`);
    } else if (item.action === "plan-task") {
      openDialog("plan-task", item.id);
    } else if (item.action === "event-details") {
      openDialog("event-details", item.id);
    } else if (item.action === "retakes") {
      openDialog("retakes");
    }
  };

  const renderEventButton = (item: CalendarTimelineItem, agenda = false) => {
    const time = `${clock(item.start)}–${clock(item.end)}`;
    const ongoing =
      item.action === "lesson" &&
      item.day === TODAY &&
      item.start <= mins(DEMO_NOW_CLOCK) &&
      item.end > mins(DEMO_NOW_CLOCK);
    const statusLabel =
      item.status === "cancelled"
        ? tr(lang, "Отмена", "Cancelled")
        : item.status === "moved"
          ? tr(lang, "Перенос", "Moved")
          : ongoing
            ? tr(lang, "Идёт сейчас", "In progress")
            : item.room === null
              ? tr(lang, "Онлайн", "Online")
              : "";
    const ariaName = `${word(lang, KIND_LABELS[item.kind])} · ${item.title} · ${time}${
      statusLabel ? ` · ${statusLabel}` : ""
    }`;

    if (agenda) {
      return (
        <button
          key={`${item.id}-${item.start}`}
          type="button"
          onClick={() => handleEventClick(item)}
          aria-label={ariaName}
          className={`cal-agenda-card kind-${item.kind} my-1 flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left cursor-pointer ${
            item.status === "cancelled" ? "opacity-65 line-through" : ""
          }`}
        >
          <time className="tabular-num whitespace-nowrap text-[12px] text-[var(--kind-ink)]">
            {time}
          </time>
          <strong className="text-[13px] font-semibold text-ink">
            {item.title}
            {statusLabel ? ` · ${statusLabel}` : ""}
          </strong>
        </button>
      );
    }

    return (
      <button
        key={`${item.id}-${item.start}-${item.lane}`}
        type="button"
        onClick={() => handleEventClick(item)}
        aria-label={ariaName}
        title={ariaName}
        style={
          {
            "--start": (item.start - 480) / 60,
            "--length": (item.end - item.start) / 60,
            "--lane": item.lane,
            "--lanes": item.lanes,
          } as React.CSSProperties
        }
        className={`cal-event-card kind-${item.kind} ${
          item.kind === "planned" ? "is-planned" : ""
        } ${item.room === null ? "is-online" : ""} ${
          item.status === "moved" ? "is-moved" : ""
        } ${
          item.status === "cancelled" ? "is-cancelled" : ""
        } flex flex-col justify-center gap-1 overflow-hidden rounded-[10px] px-2.5 py-1.5 text-left cursor-pointer hover:ring-1 hover:ring-[var(--kind-line)] hover:shadow-glass hover:-translate-y-px transition-all duration-150`}
      >
        <strong
          className={`line-clamp-2 text-[12px] xl:text-[13px] font-semibold leading-tight ${
            item.status === "cancelled" ? "line-through" : ""
          }`}
        >
          {isWeek ? (COMPACT_TITLES[item.title] ?? item.title) : item.title}
        </strong>
        <small className="tabular-num whitespace-nowrap text-[11px] xl:text-[12px] leading-none text-[var(--kind-ink)]">
          {time}
          {statusLabel
            ? ` · ${statusLabel}`
            : isWeek
              ? ""
              : ` · ${word(lang, KIND_LABELS[item.kind])}`}
        </small>
      </button>
    );
  };

  const extraKinds = Array.from(
    new Set([
      ...(placed.some((s) => !s.task.done) ? (["planned"] as const) : []),
      ...events
        .filter((e) => !e.group || e.group === group)
        .map((e) => e.kind as keyof typeof KIND_LABELS),
      ...(retakes.some((r) => r.group === group && r.status === "approved")
        ? (["retake"] as const)
        : []),
    ]),
  );
  const legendKinds: Array<keyof typeof KIND_LABELS> = [
    "lecture",
    "seminar",
    "practice",
    ...extraKinds,
  ];

  return (
    <div className="grid gap-5">
      <PageHeader
        title={title}
        subtitle={subtitle || undefined}
        actions={
          <GlassPill onClick={() => openDialog("personal-event")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr(lang, "Добавить событие", "Add event")}
          </GlassPill>
        }
      />

      <MeetingNoticeBanner />

      {scheduleError && (
        <StateBlock
          variant="error"
          message={scheduleError.message}
          requestId={scheduleError.requestId}
          retryLabel={tr(lang, "Повторить", "Retry")}
          onRetry={retrySchedule}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_276px] xl:grid-cols-[minmax(0,1fr)_296px] gap-4 items-start">
        <GlassPanel padded={false} className="p-5 pb-4" aria-label={tr(lang, "Календарь", "Calendar")}>
          <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-2">
              <RoundButton
                aria-label={tr(lang, "Предыдущий период", "Previous period")}
                onClick={() => movePeriod(-1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </RoundButton>
              <GlassPill onClick={() => selectDay(TODAY)}>
                {tr(lang, "Сегодня", "Today")}
              </GlassPill>
              <RoundButton
                aria-label={tr(lang, "Следующий период", "Next period")}
                onClick={() => movePeriod(1)}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </RoundButton>
            </div>

            <SegmentedControl
              layoutId="cal-view-switch"
              ariaLabel={tr(lang, "Вид календаря", "Calendar view")}
              value={view}
              onChange={setView}
              options={(Object.keys(CALENDAR_VIEWS) as Array<keyof typeof CALENDAR_VIEWS>).map(
                (key) => ({
                  value: key,
                  label: word(lang, CALENDAR_VIEWS[key]),
                }),
              )}
            />
          </div>

          {view === "year" ? (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {Array.from({ length: 12 }, (_, idx) => {
                const mDay = addMonths(`${day.slice(0, 4)}-01-01`, idx);
                return (
                  <button
                    key={mDay}
                    type="button"
                    onClick={() => {
                      selectDay(mDay);
                      setView("month");
                    }}
                    className="min-h-[108px] rounded-[14px] border border-hairline p-4 text-center text-[16px] font-semibold text-ink hover:bg-selected transition-colors cursor-pointer"
                  >
                    {capitalize(formatDay(mDay, lang, { month: "long" }))}
                  </button>
                );
              })}
            </div>
          ) : view === "month" ? (
            <MonthGrid
              anchor={day}
              big
              onSelectDay={(d) => {
                selectDay(d);
                setView("day");
              }}
            />
          ) : (
            <>
              <div
                style={
                  {
                    "--hour-height": "56px",
                    "--columns": columns.length,
                  } as React.CSSProperties
                }
                className={`mt-4 ${isWeek ? "hidden sm:block" : ""}`}
              >
                <div
                  style={{
                    gridTemplateColumns: `48px repeat(${columns.length}, minmax(0, 1fr))`,
                  }}
                  className="grid border-b border-hairline"
                >
                  <span className="self-end pb-2 text-[11px] text-ink-muted">UTC+3</span>
                  {columns.map((colDay) => {
                    const isToday = colDay === TODAY;
                    return (
                      <button
                        key={colDay}
                        type="button"
                        aria-label={dateLabel(colDay, lang)}
                        aria-current={isToday ? "date" : undefined}
                        onClick={() => {
                          selectDay(colDay);
                          setView("day");
                        }}
                        className={`grid min-h-[66px] content-center justify-items-center gap-1 py-1.5 rounded-t-[12px] text-[12px] font-semibold cursor-pointer ${
                          isToday ? "bg-selected/50 text-ink" : "text-ink-muted"
                        }`}
                      >
                        <span>
                          {capitalize(
                            formatDay(colDay, lang, { weekday: isWeek ? "short" : "long" }),
                          ).replace(/\.$/, "")}
                        </span>
                        <b
                          className={`tabular-num grid h-8 w-8 place-items-center rounded-full text-[15px] ${
                            isToday ? "bg-accent-cta text-white" : "text-ink"
                          }`}
                        >
                          {dayNum(colDay)}
                        </b>
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    gridTemplateColumns: `48px repeat(${columns.length}, minmax(0, 1fr))`,
                  }}
                  className="grid"
                >
                  <div className="cal-scale relative" aria-hidden="true">
                    {Array.from({ length: 12 }, (_, idx) => (
                      <span
                        key={idx}
                        style={{ "--tick": idx } as React.CSSProperties}
                        className="cal-tick tabular-num absolute left-0 translate-y-[3px] text-[11px] text-ink-muted"
                      >
                        {clock(480 + idx * 60)}
                      </span>
                    ))}
                  </div>

                  {columns.map((colDay) => {
                    const dayItems = computeCalendarEventsForDay({
                      day: colDay,
                      lessons,
                      events,
                      retakes,
                      placed,
                      group,
                    });
                    const isToday = colDay === TODAY;
                    return (
                      <div
                        key={colDay}
                        aria-label={dateLabel(colDay, lang)}
                        className={`cal-track relative border-l border-hairline last:border-r ${
                          isToday ? "bg-selected/35" : ""
                        }`}
                      >
                        {dayItems.map((item) => renderEventButton(item, false))}
                        {isToday && (
                          <div
                            aria-hidden="true"
                            style={{ "--start": 6.933 } as React.CSSProperties}
                            className="cal-now-line pointer-events-none absolute inset-x-0 z-10 h-px"
                          >
                            <span className="tabular-num absolute left-1 bottom-0.5 rounded bg-glass px-1 text-[11px] font-semibold text-danger">
                              {DEMO_NOW_CLOCK}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {isWeek && (
                <div className="mt-2 sm:hidden grid divide-y divide-hairline">
                  {columns.map((colDay) => {
                    const dayItems = computeCalendarEventsForDay({
                      day: colDay,
                      lessons,
                      events,
                      retakes,
                      placed,
                      group,
                    });
                    return (
                      <details key={colDay} open={colDay === day} className="py-2.5">
                        <summary className="cursor-pointer font-semibold text-ink">
                          {capitalize(formatDay(colDay, lang, { weekday: "long" }))},{" "}
                          {dateShort(colDay, lang)}{" "}
                          <span className="ml-1 text-[12px] font-normal text-ink-muted">
                            {dayItems.length}
                          </span>
                        </summary>
                        <div className="mt-2">
                          {dayItems.length ? (
                            dayItems.map((item) => renderEventButton(item, true))
                          ) : (
                            <p className="text-[13px] text-ink-muted">
                              {tr(lang, "Занятий нет", "No classes")}
                            </p>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>
              )}

              {!isWeek &&
                computeCalendarEventsForDay({
                  day,
                  lessons,
                  events,
                  retakes,
                  placed,
                  group,
                }).length === 0 && (
                  <StateBlock
                    variant="empty"
                    message={tr(lang, "На выбранный день занятий нет", "No classes scheduled for this day")}
                    className="mt-3"
                  />
                )}

              <div className="flex flex-wrap items-center gap-4 px-0.5 pt-3.5 text-[13px] text-ink-muted">
                {legendKinds.map((kind) => (
                  <span key={kind} className={`kind-${kind} inline-flex items-center gap-1.5`}>
                    <span className="cal-swatch inline-block h-2.5 w-2.5 rounded-[3px]" aria-hidden="true" />
                    {word(lang, KIND_LABELS[kind])}
                  </span>
                ))}
              </div>
            </>
          )}
        </GlassPanel>

        <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-1 items-start">
          <PlanPanel />
          <GlassPanel aria-label={tr(lang, "Выбрать дату", "Select date")}>
            <MiniCalendar
              onSelectDay={(d) => {
                selectDay(d);
                if (view === "month" || view === "year") setView("day");
              }}
            />
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}
