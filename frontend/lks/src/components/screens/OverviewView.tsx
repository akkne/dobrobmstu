"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CalendarDays, ChevronRight, Loader2, Notebook, Search, Sparkles, Ticket, Users } from "lucide-react";
import { LessonRow } from "@/components/shared/LessonRow";
import { MiniCalendar } from "@/components/shared/MiniCalendar";
import { Chip } from "@/components/ui/Badges";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { AccentLinkButton, GlassPill } from "@/components/ui/Buttons";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { TODAY } from "@/lib/domain/demo-data";
import { tr, word } from "@/lib/i18n/dictionaries";
import { addDays, capitalize, clock, dateLabel, dateShort, dayNum, formatDay, weekLabel, weekStart } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function OverviewView() {
  const router = useRouter();
  const {
    lang,
    displayName,
    day,
    selectDay,
    setView,
    overviewView,
    setOverviewView,
    lessons,
    scheduleLoading,
    scheduleError,
    retrySchedule,
    plan,
    groupPosts,
    group,
    contacts,
    setSelectedContactId,
    openDialog,
    effectiveRole,
    bookings,
    tickets,
  } = usePortal();

  const [contactQuery, setContactQuery] = useState("");

  const todayLessons = lessons
    .filter((item) => item.day === TODAY)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
  const upcomingPlanSlots = (() => {
    const picked: typeof plan.slots = [];
    for (const slot of plan.slots) {
      if (picked.some((p) => p.task.id === slot.task.id)) continue;
      picked.push(slot);
      if (picked.length === 3) break;
    }
    return picked;
  })();

  const postsForGroup = groupPosts.filter((p) => p.group === group).slice(0, 2);
  const unreadCount = contacts.filter((c) => c.unread).length;

  const needle = contactQuery.trim().toLowerCase();
  const filteredContacts = contacts.filter((c) =>
    [word(lang, c.name), word(lang, c.preview), ...c.messages.map((m) => word(lang, m.text))].some(
      (txt) => txt.toLowerCase().includes(needle),
    ),
  );

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3.5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink wrap-anywhere">
            {tr(lang, `Привет, ${displayName}!`, `Hi, ${displayName}!`)}
          </h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            {capitalize(formatDay(TODAY, lang, { weekday: "long", day: "numeric", month: "long" }))}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link href="/lead" className="btn-glass-pill">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Режим старосты", "Group representative")}</span>
          </Link>
          <Link href="/notes" className="btn-glass-pill">
            <Notebook className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Заметки", "Notes")}</span>
          </Link>
        </div>
      </div>

      {(effectiveRole === "teacher" || effectiveRole === "admin") && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link href="/rooms" className="block">
            <GlassPanel className="flex items-center justify-between gap-3 py-3.5">
              <div className="flex items-center gap-2.5">
                <Building2 className="h-5 w-5 text-accent" aria-hidden="true" />
                <div>
                  <strong className="block text-[14px] text-ink">
                    {tr(lang, "Подбор аудиторий", "Find a room")}
                  </strong>
                  <span className="text-[12px] text-ink-muted">
                    {tr(lang, "Свободные интервалы", "Available slots")}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </GlassPanel>
          </Link>
          <Link href="/requests" className="block">
            <GlassPanel className="flex items-center justify-between gap-3 py-3.5">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="h-5 w-5 text-accent" aria-hidden="true" />
                <div>
                  <strong className="block text-[14px] text-ink">
                    {tr(lang, "Заявки на аудитории", "Room requests")}
                  </strong>
                  <span className="tabular-num text-[12px] text-ink-muted">
                    {bookings.filter((b) => b.status === "pending").length}{" "}
                    {tr(lang, "на рассмотрении", "pending")}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </GlassPanel>
          </Link>
          <Link href="/tickets" className="block">
            <GlassPanel className="flex items-center justify-between gap-3 py-3.5">
              <div className="flex items-center gap-2.5">
                <Ticket className="h-5 w-5 text-accent" aria-hidden="true" />
                <div>
                  <strong className="block text-[14px] text-ink">
                    {tr(lang, "Обращения в службы", "Support tickets")}
                  </strong>
                  <span className="tabular-num text-[12px] text-ink-muted">
                    {tickets.length} {tr(lang, "всего", "total")}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </GlassPanel>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.28fr)_minmax(0,1.04fr)] gap-4 items-start">
        {/* Left column: Mini Calendar */}
        <GlassPanel className="grid gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Календарь", "Calendar")}
            </h2>
            <SegmentedControl
              layoutId="overview-cal-switch"
              ariaLabel={tr(lang, "Вид мини-календаря", "Mini calendar view")}
              value={overviewView}
              onChange={setOverviewView}
              compact
              options={[
                { value: "week", label: tr(lang, "Неделя", "Week") },
                { value: "month", label: tr(lang, "Месяц", "Month") },
              ]}
            />
          </div>

          {overviewView === "month" ? (
            <MiniCalendar
              onSelectDay={(d) => {
                selectDay(d);
                setView("day");
                router.push("/calendar");
              }}
            />
          ) : (
            <div className="grid gap-2">
              <h3 className="text-[15px] font-semibold text-ink">{weekLabel(day, lang)}</h3>
              <div className="grid grid-cols-7 gap-0.5 text-center">
                {weekDays.map((wd) => (
                  <button
                    key={wd}
                    type="button"
                    aria-pressed={wd === day}
                    aria-label={dateLabel(wd, lang)}
                    onClick={() => {
                      selectDay(wd);
                      setView("day");
                      router.push("/calendar");
                    }}
                    className={`grid place-items-center gap-0.5 rounded-[10px] py-1.5 text-[13px] tabular-num cursor-pointer transition-colors ${
                      wd === day
                        ? "bg-selected font-bold text-accent-text"
                        : "hover:bg-selected/50"
                    }`}
                  >
                    <span className="text-[11px] font-semibold text-ink-muted">
                      {capitalize(formatDay(wd, lang, { weekday: "short" })).replace(/\.$/, "")}
                    </span>
                    <b className="font-semibold">{dayNum(wd)}</b>
                  </button>
                ))}
              </div>
            </div>
          )}
        </GlassPanel>

        {/* Center column: Upcoming classes + AI Plan Tasks + Group announcements */}
        <div className="grid gap-4 min-w-0">
          <GlassPanel aria-labelledby="burmalstu-overview-classes" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="burmalstu-overview-classes" className="text-[19px] font-bold tracking-tight text-ink">
                {tr(lang, "Ближайшие занятия", "Upcoming classes")}
              </h2>
              <Link
                href="/calendar"
                className="inline-flex min-h-[33px] items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80"
              >
                <span>{tr(lang, "Календарь", "Calendar")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {scheduleLoading ? (
              <div role="status" aria-live="polite" className="flex items-center gap-2 text-[13px] text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                <span>{tr(lang, "Загрузка расписания…", "Loading schedule…")}</span>
              </div>
            ) : scheduleError ? (
              <div role="alert" className="glass-inset grid gap-2 rounded-[14px] p-3">
                <p className="text-[13px] text-danger">{scheduleError.message}</p>
                {scheduleError.requestId && (
                  <code className="font-mono text-[11px] text-ink-muted">
                    {scheduleError.requestId}
                  </code>
                )}
                <div>
                  <GlassPill onClick={retrySchedule}>
                    {tr(lang, "Повторить", "Retry")}
                  </GlassPill>
                </div>
              </div>
            ) : todayLessons.length > 0 ? (
              <div className="grid divide-y divide-hairline">
                {todayLessons.map((item) => (
                  <LessonRow key={item.id} lesson={item} />
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-ink-muted">
                {tr(lang, "На выбранный день занятий нет", "No classes scheduled for this day")}
              </p>
            )}
          </GlassPanel>

          <GlassPanel aria-labelledby="burmalstu-overview-plan" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-[18px] w-[18px] text-accent shrink-0" aria-hidden="true" />
                <h2 id="burmalstu-overview-plan" className="text-[19px] font-bold tracking-tight text-ink">
                  {tr(lang, "Задачи из AI-плана", "Tasks from the AI plan")}
                </h2>
              </div>
              <Link
                href="/study"
                className="inline-flex min-h-[33px] items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80"
              >
                <span>{tr(lang, "Все задачи", "All tasks")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {upcomingPlanSlots.length > 0 ? (
              <div className="grid border-t border-hairline">
                {upcomingPlanSlots.map((slot, idx) => (
                  <button
                    key={`${slot.task.id}-${idx}`}
                    type="button"
                    onClick={() => openDialog("plan-task", slot.task.id)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 border-b border-hairline px-0.5 py-2.5 text-left transition-colors hover:bg-inset cursor-pointer"
                  >
                    <span>
                      <span className="tabular-num mb-0.5 block text-[11px] text-ink-muted">
                        {dateShort(slot.day, lang)} · {clock(slot.start)}–{clock(slot.end)}
                      </span>
                      <strong className="block font-semibold text-ink wrap-anywhere">
                        {slot.task.title}
                      </strong>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-ink-muted">
                {plan.missed.length > 0
                  ? tr(lang, "До дедлайнов нет свободных окон", "No free slots before the deadlines")
                  : tr(lang, "Все задачи выполнены", "All tasks are complete")}
              </p>
            )}
          </GlassPanel>

          {postsForGroup.length > 0 && (
            <GlassPanel className="grid gap-2">
              <h2 className="text-[19px] font-bold tracking-tight text-ink">
                {tr(lang, "Объявления группы", "Group announcements")}
              </h2>
              <div className="grid divide-y divide-hairline">
                {postsForGroup.map((post, idx) => (
                  <p key={post.id ?? idx} className="py-2 text-ink wrap-anywhere">
                    {post.title}
                  </p>
                ))}
              </div>
            </GlassPanel>
          )}
        </div>

        {/* Right column: Inbox */}
        <GlassPanel className="md:col-span-2 lg:col-span-1 grid gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Входящие", "Inbox")}
            </h2>
            <Chip>{unreadCount}</Chip>
          </div>

          <label className="glass-inset flex items-center gap-2 rounded-[16px] px-3 py-2">
            <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={contactQuery}
              onChange={(e) => setContactQuery(e.target.value)}
              placeholder={tr(lang, "Поиск сообщений", "Search messages")}
              aria-label={tr(lang, "Поиск сообщений", "Search messages")}
              className="w-full min-w-0 rounded-md bg-transparent"
            />
          </label>

          <div className="grid divide-y divide-hairline">
            {filteredContacts.length > 0 ? (
              filteredContacts.map((item) => {
                const last = item.messages.at(-1);
                const preview = last?.preview ?? word(lang, item.preview);
                const timeText = last?.preview ? last.time : word(lang, item.time);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`${word(lang, item.name)}${
                      item.unread ? tr(lang, ", непрочитанные сообщения", ", unread messages") : ""
                    }`}
                    onClick={() => {
                      setSelectedContactId(item.id);
                      router.push(`/messages?id=${encodeURIComponent(item.id)}`);
                    }}
                    className="flex min-h-[49px] w-full items-center gap-2.5 px-1.5 py-2.5 text-left transition-colors hover:bg-inset rounded-[12px] cursor-pointer"
                  >
                    <span className="relative shrink-0">
                      <span className="grid h-[33px] w-[33px] place-items-center rounded-full bg-selected text-[11px] font-bold text-accent-text">
                        {word(lang, item.initials)}
                      </span>
                      {item.unread && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0 bottom-0 h-1.5 w-1.5 rounded-full bg-accent"
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate font-semibold text-ink">
                        {word(lang, item.name)}
                      </strong>
                      <small className="block truncate text-[13px] text-ink-muted">{preview}</small>
                    </span>
                    <time className="tabular-num shrink-0 text-[12px] text-ink-muted">
                      {timeText}
                    </time>
                  </button>
                );
              })
            ) : (
              <p className="py-2 text-[13px] text-ink-muted">
                {tr(lang, "Совпадений не найдено", "No matches found")}
              </p>
            )}
          </div>

          <AccentLinkButton onClick={() => openDialog("university-widget", "documents")}>
            <span>{tr(lang, "Документы", "Documents")}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </AccentLinkButton>
        </GlassPanel>
      </div>
    </div>
  );
}
