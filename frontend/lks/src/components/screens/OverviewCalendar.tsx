"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { StateBlock } from "@/components/ui/StateBlock";
import { computeCalendarEventsForDay } from "@/lib/domain/calendar";
import { localDate } from "@/lib/domain/personal-calendar";
import { TODAY } from "@/lib/domain/demo-data";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { addDays, capitalize, clock, formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function OverviewCalendar() {
  const {
    lang, authMode, ssoUser, day, selectDay, setView, lessons, events, retakes, placed, group,
    scheduleLoading, scheduleError, retrySchedule, openDialog,
  } = usePortal();
  const today = authMode === "live" && ssoUser ? localDate(new Date()) : TODAY;
  const dayItems = computeCalendarEventsForDay({ day, lessons, events, retakes, placed, group });

  return (
    <InteractiveCard
      as="section"
      aria-labelledby="overview-calendar"
      rim
      dotGrid
      tilt={false}
      accent="teal"
      className="flex flex-col gap-3 bg-linear-to-br from-glass-strong to-[var(--tint-teal)]/45"
    >
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
          <CalendarDays className="size-[18px]" aria-hidden="true" />
        </span>
        <h2 id="overview-calendar" className="text-[19px] font-bold tracking-tight text-ink">
          {tr(lang, "Календарь", "Calendar")}
        </h2>
      </div>

      <div className="glass-inset flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl p-1.5">
        <time dateTime={day} aria-live="polite" className="px-1.5 text-[13px] font-semibold text-ink">
          {capitalize(formatDay(day, lang, { weekday: "long", day: "numeric", month: "long" }))}
        </time>
        <div className="flex items-center gap-0.5">
          <RoundButton ghost aria-label={tr(lang, "Предыдущий день", "Previous day")} onClick={() => selectDay(addDays(day, -1))}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </RoundButton>
          <button type="button" className="btn-glass-pill !min-h-[34px] !px-3 !text-[12px]" onClick={() => selectDay(today)}>
            {tr(lang, "Сегодня", "Today")}
          </button>
          <RoundButton ghost aria-label={tr(lang, "Следующий день", "Next day")} onClick={() => selectDay(addDays(day, 1))}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </RoundButton>
        </div>
      </div>

      {scheduleLoading ? (
        <StateBlock variant="loading" message={tr(lang, "Загрузка расписания…", "Loading schedule…")} />
      ) : scheduleError ? (
        <StateBlock
          variant="error"
          message={scheduleError.message}
          requestId={scheduleError.requestId}
          retryLabel={tr(lang, "Повторить", "Retry")}
          onRetry={retrySchedule}
        />
      ) : dayItems.length ? (
        <ul key={day} className="overview-reveal grid max-h-64 gap-1.5 overflow-y-auto p-0.5">
          {dayItems.map((item) => {
            const { action, id } = item;
            const time = `${clock(item.start)}–${clock(item.end)}`;
            const kind = word(lang, KIND_LABELS[item.kind]);
            const place = item.room === null ? tr(lang, "Онлайн", "Online") : item.room;
            const status = item.status === "cancelled"
              ? tr(lang, "Отменено", "Cancelled")
              : item.status === "moved" ? tr(lang, "Перенесено", "Moved") : null;
            const meta = [kind, place, status].filter(Boolean).join(" · ");
            const className = `cal-agenda-card kind-${item.kind} ${
              item.room === null && action === "lesson" ? "is-online" : ""
            } grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-ink transition-shadow hover:ring-1 hover:ring-[var(--kind-line)] cursor-pointer`;
            const content = (
              <>
                <span className="tabular-num whitespace-nowrap text-[11px] font-semibold text-[var(--kind-ink)]">{time}</span>
                <span className="min-w-0">
                  <strong className="block wrap-anywhere text-[13px] font-semibold leading-tight">{item.title}</strong>
                  <small className="block text-[11px] text-ink-muted">{meta}</small>
                </span>
              </>
            );
            return (
              <li key={`${action}-${id}-${item.start}`}>
                {action === "lesson" ? (
                  <Link href={`/lesson/${encodeURIComponent(id)}`} className={className}>{content}</Link>
                ) : (
                  <button type="button" className={className} onClick={() => openDialog(action, id)}>
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <StateBlock key={day} variant="empty" className="overview-reveal" message={tr(lang, "На выбранный день событий нет", "No events scheduled for this day")} />
      )}

      <Link
        href="/calendar"
        onClick={() => setView("day")}
        className="group mt-auto inline-flex min-h-[36px] items-center gap-1.5 self-start rounded-md text-[13px] font-semibold text-accent-text"
      >
        {tr(lang, "Открыть календарь", "Open calendar")}
        <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
      </Link>
    </InteractiveCard>
  );
}
