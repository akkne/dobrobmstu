"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Notebook,
  Search,
  Sparkles,
  Ticket,
  Users,
  Video,
} from "lucide-react";
import { LessonRow } from "@/components/shared/LessonRow";
import { MiniCalendar } from "@/components/shared/MiniCalendar";
import { Chip } from "@/components/ui/Badges";
import { AccentLinkButton } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { DEMO_NOW_CLOCK, TODAY } from "@/lib/domain/demo-data";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import {
  addDays,
  capitalize,
  clock,
  dateLabel,
  dateShort,
  dayNum,
  formatDay,
  mins,
  weekLabel,
  weekStart,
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
    overviewView,
    setOverviewView,
    lessons,
    pendingTasks,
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
  const nowMinutes = mins(DEMO_NOW_CLOCK);
  const activeOrNextLesson =
    todayLessons.find((item) => mins(item.end) > nowMinutes) ?? todayLessons[0];
  const isOngoing = Boolean(
    activeOrNextLesson &&
      mins(activeOrNextLesson.start) <= nowMinutes &&
      mins(activeOrNextLesson.end) > nowMinutes,
  );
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

      {/* Hero Pulse Strip: Live class spotlight + 3 compact KPI cards */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-4 items-stretch">
        <InteractiveCard
          rim
          dotGrid
          accent="blue"
          className="flex flex-col justify-between gap-4 bg-gradient-to-br from-glass-strong via-glass to-accent-soft/45"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Chip>
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${isOngoing ? "bg-success" : "bg-accent"}`}
                />
                <span>
                  {activeOrNextLesson
                    ? isOngoing
                      ? tr(lang, "Идёт сейчас", "In progress")
                      : tr(lang, "Ближайшая пара", "Next class")
                    : tr(lang, "Свободный день", "Open day")}
                </span>
              </Chip>
              {activeOrNextLesson && (
                <Chip neutral>{word(lang, KIND_LABELS[activeOrNextLesson.kind])}</Chip>
              )}
            </div>
            <span className="tabular-num inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {DEMO_NOW_CLOCK} MSK
            </span>
          </div>

          {activeOrNextLesson ? (
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3.5 items-end">
              <div className="grid gap-1.5 min-w-0">
                <h2 className="text-[20px] sm:text-[23px] font-bold leading-[1.2] tracking-tight text-ink wrap-anywhere">
                  {activeOrNextLesson.title}
                </h2>
                <p className="text-[13px] text-ink-secondary wrap-anywhere">
                  {activeOrNextLesson.teacher || tr(lang, "Кафедральный курс", "Department course")}
                  {activeOrNextLesson.topic ? ` · ${activeOrNextLesson.topic}` : ""}
                </p>
                <div className="pt-1.5 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/lesson/${encodeURIComponent(activeOrNextLesson.id)}`}
                    className="btn-primary-pill !min-h-[36px] !px-4 !text-[13px]"
                  >
                    <span>{tr(lang, "Открыть пару", "Open class")}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link href="/ai" className="btn-glass-pill !min-h-[36px] !px-3.5 !text-[13px]">
                    <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{tr(lang, "Спросить AI", "Ask AI")}</span>
                  </Link>
                </div>
              </div>

              <div className="glass-subpanel rounded-[16px] px-3.5 py-3 grid gap-1.5 min-w-[175px]">
                <div className="tabular-num text-[16px] font-bold text-ink">
                  {activeOrNextLesson.start}–{activeOrNextLesson.end}
                </div>
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
                  {activeOrNextLesson.room === null ? (
                    <>
                      <Video className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                      <span>{tr(lang, "Онлайн-лекция", "Online session")}</span>
                    </>
                  ) : (
                    <>
                      <MapPin className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                      <span>{activeOrNextLesson.room}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[14px] text-ink-secondary">
                {tr(
                  lang,
                  "На сегодня пары не запланированы — можно заняться задачами или планом.",
                  "No classes scheduled for today — great time for study tasks or planning.",
                )}
              </p>
              <Link href="/calendar" className="btn-primary-pill !min-h-[36px] !px-4 !text-[13px]">
                <span>{tr(lang, "Открыть календарь", "Open calendar")}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </InteractiveCard>

        <div className="grid grid-cols-3 lg:grid-cols-1 gap-3">
          <Link href="/calendar" className="block group">
            <InteractiveCard
              rim
              accent="teal"
              padded={false}
              className="h-full px-4 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
                  <CalendarDays className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block truncate text-[12px] text-ink-muted">
                    {tr(lang, "Пар сегодня", "Today’s classes")}
                  </span>
                  <strong className="tabular-num block text-[18px] font-bold text-ink">
                    {todayLessons.length}
                  </strong>
                </div>
              </div>
              <ChevronRight
                className="hidden sm:block h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>

          <Link href="/study" className="block group">
            <InteractiveCard
              rim
              accent="violet"
              padded={false}
              className="h-full px-4 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
                  <CheckSquare className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block truncate text-[12px] text-ink-muted">
                    {tr(lang, "Открытых задач", "Open tasks")}
                  </span>
                  <strong className="tabular-num block text-[18px] font-bold text-ink">
                    {pendingTasks.length}
                  </strong>
                </div>
              </div>
              <ChevronRight
                className="hidden sm:block h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>

          <Link href="/messages" className="block group">
            <InteractiveCard
              rim
              accent="amber"
              padded={false}
              className="h-full px-4 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-[var(--tint-amber)] text-[var(--tint-amber-ink)]">
                  <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block truncate text-[12px] text-ink-muted">
                    {tr(lang, "Непрочитано", "Unread chats")}
                  </span>
                  <strong className="tabular-num block text-[18px] font-bold text-ink">
                    {unreadCount}
                  </strong>
                </div>
              </div>
              <ChevronRight
                className="hidden sm:block h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </InteractiveCard>
          </Link>
        </div>
      </div>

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
              <StateBlock
                variant="error"
                message={scheduleError.message}
                requestId={scheduleError.requestId}
                retryLabel={tr(lang, "Повторить", "Retry")}
                onRetry={retrySchedule}
              />
            ) : todayLessons.length > 0 ? (
              <div className="grid divide-y divide-hairline">
                {todayLessons.map((item) => (
                  <LessonRow key={item.id} lesson={item} />
                ))}
              </div>
            ) : (
              <StateBlock
                variant="empty"
                message={tr(lang, "На выбранный день занятий нет", "No classes scheduled for this day")}
              />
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
                    className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 border-b border-hairline px-1.5 py-2.5 text-left transition-colors hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <span>
                      <span className="tabular-num mb-0.5 block text-[11px] text-ink-muted">
                        {dateShort(slot.day, lang)} · {clock(slot.start)}–{clock(slot.end)}
                      </span>
                      <strong className="block font-semibold text-ink wrap-anywhere">
                        {slot.task.title}
                      </strong>
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            ) : (
              <StateBlock
                variant="empty"
                message={
                  plan.missed.length > 0
                    ? tr(lang, "До дедлайнов нет свободных окон", "No free slots before the deadlines")
                    : tr(lang, "Все задачи выполнены", "All tasks are complete")
                }
              />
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
