"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Plus, Sparkles } from "lucide-react";
import { IntegrationDayEvents } from "@/components/integrations/IntegrationEvents";
import { LiveCalendarAgenda } from "@/components/shared/LiveCalendarAgenda";
import { LiveTeacherAgenda } from "@/components/shared/LiveTeacherAgenda";
import { MeetingNoticeBanner } from "@/components/shared/MeetingNoticeBanner";
import { MiniCalendar, MonthGrid } from "@/components/shared/MiniCalendar";
import { PlanPanel } from "@/components/shared/PlanPanel";
import { GlassPill, RoundButton } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { fetchTeachers } from "@/lib/api/portal";
import { computeCalendarEventsForDay, type CalendarTimelineItem } from "@/lib/domain/calendar";
import { localDate } from "@/lib/domain/personal-calendar";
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
  validDate,
  weekLabel,
  weekStart,
} from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function CalendarView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [teacherOptions, setTeacherOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [teacherLoadError, setTeacherLoadError] = useState(false);
  const {
    lang,
    authMode,
    ssoUser,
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
    groupOptions,
    groupsState,
    selectGroup,
    openDialog,
    scheduleLoading,
    scheduleError,
    retrySchedule,
  } = usePortal();

  const live = authMode === "live" && ssoUser !== null;
  const requestedTeacher = searchParams.get("teacher");
  const calendarMode = live && requestedTeacher ? "teacher" : "group";
  const selectedTeacher = calendarMode === "teacher" ? requestedTeacher ?? "" : "";
  const today = live ? localDate(new Date()) : TODAY;
  const initializedAccount = useRef<string | null>(null);
  useEffect(() => {
    if (!live) return;
    const request = new AbortController();
    fetchTeachers(lang, request.signal)
      .then(items => {
        setTeacherOptions(items.map(item => ({ id: item.id, name: item.displayName })));
        setTeacherLoadError(false);
      })
      .catch(() => {
        if (!request.signal.aborted) setTeacherLoadError(true);
      });
    return () => request.abort();
  }, [live, lang]);
  useEffect(() => {
    if (!live || !ssoUser || initializedAccount.current === ssoUser.id) return;
    initializedAccount.current = ssoUser.id;
    const requested = new URLSearchParams(window.location.search).get("date");
    if (requested && validDate(requested)) {
      selectDay(requested);
      setView("day");
    } else if (day === TODAY && today !== TODAY) {
      selectDay(today);
    }
  }, [live, ssoUser, day, today, selectDay, setView]);

  const title =
    view === "year"
      ? day.slice(0, 4)
      : view === "day"
        ? `${dateLabel(day, lang)} ${day.slice(0, 4)}`
        : monthTitle(day, lang);
  const activeTeacherName = teacherOptions.find(item => item.id === selectedTeacher)?.name;

  const subtitle =
    view === "week"
      ? weekLabel(day, lang)
      : view === "day"
        ? capitalize(formatDay(day, lang, { weekday: "long" }))
        : "";

  const isWeek = view === "week";
  const wStart = weekStart(day);
  const weekDays = Array.from({ length: 7 }, (_, idx) => addDays(wStart, idx));
  const columns = isWeek ? weekDays : [day];

  const handleSelectDay = (nextDay: string, nextView?: typeof view) => {
    if (live) {
      const url = new URL(window.location.href);
      if (url.searchParams.has("date")) {
        url.searchParams.delete("date");
        window.history.replaceState(window.history.state, "", url);
      }
    }
    selectDay(nextDay);
    if (nextView) setView(nextView);
  };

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
    const roomText =
      item.action === "lesson"
        ? item.room ?? tr(lang, "Онлайн", "Online")
        : item.room || "";
    const statusLabel =
      item.status === "cancelled"
        ? tr(lang, "Отмена", "Cancelled")
        : item.status === "moved"
          ? tr(lang, "Перенос", "Moved")
          : ongoing
            ? tr(lang, "Идёт сейчас", "In progress")
            : "";
    const metaParts = [roomText, statusLabel].filter(Boolean).join(" · ");
    const ariaName = `${word(lang, KIND_LABELS[item.kind])} · ${item.title} · ${time}${
      metaParts ? ` · ${metaParts}` : ""
    }`;

    if (agenda) {
      return (
        <button
          key={`${item.id}-${item.start}`}
          type="button"
          onClick={() => handleEventClick(item)}
          aria-label={ariaName}
          className={`cal-agenda-card kind-${item.kind} ${
            item.kind === "planned" ? "is-planned" : ""
          } ${item.room === null && item.action === "lesson" ? "is-online" : ""} my-1 flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left cursor-pointer ${
            item.status === "cancelled" ? "opacity-65 line-through" : ""
          }`}
        >
          <time className="tabular-num whitespace-nowrap text-[12px] text-[var(--kind-ink)]">
            {time}
          </time>
          <span className="min-w-0 flex-1 wrap-anywhere">
            <strong className="block text-[13px] font-semibold text-ink">
              {item.title}
              {statusLabel ? ` · ${statusLabel}` : ""}
            </strong>
            {roomText && <small className="block text-[12px] text-ink-muted">{roomText}</small>}
          </span>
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
        } ${item.room === null && item.action === "lesson" ? "is-online" : ""} ${
          item.status === "moved" ? "is-moved" : ""
        } ${
          item.status === "cancelled" ? "is-cancelled" : ""
        } flex flex-col justify-center gap-0.5 overflow-hidden rounded-[8px] px-1.5 py-1 text-left cursor-pointer hover:ring-1 hover:ring-[var(--kind-line)] hover:shadow-glass hover:-translate-y-px transition-all duration-150`}
      >
        <strong
          className={`line-clamp-2 text-[11px] xl:text-[12px] font-semibold leading-tight ${
            item.status === "cancelled" ? "line-through" : ""
          }`}
        >
          {isWeek ? (COMPACT_TITLES[item.title] ?? item.title) : item.title}
        </strong>
        <small className="tabular-num truncate text-[10px] xl:text-[11px] leading-none text-[var(--kind-ink)]">
          {time}
          {metaParts
            ? ` · ${metaParts}`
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

  const hasVisibleItems = columns.some(
    (colDay) =>
      computeCalendarEventsForDay({
        day: colDay,
        lessons,
        events,
        retakes,
        placed,
        group,
      }).length > 0,
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title={title}
        subtitle={calendarMode === "teacher" ? [activeTeacherName, subtitle].filter(Boolean).join(" · ") || undefined : subtitle || undefined}
        actions={
          <GlassPill onClick={() => openDialog("personal-event")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr(lang, "Добавить событие", "Add event")}
          </GlassPill>
        }
      />

      <MeetingNoticeBanner />
      <div className="overview-reveal grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(245px,28.5%)] gap-4 items-start">
        <InteractiveCard
          as="section"
          rim
          tilt={false}
          accent="teal"
          padded={false}
          className="p-[15px] pb-3"
          aria-label={tr(lang, "Календарь", "Calendar")}
        >
          <div className="mb-3 grid grid-cols-1 sm:grid-cols-2 md:flex md:flex-wrap items-end gap-3 border-b border-hairline pb-3 px-0.5">
            {(!live || calendarMode === "group") && (
            <div className="grid min-w-0 gap-1">
              <label
                htmlFor="schedule-group-select"
                className="text-[12px] font-medium text-ink-secondary"
              >
                {tr(lang, "Группа", "Group")}
              </label>
              <select
                id="schedule-group-select"
                value={group}
                disabled={groupsState.status === "loading" || groupOptions.length === 0}
                onChange={(e) => {
                  void selectGroup(e.target.value);
                }}
                className="glass-inset min-h-[38px] w-full min-w-0 md:min-w-[180px] rounded-[12px] px-3 py-1.5 text-[14px] text-ink"
              >
                {groupOptions.length === 0 ? (
                  <option value="">
                    {groupsState.status === "loading"
                      ? tr(lang, "Загрузка групп…", "Loading groups…")
                      : tr(lang, "Нет доступных групп", "No groups available")}
                  </option>
                ) : (
                  groupOptions.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            )}

            <div className="grid min-w-0 gap-1">
              <label
                htmlFor="schedule-date-input"
                className="text-[12px] font-medium text-ink-secondary"
              >
                {tr(lang, "Дата", "Date")}
              </label>
              <input
                id="schedule-date-input"
                type="date"
                value={day}
                onChange={(e) => {
                  const next = e.target.value;
                  if (validDate(next)) {
                    handleSelectDay(next, view !== "day" ? "day" : undefined);
                  }
                }}
                className="glass-inset min-h-[38px] w-full min-w-0 md:w-auto rounded-[12px] px-3 py-1.5 text-[14px] text-ink tabular-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-2">
              <RoundButton
                aria-label={tr(lang, "Предыдущий период", "Previous period")}
                onClick={() => movePeriod(-1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </RoundButton>
              <GlassPill onClick={() => handleSelectDay(today)}>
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
              options={(Object.keys(CALENDAR_VIEWS) as Array<keyof typeof CALENDAR_VIEWS>)
                .filter(key => !(live && calendarMode === "teacher") || key === "day" || key === "week")
                .map(key => ({
                  value: key,
                  label: word(lang, CALENDAR_VIEWS[key]),
                }))}
            />
          </div>

          {(view === "day" || view === "week") && (
            <div
              role="group"
              aria-label={tr(lang, "Быстрый выбор дня недели", "Quick weekday selector")}
              className="mt-3 grid grid-cols-7 gap-1 rounded-[16px] border border-hairline bg-inset/60 p-1"
            >
              {weekDays.map((wd) => {
                const isSelected = wd === day;
                const isToday = wd === today;
                const hasItems =
                  !live &&
                  computeCalendarEventsForDay({
                    day: wd,
                    lessons,
                    events,
                    retakes,
                    placed,
                    group,
                  }).length > 0;
                return (
                  <button
                    key={wd}
                    type="button"
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    aria-label={formatDay(wd, lang, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                    onClick={() => handleSelectDay(wd)}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-[12px] py-1.5 text-center transition-all duration-150 cursor-pointer ${
                      isSelected
                        ? "bg-accent-cta text-accent-cta-ink shadow-cta"
                        : isToday
                          ? "bg-accent-soft/75 text-accent-text ring-1 ring-inset ring-accent"
                          : "text-ink-secondary hover:bg-selected/55 hover:text-ink"
                    }`}
                  >
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.02em] opacity-85">
                      {capitalize(formatDay(wd, lang, { weekday: "short" })).replace(/\.$/, "")}
                    </span>
                    <span className="tabular-num text-[13.5px] font-bold leading-none">
                      {dayNum(wd)}
                    </span>
                    <span className="flex h-1 items-center justify-center" aria-hidden="true">
                      {hasItems && (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? "bg-accent-cta-ink/90" : "bg-accent"
                          }`}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {live && calendarMode === "teacher" && selectedTeacher && (view === "day" || view === "week") ? (
            <LiveTeacherAgenda
              key={`${ssoUser?.id}:${selectedTeacher}`}
              teacherId={selectedTeacher}
              day={day}
              week={view === "week"}
              today={today}
              onSelectDay={(d) => handleSelectDay(d, "day")}
            />
          ) : live && calendarMode === "teacher" && teacherLoadError ? (
            <p role="alert" className="p-4 text-danger">{tr(lang, "Не удалось загрузить список преподавателей.", "Could not load instructor schedules.")}</p>
          ) : live && calendarMode === "teacher" && !selectedTeacher ? (
            <p role="status" className="p-4 text-ink-muted">{tr(lang, "В расписании не найдены преподаватели.", "No instructors were found in the schedule.")}</p>
          ) : live && ssoUser && (view === "day" || view === "week") ? (
            <LiveCalendarAgenda
              key={ssoUser.id}
              account={ssoUser.id}
              day={day}
              week={view === "week"}
              groupId={groupOptions.find((option) => option.id === group)?.name ?? group}
              teachers={teacherOptions}
              today={today}
              onSelectDay={(d) => handleSelectDay(d, "day")}
            />
          ) : !live && scheduleLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 glass-inset flex min-h-[180px] items-center justify-center gap-2.5 rounded-[14px] p-6 text-[14px] text-ink-secondary"
            >
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              <span>{tr(lang, "Загрузка расписания…", "Loading schedule…")}</span>
            </div>
          ) : !live && scheduleError ? (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 glass-inset flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger-border p-4"
            >
              <div className="grid gap-1">
                <p className="text-[13px] font-medium text-danger">{scheduleError.message}</p>
                {scheduleError.requestId && (
                  <code className="font-mono text-[11px] text-ink-muted">
                    {scheduleError.requestId}
                  </code>
                )}
              </div>
              <GlassPill onClick={retrySchedule}>{tr(lang, "Повторить", "Retry")}</GlassPill>
            </div>
          ) : view === "year" ? (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Array.from({ length: 12 }, (_, idx) => {
                const mDay = addMonths(`${day.slice(0, 4)}-01-01`, idx);
                const monthKey = mDay.slice(0, 7);
                const isSelectedMonth = monthKey === day.slice(0, 7);
                const isCurrentMonth = monthKey === today.slice(0, 7);
                return (
                  <button
                    key={mDay}
                    type="button"
                    aria-pressed={isSelectedMonth}
                    onClick={() => handleSelectDay(mDay, "month")}
                    className={`min-h-[65px] rounded-[12px] border p-2 text-center font-medium transition-colors cursor-pointer ${
                      isSelectedMonth
                        ? "border-accent/40 bg-selected font-bold text-accent-text"
                        : isCurrentMonth
                          ? "border-accent/40 bg-accent-soft/65 font-semibold text-accent-text"
                          : "border-hairline text-ink hover:bg-selected/60"
                    }`}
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
              onSelectDay={(d) => handleSelectDay(d, "day")}
            />
          ) : (
            <>
              <div className={`mt-3.5 ${isWeek ? "hidden md:block overflow-x-auto" : ""}`}>
                <div
                  style={
                    {
                      "--hour-height": "39px",
                      "--columns": columns.length,
                    } as React.CSSProperties
                  }
                  className={isWeek ? "min-w-[660px]" : ""}
                >
                <div
                  style={{
                    gridTemplateColumns: `39px repeat(${columns.length}, minmax(0, 1fr))`,
                  }}
                  className="grid border-b border-hairline"
                >
                  <span className="self-end pb-2 text-[10px] text-ink-muted">UTC+3</span>
                  {columns.map((colDay, colIdx) => {
                    const isToday = colDay === today;
                    const isSelected = colDay === day;
                    const isWeekend = isWeek && colIdx >= 5;
                    return (
                      <button
                        key={colDay}
                        type="button"
                        aria-label={dateLabel(colDay, lang)}
                        aria-current={isToday ? "date" : undefined}
                        onClick={() => handleSelectDay(colDay, "day")}
                        className={`grid min-h-[55px] content-center justify-items-center gap-0.5 rounded-t-[12px] text-[11px] font-semibold cursor-pointer ${
                          isSelected
                            ? "bg-selected/60 text-ink"
                            : isToday
                              ? "bg-selected/35 text-ink"
                              : isWeekend
                                ? "bg-inset/50 text-ink-muted"
                                : "text-ink-muted"
                        }`}
                      >
                        <span>
                          {capitalize(
                            formatDay(colDay, lang, { weekday: isWeek ? "short" : "long" }),
                          ).replace(/\.$/, "")}
                        </span>
                        <b
                          className={`tabular-num grid h-7 w-7 place-items-center rounded-full text-[14px] ${
                            isToday ? "bg-accent-cta text-accent-cta-ink" : "text-ink"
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
                    gridTemplateColumns: `39px repeat(${columns.length}, minmax(0, 1fr))`,
                  }}
                  className="grid"
                >
                  <div className="cal-scale relative" aria-hidden="true">
                    {Array.from({ length: 12 }, (_, idx) => (
                      <span
                        key={idx}
                        style={{ "--tick": idx } as React.CSSProperties}
                        className="cal-tick tabular-num absolute left-0 translate-y-[3px] text-[10px] text-ink-muted"
                      >
                        {clock(480 + idx * 60)}
                      </span>
                    ))}
                  </div>

                  {columns.map((colDay, colIdx) => {
                    const dayItems = computeCalendarEventsForDay({
                      day: colDay,
                      lessons,
                      events,
                      retakes,
                      placed,
                      group,
                    });
                    const isToday = colDay === today;
                    const isWeekend = isWeek && colIdx >= 5;
                    return (
                      <div
                        key={colDay}
                        aria-label={dateLabel(colDay, lang)}
                        className={`cal-track relative border-l border-hairline last:border-r ${
                          isToday ? "bg-selected/35" : isWeekend ? "bg-inset/35" : ""
                        }`}
                      >
                        {dayItems.map((item) => renderEventButton(item, false))}
                        {isToday && (
                          <div
                            aria-hidden="true"
                            style={{ "--start": 6.933 } as React.CSSProperties}
                            className="cal-now-line pointer-events-none absolute inset-x-0 z-10 h-px"
                          >
                            <span className="tabular-num absolute left-1 bottom-0.5 rounded bg-glass px-1 text-[10px] font-semibold text-danger">
                              {DEMO_NOW_CLOCK}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                </div>
              </div>

              {isWeek && (
                <div className="mt-2 md:hidden grid divide-y divide-hairline">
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

              {!hasVisibleItems && (
                <div role="status" className="mt-3">
                  <StateBlock
                    variant="empty"
                    message={
                      isWeek
                        ? tr(lang, "На выбранную неделю занятий нет", "No classes scheduled for this week")
                        : tr(lang, "На выбранный день занятий нет", "No classes scheduled for this day")
                    }
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3.5 px-0.5 pt-2.5 text-[12px] text-ink-muted">
                {legendKinds.map((kind) => (
                  <span key={kind} className={`kind-${kind} inline-flex items-center gap-1.5`}>
                    <span className="cal-swatch inline-block h-2.5 w-2.5 rounded-full" aria-hidden="true" />
                    {word(lang, KIND_LABELS[kind])}
                  </span>
                ))}
                <span className="kind-online inline-flex items-center gap-1.5">
                  <span className="cal-swatch inline-block h-2.5 w-2.5 rounded-full" aria-hidden="true" />
                  {tr(lang, "Онлайн", "Online")}
                </span>
              </div>
            </>
          )}
        </InteractiveCard>

        <div className="overview-reveal overview-reveal-secondary grid gap-3.5 md:grid-cols-2 lg:grid-cols-1 items-start">
          {live ? (
            <InteractiveCard rim dotGrid tilt={false} accent="violet" className="grid gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <Link className="text-[14px] font-semibold text-ink hover:text-accent-text transition-colors" href="/planner">
                  {tr(lang, "Распределение нагрузки", "Workload planning")}
                </Link>
              </div>
            </InteractiveCard>
          ) : (
            <PlanPanel />
          )}
          {authMode === "live" && ssoUser && <IntegrationDayEvents key={ssoUser.id} day={day} lang={lang} />}
          <InteractiveCard as="section" rim dotGrid tilt={false} accent="blue" aria-label={tr(lang, "Выбрать дату", "Select date")}>
            <div className="mb-2 flex items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="text-[13px] font-semibold text-ink">
                {tr(lang, "Навигация по датам", "Date picker")}
              </span>
            </div>
            <MiniCalendar
              highlightWeek={view === "week"}
              onGoToday={() => handleSelectDay(today)}
              onSelectDay={(d) => {
                handleSelectDay(d, view === "month" || view === "year" ? "day" : undefined);
              }}
            />
          </InteractiveCard>
        </div>
      </div>
    </div>
  );
}
