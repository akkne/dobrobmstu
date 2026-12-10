"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Notebook,
  Search,
  Ticket,
  Users,
} from "lucide-react";
import { TaskRow } from "@/components/shared/TaskRow";
import { Chip } from "@/components/ui/Badges";
import { AccentLinkButton } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { TODAY } from "@/lib/domain/demo-data";
import { computeCalendarEventsForDay } from "@/lib/domain/calendar";
import { KIND_LABELS, TICKET_STATUS, tr, word, WORKFLOW_STATUS } from "@/lib/i18n/dictionaries";
import {
  addDays,
  capitalize,
  clock,
  dateShort,
  formatDay,
} from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function OverviewView() {
  const router = useRouter();
  const {
    lang,
    displayName,
    day,
    selectDay,
    setView,
    lessons,
    events,
    retakes,
    placed,
    pendingTasks,
    plan,
    scheduleError,
    retrySchedule,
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

  const upcomingTasks = useMemo(
    () => [...pendingTasks]
      .sort((a, b) => a.date.localeCompare(b.date) || Number(b.priority === "high") - Number(a.priority === "high"))
      .slice(0, 3)
      .map((task) => ({
        task,
        isOverdue: task.date < TODAY,
        isDueToday: task.date === TODAY,
        missedMinutes: plan.missed.find((item) => item.task.id === task.id)?.minutes ?? 0,
        nextSlot: plan.slots.find((item) => item.task.id === task.id) ?? null,
      })),
    [pendingTasks, plan],
  );
  const dayItems = computeCalendarEventsForDay({
    day,
    lessons,
    events,
    retakes,
    placed,
    group,
  });

  const postsForGroup = groupPosts.filter((p) => p.group === group).slice(0, 2);
  const importantItems = useMemo(
    () => [
      ...lessons.filter((lesson) => lesson.status === "moved" || lesson.status === "cancelled").map((lesson) => ({
        id: `lesson-${lesson.id}`,
        text: lesson.status === "moved"
          ? tr(lang, `«${lesson.title}» перенесена: ${lesson.previousTime ?? ""} → ${lesson.start}–${lesson.end}${lesson.room ? `, ${lesson.room}` : ""}`, `“${lesson.title}” moved: ${lesson.previousTime ?? ""} → ${lesson.start}–${lesson.end}${lesson.room ? `, ${lesson.room}` : ""}`)
          : tr(lang, `«${lesson.title}» отменена`, `“${lesson.title}” was cancelled`),
        meta: `${dateShort(lesson.day, lang)} · ${lesson.start}–${lesson.end}`,
        href: `/lesson/${encodeURIComponent(lesson.id)}`,
      })),
      ...bookings.filter((booking) => booking.status === "approved" || booking.status === "rejected" || booking.status === "conflict").map((booking) => ({
        id: `booking-${booking.id}`,
        text: `${word(lang, WORKFLOW_STATUS[booking.status])}: ${booking.title} · ${booking.room}`,
        meta: `${dateShort(booking.day, lang)} · ${booking.start}–${booking.end}`,
        href: "/requests",
      })),
      ...tickets.filter((ticket) => ticket.status === "resolved" || ticket.status === "in_progress").map((ticket) => ({
        id: `ticket-${ticket.id}`,
        text: `${ticket.service} · ${word(lang, TICKET_STATUS[ticket.status])}: ${ticket.description}`,
        meta: ticket.location,
        href: "/tickets",
      })),
    ].slice(0, 3),
    [lessons, bookings, tickets, lang],
  );
  const unreadCount = contacts.filter((c) => c.unread).length;

  const needle = contactQuery.trim().toLowerCase();
  const filteredContacts = contacts.filter((c) =>
    [word(lang, c.name), word(lang, c.preview), ...c.messages.map((m) => word(lang, m.text))].some(
      (txt) => txt.toLowerCase().includes(needle),
    ),
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, `Привет, ${displayName}!`, `Hi, ${displayName}!`)}
        subtitle={`${capitalize(formatDay(TODAY, lang, { weekday: "long", day: "numeric", month: "long" }))} · ${group}`}
        actions={
          <>
            <Link href="/lead" className="btn-glass-pill">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Режим старосты", "Group representative")}</span>
            </Link>
            <Link href="/notes" className="btn-glass-pill">
              <Notebook className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Заметки", "Notes")}</span>
            </Link>
          </>
        }
      />

      <InteractiveCard rim dotGrid accent="violet" className="grid gap-4 bg-gradient-to-br from-glass-strong via-glass to-[var(--tint-violet)]/15">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[20px] font-bold tracking-tight text-ink">{tr(lang, "Ближайшие дедлайны", "Upcoming deadlines")}</h2>
              <p className="text-[13px] text-ink-muted">{tr(lang, "Самые срочные задачи из учёбы", "Your most urgent study tasks")}</p>
            </div>
          </div>
          <Chip>{pendingTasks.length} {tr(lang, "открыто", "open")}</Chip>
        </div>
        {upcomingTasks.length ? (
          <div className="grid divide-y divide-hairline rounded-[15px] border border-hairline bg-glass/70 px-3 py-2">
            {upcomingTasks.map(({ task, isOverdue, isDueToday, missedMinutes, nextSlot }) => (
              <div key={task.id} className="border-b border-hairline py-1 last:border-0">
                <TaskRow task={task} />
                <p className="ml-11 flex flex-wrap items-center gap-x-2 gap-y-1 pb-1 text-[11px] text-ink-muted">
                  {task.subject && <span>{task.subject}</span>}
                  <span className={isOverdue ? "font-semibold text-danger" : isDueToday ? "font-semibold text-accent-text" : ""}>
                    {isOverdue ? tr(lang, `Просрочено · ${dateShort(task.date, lang)}`, `Overdue · ${dateShort(task.date, lang)}`) : isDueToday ? tr(lang, "Сдать сегодня", "Due today") : dateShort(task.date, lang)}
                  </span>
                  {nextSlot && <span>{tr(lang, "В плане", "Planned")}: {dateShort(nextSlot.day, lang)} · {clock(nextSlot.start)}–{clock(nextSlot.end)}</span>}
                  {missedMinutes > 0 && <span className="font-medium text-danger">{tr(lang, "В плане не нашлось времени", "No time found in the plan")}</span>}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <StateBlock variant="empty" message={tr(lang, "Все учебные задачи выполнены", "All study tasks are complete")} />
        )}
        <Link href="/study" className="btn-primary-pill w-max !min-h-[38px] !px-4 !text-[13px]">
          <span>{tr(lang, "Перейти ко всем задачам", "View all study tasks")}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </InteractiveCard>

      {(effectiveRole === "teacher" || effectiveRole === "admin") && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link href="/rooms" className="block group">
            <InteractiveCard accent="blue" className="flex items-center justify-between gap-3 py-3.5">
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
              <ChevronRight
                className="h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
          <Link href="/requests" className="block group">
            <InteractiveCard accent="teal" className="flex items-center justify-between gap-3 py-3.5">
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
              <ChevronRight
                className="h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
          <Link href="/tickets" className="block group">
            <InteractiveCard accent="violet" className="flex items-center justify-between gap-3 py-3.5">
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
              <ChevronRight
                className="h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,.8fr)_minmax(0,1fr)] gap-4 items-start">
        <GlassPanel className="grid gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">
              {tr(lang, "Расписание на день", "Day schedule")}
            </h2>
            <Link href="/calendar" onClick={() => setView("day")} className="text-[13px] font-semibold text-accent-text">{tr(lang, "Открыть календарь", "Open calendar")}</Link>
          </div>
          <div className="flex items-center gap-2 border-b border-hairline pb-3">
            <button type="button" className="btn-glass-pill !min-h-[34px] !px-3" aria-label={tr(lang, "Предыдущий день", "Previous day")} onClick={() => { selectDay(addDays(day, -1)); setView("day"); }}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className="btn-glass-pill !min-h-[34px] !px-3" onClick={() => { selectDay(TODAY); setView("day"); }}>{tr(lang, "Сегодня", "Today")}</button>
            <button type="button" className="btn-glass-pill !min-h-[34px] !px-3" aria-label={tr(lang, "Следующий день", "Next day")} onClick={() => { selectDay(addDays(day, 1)); setView("day"); }}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
            <strong className="ml-1 text-[14px] text-ink">{capitalize(formatDay(day, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</strong>
          </div>
          {scheduleError ? <StateBlock variant="error" message={scheduleError.message} requestId={scheduleError.requestId} retryLabel={tr(lang, "Повторить", "Retry")} onRetry={retrySchedule} /> : (
            <div style={{ "--hour-height": "34px" } as React.CSSProperties} className="grid grid-cols-[48px_minmax(0,1fr)]">
              <div className="cal-scale relative" aria-hidden="true">
                {Array.from({ length: 12 }, (_, idx) => <span key={idx} style={{ "--tick": idx } as React.CSSProperties} className="cal-tick tabular-num absolute left-0 translate-y-[3px] text-[10px] text-ink-muted">{clock(480 + idx * 60)}</span>)}
              </div>
              <div className="cal-track relative border-x border-hairline bg-selected/20">
                {dayItems.map((item) => {
                  const time = `${clock(item.start)}–${clock(item.end)}`;
                  const ariaLabel = `${word(lang, KIND_LABELS[item.kind])} · ${item.title} · ${time}`;
                  return (
                    <button key={`${item.id}-${item.start}`} type="button" aria-label={ariaLabel} title={ariaLabel} onClick={() => {
                      if (item.action === "lesson") router.push(`/lesson/${encodeURIComponent(item.id)}`);
                      else if (item.action === "plan-task") openDialog("plan-task", item.id);
                      else if (item.action === "event-details") openDialog("event-details", item.id);
                      else openDialog("retakes");
                    }} style={{ "--start": (item.start - 480) / 60, "--length": (item.end - item.start) / 60, "--lane": item.lane, "--lanes": item.lanes } as React.CSSProperties} className={`cal-event-card kind-${item.kind} ${item.kind === "planned" ? "is-planned" : ""} ${item.room === null ? "is-online" : ""} ${item.status === "moved" ? "is-moved" : ""} ${item.status === "cancelled" ? "is-cancelled" : ""} flex flex-col justify-center gap-0.5 overflow-hidden rounded-[8px] px-2 text-left cursor-pointer hover:ring-1 hover:ring-[var(--kind-line)]`}>
                      <strong className="line-clamp-2 text-[11px] font-semibold leading-tight">{item.title}</strong>
                      <small className="tabular-num truncate text-[10px] leading-none text-[var(--kind-ink)]">{time}{item.room ? ` · ${item.room}` : item.room === null ? ` · ${tr(lang, "Онлайн", "Online")}` : ""}</small>
                    </button>
                  );
                })}
                {day === TODAY && <div aria-hidden="true" style={{ "--start": 6.933 } as React.CSSProperties} className="cal-now-line pointer-events-none absolute inset-x-0 z-10 h-px"><span className="tabular-num absolute left-1 bottom-0.5 rounded bg-glass px-1 text-[10px] font-semibold text-danger">{tr(lang, "Сейчас", "Now")}</span></div>}
              </div>
            </div>
          )}
          {!scheduleError && dayItems.length === 0 && <StateBlock variant="empty" message={tr(lang, "На выбранный день событий нет", "No events scheduled for this day")} />}
        </GlassPanel>

        <div className="grid gap-4 min-w-0">
          <GlassPanel className="grid gap-2">
            <h2 className="text-[19px] font-bold tracking-tight text-ink">{tr(lang, "Важное", "Important")}</h2>
            {importantItems.length ? (
              <div className="grid divide-y divide-hairline">
                {importantItems.map((item) => (
                  <Link key={item.id} href={item.href} className="grid gap-1 py-2 text-[13px] text-ink hover:text-accent-text">
                    <span>{item.text}</span><small className="text-ink-muted">{item.meta}</small>
                  </Link>
                ))}
              </div>
            ) : <StateBlock variant="empty" message={tr(lang, "Нет важных обновлений", "No important updates")} />}
          </GlassPanel>
          {effectiveRole === "lead" && postsForGroup.length > 0 && (
            <GlassPanel className="grid gap-2">
              <h2 className="text-[19px] font-bold tracking-tight text-ink">{tr(lang, "Моя группа", "My group")}</h2>
              <div className="grid divide-y divide-hairline">
                {postsForGroup.map((post, idx) => <p key={post.id ?? idx} className="py-2 text-ink wrap-anywhere">{post.title}</p>)}
              </div>
            </GlassPanel>
          )}
        </div>

        {/* Right column: Inbox */}
        <GlassPanel className="grid gap-3">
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
              className="w-full min-w-0 rounded-md bg-transparent outline-none"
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
              <StateBlock
                variant="empty"
                message={tr(lang, "Совпадений не найдено", "No matches found")}
                className="my-1"
              />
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
