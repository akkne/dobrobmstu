"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  MessageCircle,
  Search,
  Ticket,
  Users,
} from "lucide-react";
import { TaskRow } from "@/components/shared/TaskRow";
import { Chip } from "@/components/ui/Badges";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { localDate } from "@/lib/domain/personal-calendar";
import { TODAY } from "@/lib/domain/demo-data";
import { TICKET_STATUS, tr, word, WORKFLOW_STATUS } from "@/lib/i18n/dictionaries";
import { capitalize, dateShort, formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";
import { OverviewCalendar } from "./OverviewCalendar";

export function OverviewView() {
  const router = useRouter();
  const {
    lang,
    authMode,
    ssoUser,
    displayName,
    lessons,
    pendingTasks,
    plan,
    groupPosts,
    group,
    selectedGroupName,
    contacts,
    setSelectedContactId,
    effectiveRole,
    bookings,
    tickets,
  } = usePortal();
  const today = authMode === "live" && ssoUser ? localDate(new Date()) : TODAY;

  const [contactQuery, setContactQuery] = useState("");

  const upcomingTasks = useMemo(
    () => [...pendingTasks]
      .sort((a, b) => a.date.localeCompare(b.date) || Number(b.priority === "high") - Number(a.priority === "high"))
      .slice(0, 3)
      .map((task) => ({
        task,
        nextSlot: plan.slots.find((slot) => slot.task.id === task.id),
        hasUnscheduledTime: plan.missed.some((item) => item.task.id === task.id && item.minutes > 0),
      })),
    [pendingTasks, plan],
  );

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
        subtitle={[
          capitalize(formatDay(today, lang, { weekday: "long", day: "numeric", month: "long" })),
          selectedGroupName,
        ].filter(Boolean).join(" · ")}
        actions={
          <Link href="/lead" className="btn-glass-pill">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Режим старосты", "Group representative")}</span>
          </Link>
        }
      />

      <div className="overview-reveal grid gap-4 md:grid-cols-2">
        <InteractiveCard
          as="section"
          aria-labelledby="overview-deadlines"
          rim
          dotGrid
          tilt={false}
          className="flex flex-col gap-3 bg-linear-to-br from-glass-strong to-accent-soft/35"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <CheckSquare className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="overview-deadlines" className="text-[19px] font-bold leading-tight tracking-tight text-ink">
                {tr(lang, "Ближайшие дедлайны", "Upcoming deadlines")}
              </h2>
            </div>
            <Chip>{pendingTasks.length} {tr(lang, "открыто", "open")}</Chip>
          </div>

          {upcomingTasks.length ? (
            <ul className="grid gap-2">
              {upcomingTasks.map(({ task, nextSlot, hasUnscheduledTime }) => (
                <li key={task.id}>
                  <TaskRow task={task} deadline={{ nextSlot, hasUnscheduledTime }} />
                </li>
              ))}
            </ul>
          ) : (
            <StateBlock variant="empty" message={tr(lang, "Все учебные задачи выполнены", "All study tasks are complete")} />
          )}

          <Link href="/study" className="group mt-auto inline-flex min-h-[36px] items-center gap-1.5 self-start rounded-md text-[13px] font-semibold text-accent-text">
            <span>{tr(lang, "Все задачи", "All tasks")}</span>
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
          </Link>
        </InteractiveCard>
        <OverviewCalendar />
      </div>

      {(effectiveRole === "teacher" || effectiveRole === "admin") && (
        <div className="overview-reveal overview-reveal-secondary grid grid-cols-1 gap-3 md:grid-cols-3">
          <Link href="/rooms" className="block group min-w-0">
            <InteractiveCard rim accent="blue" className="flex h-full items-center justify-between gap-3 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Building2 className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0">
                  <strong className="block text-[14px] text-ink">
                    {tr(lang, "Подбор аудиторий", "Find a room")}
                  </strong>
                  <span className="text-[12px] text-ink-muted">
                    {tr(lang, "Свободные интервалы", "Available slots")}
                  </span>
                </div>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
          <Link href="/requests" className="block group min-w-0">
            <InteractiveCard rim accent="teal" className="flex h-full items-center justify-between gap-3 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <CalendarDays className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0">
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
                className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
          <Link href="/tickets" className="block group min-w-0">
            <InteractiveCard rim accent="violet" className="flex h-full items-center justify-between gap-3 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <Ticket className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0">
                  <strong className="block text-[14px] text-ink">
                    {tr(lang, "Обращения в службы", "Support tickets")}
                  </strong>
                  <span className="tabular-num text-[12px] text-ink-muted">
                    {tickets.length} {tr(lang, "всего", "total")}
                  </span>
                </div>
              </div>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
        </div>
      )}

      <div className="overview-reveal overview-reveal-secondary grid items-start gap-4 md:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <InteractiveCard as="section" aria-labelledby="overview-important" rim dotGrid tilt={false} accent="violet" className="grid gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
                <Bell className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="overview-important" className="text-[19px] font-bold tracking-tight text-ink">{tr(lang, "Важное", "Important")}</h2>
            </div>
            {importantItems.length ? (
              <div className="grid divide-y divide-hairline">
                {importantItems.map((item) => (
                  <Link key={item.id} href={item.href} className="grid gap-1 rounded-lg px-2 py-2 text-[13px] text-ink transition-colors hover:bg-selected hover:text-accent-text">
                    <span className="wrap-anywhere">{item.text}</span>
                    <small className="text-ink-muted">{item.meta}</small>
                  </Link>
                ))}
              </div>
            ) : <StateBlock variant="empty" message={tr(lang, "Нет важных обновлений", "No important updates")} />}
          </InteractiveCard>
          {postsForGroup.length > 0 && (
            <InteractiveCard as="section" aria-labelledby="overview-announcements" rim dotGrid tilt={false} accent="emerald" className="grid gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)]">
                  <Users className="size-[18px]" aria-hidden="true" />
                </span>
                <h2 id="overview-announcements" className="text-[19px] font-bold tracking-tight text-ink">{tr(lang, "Объявления группы", "Group announcements")}</h2>
              </div>
              <div className="grid divide-y divide-hairline">
                {postsForGroup.map((post, idx) => <p key={post.id ?? idx} className="py-2 text-ink wrap-anywhere">{post.title}</p>)}
              </div>
            </InteractiveCard>
          )}
        </div>

        <InteractiveCard as="section" aria-labelledby="overview-inbox" rim dotGrid tilt={false} accent="amber" className="grid gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-[var(--tint-amber)] text-[var(--tint-amber-ink)]">
              <MessageCircle className="size-[18px]" aria-hidden="true" />
            </span>
            <h2 id="overview-inbox" className="text-[19px] font-bold tracking-tight text-ink">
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
        </InteractiveCard>
      </div>
    </div>
  );
}
