"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { ClassroomReservationButton } from "@/components/shared/ClassroomReservationButton";
import { useEffect, useState } from "react";
import { TeachingLessonCard } from "@/components/shared/TeachingLessonCard";
import { GlassPill, RoundButton } from "@/components/ui/Buttons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PortalApiError } from "@/lib/api/client";
import { readTeachingCalendar, type TeachingLesson } from "@/lib/api/teaching";
import { openAuth } from "@/lib/auth-navigation";
import { localDate, localInstant } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateLabel, weekStart } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

type CalendarLoad = { key: string } & (
  | { status: "ready"; items: TeachingLesson[] }
  | { status: "error"; code: string }
);

export function TeachingCalendarView() {
  const { lang, ssoUser } = usePortal();
  const [day, setDay] = useState(() => localDate(new Date()));
  const [view, setView] = useState<"week" | "day">("week");
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<CalendarLoad | null>(null);
  const account = ssoUser?.role === "teacher" ? ssoUser.id : null;
  const week = view === "week";
  const span = week ? 7 : 1;
  const first = week ? weekStart(day) : day;
  const end = addDays(first, span);
  const key = `${account}:${first}:${end}:${attempt}`;

  useEffect(() => {
    if (!account) return;
    const request = new AbortController();
    void readTeachingCalendar(localInstant(first), localInstant(end), lang, request.signal)
      .then(({ items }) => {
        if (!request.signal.aborted) setLoad({ key, status: "ready", items });
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted) setLoad({ key, status: "error", code: error instanceof PortalApiError ? error.code : "unavailable" });
      });
    return () => request.abort();
  }, [account, key, first, end, lang]);

  const refresh = () => setAttempt(current => current + 1);
  const ready = load?.key === key ? load : null;
  const days = Array.from({ length: span }, (_, index) => addDays(first, index));
  const today = localDate(new Date());
  const sessionError = ready?.status === "error" && ready.code === "unauthorized";

  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <p className="text-sm font-medium text-ink-muted">{ssoUser?.displayName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{tr(lang, "Мои занятия", "My classes")}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <ClassroomReservationButton />
          <a href="/calls" className="btn-glass-pill">
            <Phone className="size-4" aria-hidden="true" />
            {tr(lang, "Звонки", "Calls")}
          </a>
        </div>
      </header>
      <section className="glass-panel grid gap-5 rounded-2xl p-4 sm:p-5" aria-label={tr(lang, "Расписание преподавателя", "Teaching schedule")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <RoundButton onClick={() => setDay(addDays(first, -span))} aria-label={week ? tr(lang, "Предыдущая неделя", "Previous week") : tr(lang, "Предыдущий день", "Previous day")}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </RoundButton>
            <GlassPill onClick={() => setDay(today)}>{tr(lang, "Сегодня", "Today")}</GlassPill>
            <RoundButton onClick={() => setDay(end)} aria-label={week ? tr(lang, "Следующая неделя", "Next week") : tr(lang, "Следующий день", "Next day")}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </RoundButton>
          </div>
          <SegmentedControl<"week" | "day">
            ariaLabel={tr(lang, "Вид расписания", "Schedule view")}
            layoutId="teaching-calendar-view"
            options={[
              { value: "week", label: tr(lang, "Неделя", "Week") },
              { value: "day", label: tr(lang, "День", "Day") },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
          <CalendarDays className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
          {week ? `${dateLabel(first, lang)} – ${dateLabel(addDays(end, -1), lang)}` : dateLabel(day, lang)}
        </h2>
        {!ready && <p role="status">{tr(lang, "Загрузка расписания…", "Loading schedule…")}</p>}
        {ready?.status === "error" && <div className="grid justify-items-start gap-2">
          <p role="alert" className="text-danger">
            {sessionError ? tr(lang, "Войдите снова.", "Sign in again.") : tr(lang, "Не удалось загрузить расписание.", "Could not load the schedule.")}
          </p>
          {sessionError
            ? <GlassPill onClick={() => openAuth()}>{tr(lang, "Войти", "Sign in")}</GlassPill>
            : <GlassPill onClick={refresh}>{tr(lang, "Повторить", "Retry")}</GlassPill>}
        </div>}
        {ready?.status === "ready" && (ready.items.length ? (
          <div className="grid gap-4">
            {days.map(date => {
              const start = Date.parse(localInstant(date));
              const finish = Date.parse(localInstant(addDays(date, 1)));
              const items = ready.items.filter(item => Date.parse(item.startsAt) < finish && Date.parse(item.endsAt) > start);
              return <section key={date} className="grid gap-2 border-t border-hairline pt-3">
                <h3 className="text-sm font-semibold">{dateLabel(date, lang)}</h3>
                {items.length ? items.map(item => (
                  <TeachingLessonCard key={`${account}:${item.id}`} lesson={item} lang={lang} onRefresh={refresh} />
                )) : <p className="text-sm text-ink-muted">{tr(lang, "Занятий нет", "No classes")}</p>}
              </section>;
            })}
          </div>
        ) : <p role="status" className="text-ink-muted">{tr(lang, "На выбранные даты занятий нет.", "No classes on the selected dates.")}</p>)}
      </section>
    </div>
  );
}
