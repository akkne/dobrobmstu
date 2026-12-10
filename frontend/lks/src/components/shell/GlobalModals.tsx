"use client";

import { LiveEventEditor } from "@/components/shared/LiveEventEditor";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  Download,
  FileText,
  Globe,
  LogIn,
  LogOut,
  Palette,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Ticket,
  User,
  UserPlus,
  Users,
  Video,
} from "lucide-react";
import { LessonRow } from "@/components/shared/LessonRow";
import { UniversityWidgetContent } from "@/components/shell/UniversityWidgetsContent";
import { Chip, FileFormatBadge, UserAvatar, WorkflowStatusChip } from "@/components/ui/Badges";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassModal } from "@/components/ui/GlassModal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { getRoom } from "@/lib/domain/calendar";
import {
  DOCUMENTS_LIST,
  RETAKE_SLOTS,
  TODAY,
  UNIVERSITY_WIDGETS,
} from "@/lib/domain/demo-data";
import {
  buildCalendarIcs,
  downloadBlob,
  downloadBuiltinDocument,
  exportTasksFile,
  parseCalendarIcsImport,
  parseTasksJsonImport,
} from "@/lib/domain/exchange";
import { DEMO_ROLES, KIND_LABELS, SCREEN_TITLES, TASK_PRIORITIES, tr, word } from "@/lib/i18n/dictionaries";
import {
  addDays,
  clock,
  dateLabel,
  dateShort,
  formatTimeRange,
  safeMeetingUrl,
  validInterval,
} from "@/lib/i18n/format";
import type { Language, TaskCategory, TaskPriority, Theme } from "@/lib/schemas/portal";
import { openAuth, openAuthAfterSignOut } from "@/lib/auth-navigation";
import { usePortal } from "@/lib/store/PortalContext";

export function GlobalModals() {
  const router = useRouter();
  const portal = usePortal();
  const {
    lang,
    setLang,
    theme,
    setTheme,
    authMode,
    ssoUser,
    effectiveRole,
    dialog,
    modalId,
    closeDialog,
    openDialog,
    displayName,
    group,
    selectedGroupName,
    groupOptions,
    selectGroup,
    lessons,
    tasks,
    visibleTasks,
    plan,
    placed,
    events,
    retakes,
    meetings,
    bookingFilter,
    profileInfo,
    saveTask,
    deleteTask,
    applyPlan,
    addEvent,
    deleteEvent,
    requestRetake,
    decideRetake,
    submitBookingRequest,
    saveMeeting,
    toggleMeetingStarted,
    saveProfileInfo,
    importTasksBatch,
    importEventsBatch,
    resetDemo,
    signOut,
    announce,
  } = portal;

  const [portalQuery, setPortalQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [formError, setFormError] = useState("");

  if (!dialog) return null;

  const closeLabel = tr(lang, "Закрыть", "Close");
  const isWide =
    dialog === "university-widget" ||
    dialog === "retakes" ||
    dialog === "curriculum" ||
    dialog === "integrations";
  const isPopover = dialog === "account-menu";

  const resetAndClose = () => {
    setFormError("");
    setPortalQuery("");
    setGroupQuery("");
    closeDialog();
  };

  let title = "";
  let body: React.ReactNode = null;

  switch (dialog) {
    case "account-menu": {
      title = tr(lang, "Аккаунт", "Account");
      const menuRowClass =
        "group flex items-center gap-2.5 rounded-xl px-2 py-2 text-left text-[13px] font-medium text-ink transition-colors hover:bg-inset cursor-pointer";
      const emailOrGroup =
        authMode === "live" && ssoUser
          ? ssoUser.email
          : selectedGroupName || profileInfo.email || tr(lang, "Демопрофиль", "Demo profile");

      body = (
        <div className="grid gap-3">
          <div className="glass-inset flex items-center gap-3 rounded-[16px] p-3">
            <UserAvatar name={displayName} avatarUrl={profileInfo.avatar} size="md" />
            <div className="min-w-0 flex-1 grid gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="truncate text-[14px] font-bold text-ink">{displayName}</strong>
                <Chip className="!px-2 !py-0.5 !text-[10px]">
                  {word(lang, DEMO_ROLES[effectiveRole])}
                </Chip>
              </div>
              <span className="truncate text-[12px] text-ink-muted">{emailOrGroup}</span>
            </div>
          </div>

          <div className="grid gap-0.5">
            <button
              type="button"
              onClick={() => {
                resetAndClose();
                router.push("/profile");
              }}
              className={menuRowClass}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
                <User className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="flex-1">{tr(lang, "Личный кабинет", "My account")}</span>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                resetAndClose();
                router.push("/settings");
              }}
              className={menuRowClass}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="flex-1">{tr(lang, "Настройки", "Settings")}</span>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                resetAndClose();
                router.push("/tickets");
              }}
              className={menuRowClass}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
                <Ticket className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="flex-1">{tr(lang, "Обращения в службы", "Support tickets")}</span>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>

            {(effectiveRole === "teacher" || effectiveRole === "admin") && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    router.push("/rooms");
                  }}
                  className={menuRowClass}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-amber)] text-[var(--tint-amber-ink)]">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="flex-1">{tr(lang, "Подбор аудиторий", "Rooms")}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    router.push("/requests");
                  }}
                  className={menuRowClass}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)]">
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="flex-1">{tr(lang, "Заявки на аудитории", "Room requests")}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </>
            )}

            {effectiveRole === "admin" && (
              <button
                type="button"
                onClick={() => {
                  resetAndClose();
                  router.push("/admin");
                }}
                className={menuRowClass}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-rose)] text-[var(--tint-rose-ink)]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="flex-1">{tr(lang, "Администрирование", "Administration")}</span>
                <ChevronRight className="h-3.5 w-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="glass-inset grid gap-2.5 rounded-[16px] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-secondary">
                <Palette className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{tr(lang, "Тема", "Theme")}</span>
              </span>
              <SegmentedControl<Theme>
                compact
                layoutId="account-menu-theme"
                ariaLabel={tr(lang, "Переключить тему оформления", "Toggle color theme")}
                value={theme}
                onChange={setTheme}
                options={[
                  { value: "light", label: tr(lang, "Светлая", "Light") },
                  { value: "dark", label: tr(lang, "Тёмная", "Dark") },
                ]}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-secondary">
                <Globe className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{tr(lang, "Язык", "Language")}</span>
              </span>
              <SegmentedControl<Language>
                compact
                layoutId="account-menu-lang"
                ariaLabel={tr(lang, "Переключить язык интерфейса", "Switch interface language")}
                value={lang}
                onChange={setLang}
                options={[
                  { value: "ru", label: "RU" },
                  { value: "en", label: "EN" },
                ]}
              />
            </div>
          </div>

          <div className="grid gap-0.5 border-t border-hairline pt-2">
            <button
              type="button"
              onClick={() => {
                resetAndClose();
                if (authMode === "live") {
                  void signOut().then(() => openAuthAfterSignOut(lang));
                } else {
                  openAuth();
                }
              }}
              className={menuRowClass}
            >
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-xl ${
                  authMode === "live"
                    ? "bg-danger-bg text-danger"
                    : "bg-accent-soft text-accent-text"
                }`}
              >
                {authMode === "live" ? (
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <span className={authMode === "live" ? "text-danger" : "text-ink"}>
                {authMode === "live"
                  ? tr(lang, "Выйти", "Sign out")
                  : tr(lang, "Войти через SSO", "Sign in with SSO")}
              </span>
            </button>

            {authMode !== "live" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    openAuth("register");
                  }}
                  className={menuRowClass}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-inset text-ink-secondary">
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>{tr(lang, "Зарегистрироваться", "Register")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openDialog("reset-demo")}
                  className={`${menuRowClass} text-danger`}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-danger-bg text-danger">
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>{tr(lang, "Сбросить демоданные", "Reset demo data")}</span>
                </button>
              </>
            )}
          </div>
        </div>
      );
      break;
    }

    case "group": {
      title = tr(lang, "Группа", "Group");
      const needle = groupQuery.trim().toLowerCase();
      const filteredGroups = groupOptions
        .filter(
          (g) =>
            g.name.toLowerCase().includes(needle) || g.id.toLowerCase().includes(needle),
        )
        .slice(0, 60);
      body = (
        <div className="grid gap-3">
          {groupOptions.length > 5 && (
            <label className="glass-inset flex items-center gap-2 rounded-[14px] px-3 py-2">
              <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={groupQuery}
                onChange={(e) => setGroupQuery(e.target.value)}
                placeholder={tr(lang, "Поиск группы", "Search group")}
                aria-label={tr(lang, "Поиск группы", "Search group")}
                className="w-full bg-transparent outline-none"
              />
            </label>
          )}
          <div className="grid max-h-[320px] divide-y divide-hairline overflow-y-auto">
            {filteredGroups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                aria-pressed={grp.id === group}
                onClick={() => {
                  void selectGroup(grp.id);
                  resetAndClose();
                }}
                className="flex items-center gap-2.5 py-2.5 px-2 text-left hover:bg-inset rounded-[10px] cursor-pointer"
              >
                <Users className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                <span className="flex-1 font-medium text-ink">{grp.name}</span>
                {grp.id === group && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
      );
      break;
    }

    case "reset-demo": {
      title = tr(lang, "Сбросить демоданные?", "Reset demo data?");
      body = (
        <div className="grid gap-3">
          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "Вернутся исходные задачи, события и переписка. Локальные изменения будут удалены.",
              "The original tasks, events and conversations will be restored. Local changes will be removed.",
            )}
          </p>
          <div>
            <DangerPill
              onClick={() => {
                resetDemo();
                resetAndClose();
                router.push("/");
              }}
            >
              {tr(lang, "Сбросить", "Reset")}
            </DangerPill>
          </div>
        </div>
      );
      break;
    }

    case "search": {
      title = tr(lang, "Поиск по порталу", "Search portal");
      const needle = portalQuery.trim().toLowerCase();
      const navMatches = [
        ["/", word(lang, SCREEN_TITLES.overview)],
        ["/calendar", tr(lang, "Календарь", "Calendar")],
        ["/study", tr(lang, "Учёба", "Study")],
        ["/curriculum", tr(lang, "Учебный план", "Curriculum")],
        ["/grades", tr(lang, "Успеваемость", "Academic progress")],
        ["/ai", "AI"],
        ["/messages", tr(lang, "Мессенджер", "Messages")],
        ["/university", tr(lang, "Университет", "University")],
        ["/news", tr(lang, "Новости кампуса", "Campus news")],
        ["/navigation", tr(lang, "Навигация по кампусу", "Campus navigation")],
        ["/planner", tr(lang, "Распределение нагрузки", "Workload planning")],
        ["/lead", tr(lang, "Режим старосты", "Group representative")],
        ["/profile", tr(lang, "Личный кабинет", "My account")],
        ["/settings", tr(lang, "Настройки", "Settings")],
      ].filter(([, label]) => label.toLowerCase().includes(needle));

      const lessonMatches = needle
        ? lessons.filter((item) =>
            [item.title, item.teacher, item.room, item.topic].some((v) =>
              v?.toLowerCase().includes(needle),
            ),
          )
        : [];
      const docMatches = needle
        ? DOCUMENTS_LIST.filter((d) => word(lang, d.title).toLowerCase().includes(needle))
        : [];
      const widgetMatches = needle
        ? UNIVERSITY_WIDGETS.filter((w) => word(lang, w.title).toLowerCase().includes(needle))
        : [];
      const groupMatches = needle
        ? groupOptions
            .filter(
              (g) =>
                g.name.toLowerCase().includes(needle) || g.id.toLowerCase().includes(needle),
            )
            .slice(0, 10)
        : [];

      const hasAny =
        navMatches.length +
          lessonMatches.length +
          docMatches.length +
          widgetMatches.length +
          groupMatches.length >
        0;

      body = (
        <div className="grid gap-3">
          <label className="glass-inset flex items-center gap-2 rounded-[14px] px-3 py-2">
            <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={portalQuery}
              onChange={(e) => setPortalQuery(e.target.value)}
              placeholder={tr(lang, "Название занятия или раздела", "Class or section name")}
              aria-label={tr(lang, "Название занятия или раздела", "Class or section name")}
              className="w-full bg-transparent outline-none"
            />
          </label>
          <div className="grid max-h-[340px] divide-y divide-hairline overflow-y-auto" aria-live="polite">
            {!hasAny ? (
              <p className="py-3 text-[13px] text-ink-muted">
                {tr(lang, "Совпадений не найдено", "No matches found")}
              </p>
            ) : (
              <>
                {navMatches.length > 0 && (
                  <div className="px-1.5 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {tr(lang, "Разделы", "Sections")}
                  </div>
                )}
                {navMatches.map(([href, label]) => (
                  <button
                    key={href}
                    type="button"
                    onClick={() => {
                      resetAndClose();
                      router.push(href);
                    }}
                    className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                    <span className="font-medium text-ink">{label}</span>
                  </button>
                ))}
                {lessonMatches.length > 0 && (
                  <div className="px-1.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {tr(lang, "Занятия", "Classes")}
                  </div>
                )}
                {lessonMatches.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      resetAndClose();
                      router.push(`/lesson/${encodeURIComponent(entry.id)}`);
                    }}
                    className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <CalendarDays className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      <strong className="block font-medium text-ink">{entry.title}</strong>
                      <small className="tabular-num block text-[12px] text-ink-muted">
                        {dateShort(entry.day, lang)} · {entry.start}
                      </small>
                    </span>
                  </button>
                ))}
                {docMatches.length > 0 && (
                  <div className="px-1.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {tr(lang, "Документы", "Documents")}
                  </div>
                )}
                {docMatches.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => downloadBuiltinDocument({ id: doc.id, lessons, group })}
                    className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <FileFormatBadge format={doc.format} />
                    <span className="flex-1 text-ink">{word(lang, doc.title)}</span>
                    <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  </button>
                ))}
                {widgetMatches.length > 0 && (
                  <div className="px-1.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {tr(lang, "Сервисы", "Services")}
                  </div>
                )}
                {widgetMatches.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      if (w.id === "campus-map") {
                        resetAndClose();
                        router.push("/navigation");
                      } else {
                        openDialog("university-widget", w.id);
                      }
                    }}
                    className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <FileText className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
                    <span className="text-ink">{word(lang, w.title)}</span>
                  </button>
                ))}
                {groupMatches.length > 0 && (
                  <div className="px-1.5 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {tr(lang, "Учебные группы", "Academic groups")}
                  </div>
                )}
                {groupMatches.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => {
                      void selectGroup(grp.id);
                      resetAndClose();
                      router.push("/calendar");
                    }}
                    className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[10px] cursor-pointer"
                  >
                    <Users className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                    <span className="text-ink">{grp.name}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      );
      break;
    }

    case "new-task":
    case "new-group-task":
    case "edit-task": {
      const existing = tasks.find((t) => t.id === modalId);
      title = existing
        ? tr(lang, "Редактировать задачу", "Edit task")
        : dialog === "new-group-task"
          ? tr(lang, "Общий дедлайн", "Group deadline")
          : tr(lang, "Добавить задачу", "Add task");
      const subjects = Array.from(
        new Set(lessons.map((l) => l.title).concat(existing?.subject ? [existing.subject] : [])),
      );
      body = (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const tTitle = String(fd.get("title") ?? "").trim();
            const desc = String(fd.get("description") ?? "").trim();
            const date = String(fd.get("date") ?? "").trim();
            const minutes = Number(fd.get("minutes") ?? 0);
            const subject = String(fd.get("subject") ?? "").trim();
            const priority = String(fd.get("priority") ?? "normal") as TaskPriority;
            const category = String(fd.get("category") ?? "other") as TaskCategory;
            if (!tTitle) {
              setFormError(tr(lang, "Заполните обязательные поля.", "Fill in the required fields."));
              return;
            }
            if (
              date < TODAY ||
              date > addDays(TODAY, 30) ||
              !Number.isInteger(minutes) ||
              minutes < 5 ||
              minutes > 480 ||
              minutes % 5 !== 0
            ) {
              setFormError(
                tr(
                  lang,
                  "Выберите дату в пределах ближайших 30 дней и длительность от 5 до 480 минут с шагом 5 минут.",
                  "Choose a date within the next 30 days and a duration between 5 and 480 minutes in 5-minute increments.",
                ),
              );
              return;
            }
            saveTask({
              id: existing?.id,
              title: tTitle,
              description: desc,
              date,
              minutes,
              subject: subject || undefined,
              priority,
              group: category,
              ownerGroup: dialog === "new-group-task" ? group : existing?.ownerGroup,
            });
            resetAndClose();
          }}
        >
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Название", "Title")}
            <input
              name="title"
              defaultValue={existing?.title ?? ""}
              required
              maxLength={100}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Описание", "Description")}
            <input
              name="description"
              defaultValue={existing?.description ?? ""}
              maxLength={160}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Срок сдачи", "Due date")}
              <input
                type="date"
                name="date"
                min={TODAY}
                max={addDays(TODAY, 30)}
                defaultValue={existing?.date ?? TODAY}
                required
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Длительность, мин", "Duration, minutes")}
              <input
                type="number"
                name="minutes"
                min={5}
                max={480}
                step={5}
                defaultValue={existing?.minutes ?? 30}
                required
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
          </div>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Предмет", "Subject")}
            <select
              name="subject"
              defaultValue={existing?.subject ?? ""}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            >
              <option value="">{tr(lang, "Без привязки", "No subject")}</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Приоритет", "Priority")}
              <select
                name="priority"
                defaultValue={existing?.priority ?? "normal"}
                className="glass-inset rounded-[9px] px-2.5 py-2"
              >
                {Object.entries(TASK_PRIORITIES).map(([id, pair]) => (
                  <option key={id} value={id}>
                    {word(lang, pair)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Вид задачи", "Task type")}
              <select
                name="category"
                defaultValue={existing?.group ?? "other"}
                className="glass-inset rounded-[9px] px-2.5 py-2"
              >
                <option value="other">{tr(lang, "Задача", "Task")}</option>
                <option value="homework">{tr(lang, "Домашнее задание", "Homework")}</option>
                <option value="prep">{tr(lang, "Подготовка", "Preparation")}</option>
              </select>
            </label>
          </div>
          {formError && (
            <p className="text-[13px] text-danger" role="alert">
              {formError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <PrimaryPill type="submit">
              {existing ? tr(lang, "Сохранить", "Save") : tr(lang, "Добавить", "Add task")}
            </PrimaryPill>
            {existing && (
              <DangerPill onClick={() => openDialog("delete-task", existing.id)}>
                {tr(lang, "Удалить", "Delete")}
              </DangerPill>
            )}
          </div>
        </form>
      );
      break;
    }

    case "delete-task": {
      const target = tasks.find((t) => t.id === modalId);
      title = tr(lang, "Удалить задачу?", "Delete task?");
      body = (
        <div className="grid gap-3">
          <p className="text-ink wrap-anywhere">{target?.title}</p>
          <div>
            <DangerPill
              onClick={() => {
                if (target) deleteTask(target.id);
                resetAndClose();
              }}
            >
              {tr(lang, "Удалить", "Delete")}
            </DangerPill>
          </div>
        </div>
      );
      break;
    }

    case "personal-event":
    case "group-event": {
      const isGroup = dialog === "group-event";
      title = isGroup
        ? tr(lang, "Событие группы", "Group event")
        : tr(lang, "Личное событие", "Personal event");
      if (!isGroup && portal.authMode === "live" && portal.ssoUser) {
        body = <LiveEventEditor key={portal.ssoUser.id} onClose={resetAndClose} />;
        break;
      }
      body = (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const evTitle = String(fd.get("title") ?? "").trim();
            const evDay = String(fd.get("day") ?? "").trim();
            const evStart = String(fd.get("start") ?? "").trim();
            const evEnd = String(fd.get("end") ?? "").trim();
            if (!evTitle) {
              setFormError(tr(lang, "Введите название события.", "Enter an event name."));
              return;
            }
            if (!validInterval({ day: evDay, start: evStart, end: evEnd })) {
              setFormError(
                tr(
                  lang,
                  "Укажите интервал с 08:00 до 20:00. Конец должен быть позже начала.",
                  "Use a time range from 08:00 to 20:00. The end must be after the start.",
                ),
              );
              return;
            }
            addEvent({
              title: evTitle,
              day: evDay,
              start: evStart,
              end: evEnd,
              kind: isGroup ? "groupEvent" : "personal",
              group: isGroup ? group : "",
            });
            resetAndClose();
          }}
        >
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Название", "Title")}
            <input
              name="title"
              required
              maxLength={100}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Дата", "Date")}
              <input
                type="date"
                name="day"
                defaultValue={portal.day || TODAY}
                required
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Начало", "Start")}
              <input
                type="time"
                name="start"
                defaultValue="17:00"
                min="08:00"
                max="19:55"
                step="300"
                required
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Конец", "End")}
              <input
                type="time"
                name="end"
                defaultValue="18:00"
                min="08:05"
                max="20:00"
                step="300"
                required
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
          </div>
          {formError && (
            <p className="text-[13px] text-danger" role="alert">
              {formError}
            </p>
          )}
          <div>
            <PrimaryPill type="submit">{tr(lang, "Добавить", "Add")}</PrimaryPill>
          </div>
        </form>
      );
      break;
    }

    case "event-details": {
      if (portal.authMode === "live" && portal.ssoUser && modalId) {
        title = tr(lang, "Личное событие", "Personal event");
        body = <LiveEventEditor key={`${portal.ssoUser.id}:${modalId}`} id={modalId} onClose={resetAndClose} />;
        break;
      }
      const ev = events.find((item) => item.id === modalId);
      title = ev?.title ?? "";
      body = ev ? (
        <div className="grid gap-3">
          <p className="text-[13px] text-ink-muted">{formatTimeRange(ev, lang)}</p>
          {(!ev.group || effectiveRole === "lead") && (
            <div>
              <DangerPill
                onClick={() => {
                  deleteEvent(ev.id);
                  resetAndClose();
                }}
              >
                {tr(lang, "Удалить событие", "Delete event")}
              </DangerPill>
            </div>
          )}
        </div>
      ) : null;
      break;
    }

    case "preview-plan": {
      title = tr(lang, "Добавить план в календарь", "Add plan to calendar");
      body = (
        <div className="grid gap-3">
          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "В этих окнах нет занятий. Дедлайны останутся прежними.",
              "These slots are free of classes. Due dates stay the same.",
            )}
          </p>
          <div className="grid gap-2">
            {plan.slots.map((slot, idx) => (
              <div key={`${slot.task.id}-${idx}`}>
                <span className="tabular-num block text-[11px] text-ink-muted">
                  {dateShort(slot.day, lang)} · {clock(slot.start)}–{clock(slot.end)}
                </span>
                <strong className="text-ink">{slot.task.title}</strong>
              </div>
            ))}
          </div>
          <div>
            <PrimaryPill
              onClick={() => {
                applyPlan();
                resetAndClose();
                router.push("/calendar");
              }}
            >
              {tr(lang, "Добавить окна", "Add time blocks")}
            </PrimaryPill>
          </div>
        </div>
      );
      break;
    }

    case "plan-task": {
      const task = tasks.find((t) => t.id === modalId);
      if (task) {
        const proposed = plan.slots.filter((s) => s.task.id === task.id);
        const missed = plan.missed.find((m) => m.task.id === task.id);
        const cat =
          task.group === "homework"
            ? tr(lang, "Домашнее задание", "Homework")
            : task.group === "prep"
              ? tr(lang, "Подготовка", "Preparation")
              : tr(lang, "Задача", "Task");
        title = task.title;
        body = (
          <div className="grid gap-3">
            {task.description && <p className="text-[13px] text-ink-muted">{task.description}</p>}
            <p className="tabular-num text-[13px] text-ink">
              {cat} · {tr(lang, "Сдать до", "Due")} {dateLabel(task.date, lang)} ·{" "}
              {task.minutes} {tr(lang, "мин", "m")}
            </p>
            {proposed.length > 0 && (
              <div className="grid gap-1">
                <h3 className="text-[14px] font-semibold text-ink">
                  {tr(lang, "Свободные окна после занятий", "Free slots after classes")}
                </h3>
                {proposed.map((s, idx) => (
                  <p key={idx} className="tabular-num text-[13px] text-ink-muted">
                    {dateShort(s.day, lang)} · {clock(s.start)}–{clock(s.end)}
                  </p>
                ))}
              </div>
            )}
            {missed && (
              <p className="text-[13px] text-ink-muted">
                {tr(lang, "Без окна до срока", "No slot before the deadline")} ·{" "}
                {missed.minutes} {tr(lang, "мин", "m")}
              </p>
            )}
            <div>
              <GlassPill
                onClick={() => {
                  resetAndClose();
                  router.push("/study");
                }}
              >
                {tr(lang, "Все задачи", "All tasks")}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </GlassPill>
            </div>
          </div>
        );
      }
      break;
    }

    case "conference": {
      const lesson = lessons.find((l) => l.id === modalId);
      const meeting = meetings.find((m) => m.lesson === modalId);
      title = tr(lang, "Конференция", "Conference");
      body = lesson ? (
        <div className="grid gap-3">
          <h3 className="font-semibold text-ink">{lesson.title}</h3>
          <p className="text-[13px] text-ink-muted">
            {formatTimeRange(lesson, lang)} ·{" "}
            {meeting?.started
              ? tr(lang, "Идёт конференция", "Live now")
              : tr(lang, "Учебная демокомната", "Demo classroom")}
          </p>
          {meeting?.url && meeting.started ? (
            <a
              href={meeting.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary-pill w-max"
            >
              {tr(lang, "Открыть видеовстречу", "Open video meeting")}
            </a>
          ) : (
            <div className="glass-inset grid place-items-center gap-2 rounded-[14px] px-3 py-8 text-ink-secondary">
              <Video className="h-7 w-7 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Локальная демокомната", "Local demo room")}</span>
            </div>
          )}
          <div>
            <GlassPill onClick={resetAndClose}>
              {tr(lang, "Выйти из комнаты", "Leave room")}
            </GlassPill>
          </div>
        </div>
      ) : null;
      break;
    }

    case "manage-meeting": {
      const meeting = meetings.find((m) => m.lesson === modalId);
      title = tr(lang, "Конференция преподавателя", "Instructor meeting");
      body = (
        <div className="grid gap-3">
          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "Ссылка необязательна. С HTTPS-ссылкой участники смогут открыть реальную встречу после старта.",
              "A link is optional. With an HTTPS link, participants can open the real meeting after it starts.",
            )}
          </p>
          <form
            className="grid gap-2.5"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const url = String(new FormData(e.currentTarget).get("url") ?? "").trim();
              if (url && !safeMeetingUrl(url)) {
                setFormError(
                  tr(lang, "Введите HTTPS-ссылку на встречу.", "Enter an HTTPS meeting URL."),
                );
                return;
              }
              setFormError("");
              saveMeeting(modalId, url);
            }}
          >
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Ссылка на встречу", "Meeting link")}
              <input
                type="url"
                name="url"
                defaultValue={meeting?.url ?? ""}
                maxLength={500}
                placeholder="https://..."
                className="glass-inset rounded-[9px] px-2.5 py-2"
              />
            </label>
            {formError && (
              <p className="text-[13px] text-danger" role="alert">
                {formError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <PrimaryPill type="submit">
                {meeting ? tr(lang, "Сохранить ссылку", "Save link") : tr(lang, "Создать", "Create")}
              </PrimaryPill>
              {meeting && (
                <GlassPill onClick={() => toggleMeetingStarted(modalId, !meeting.started)}>
                  {meeting.started
                    ? tr(lang, "Завершить конференцию", "End meeting")
                    : tr(lang, "Начать конференцию", "Start meeting")}
                </GlassPill>
              )}
            </div>
          </form>
        </div>
      );
      break;
    }

    case "university-widget": {
      const widget = UNIVERSITY_WIDGETS.find((w) => w.id === modalId);
      title = widget
        ? word(lang, widget.title)
        : modalId === "documents"
          ? tr(lang, "Документы", "Documents")
          : "";
      body = <UniversityWidgetContent widgetId={modalId} />;
      break;
    }

    case "booking-request": {
      const room = getRoom(modalId);
      title = tr(lang, "Заявка на бронирование", "Booking request");
      body =
        room && bookingFilter ? (
          <div className="grid gap-3">
            <p className="text-[13px] text-ink-muted">
              {room.name} · {formatTimeRange(bookingFilter, lang)}
            </p>
            <form
              className="grid gap-2.5"
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                const purpose = String(new FormData(e.currentTarget).get("title") ?? "").trim();
                const res = await submitBookingRequest(room.id, purpose);
                if (!res.ok) {
                  setFormError(res.error ?? tr(lang, "Ошибка отправки", "Submit failed"));
                  return;
                }
                setFormError("");
                openDialog("university-widget", "booking");
              }}
            >
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Цель встречи", "Meeting purpose")}
                <input
                  name="title"
                  required
                  maxLength={100}
                  className="glass-inset rounded-[9px] px-2.5 py-2"
                />
              </label>
              {formError && (
                <p className="text-[13px] text-danger" role="alert">
                  {formError}
                </p>
              )}
              <div>
                <PrimaryPill type="submit">
                  {tr(lang, "Отправить заявку", "Submit request")}
                </PrimaryPill>
              </div>
            </form>
          </div>
        ) : null;
      break;
    }

    case "faculty-profile": {
      const sample = lessons.find((l) => l.id === modalId);
      if (sample?.teacher) {
        const entries = lessons.filter((l) => l.teacher === sample.teacher);
        title = sample.teacher;
        body = (
          <div className="grid gap-3">
            <p className="text-[13px] text-ink-muted">
              {tr(lang, "Занятия доступной группы", "Classes for the available group")} · {group}
            </p>
            <div className="grid divide-y divide-hairline">
              {entries.map((entry) => (
                <LessonRow
                  key={entry.id}
                  lesson={entry}
                  onClick={() => {
                    resetAndClose();
                    router.push(`/lesson/${encodeURIComponent(entry.id)}`);
                  }}
                />
              ))}
            </div>
            <p className="text-[13px] text-ink-muted">
              {tr(
                lang,
                "Для связи используйте учебный офис.",
                "Contact the academic office for inquiries.",
              )}
            </p>
            <div>
              <GlassPill
                onClick={() => {
                  portal.setSelectedContactId("office");
                  resetAndClose();
                  router.push("/messages");
                }}
              >
                {tr(lang, "Учебный офис", "Academic office")}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </GlassPill>
            </div>
          </div>
        );
      }
      break;
    }

    case "retakes": {
      title = tr(lang, "Пересдачи", "Retakes");
      const canReview = effectiveRole === "admin" || effectiveRole === "teacher";
      body = (
        <div className="grid divide-y divide-hairline">
          {RETAKE_SLOTS.map((slot) => {
            const req = retakes.find((r) => r.slot === slot.id && r.group === group);
            return (
              <div key={slot.id} className="grid gap-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-ink">{slot.title}</h3>
                  {req && <WorkflowStatusChip status={req.status} lang={lang} />}
                </div>
                <p className="text-[13px] text-ink-muted">
                  {formatTimeRange(slot, lang)} · {getRoom(slot.room)?.name ?? slot.room}
                </p>
                {req?.status === "pending" && canReview ? (
                  <div className="flex flex-wrap gap-2">
                    <PrimaryPill onClick={() => decideRetake(req.id, "approve")}>
                      {tr(lang, "Подтвердить", "Approve")}
                    </PrimaryPill>
                    <GlassPill onClick={() => decideRetake(req.id, "reject")}>
                      {tr(lang, "Отклонить", "Reject")}
                    </GlassPill>
                  </div>
                ) : !canReview && (!req || req.status === "rejected") ? (
                  <div>
                    <GlassPill onClick={() => requestRetake(slot.id)}>
                      {tr(lang, "Подать заявку", "Request a retake")}
                    </GlassPill>
                  </div>
                ) : req?.status === "approved" ? (
                  <div>
                    <GlassPill
                      onClick={() => {
                        portal.selectDay(slot.day);
                        portal.setView("day");
                        resetAndClose();
                        router.push("/calendar");
                      }}
                    >
                      {tr(lang, "В календаре", "In Calendar")}
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </GlassPill>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );
      break;
    }

    case "curriculum": {
      title = tr(lang, "Учебный план", "Curriculum");
      const disciplines = new Map<string, typeof lessons>();
      for (const lesson of lessons) {
        const list = disciplines.get(lesson.title) ?? [];
        list.push(lesson);
        disciplines.set(lesson.title, list);
      }
      body = (
        <div className="grid gap-3">
          <div>
            <PrimaryPill
              onClick={() => {
                resetAndClose();
                router.push("/curriculum");
              }}
            >
              {tr(lang, "Открыть полный учебный план", "Open full curriculum")}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </PrimaryPill>
          </div>
          <div className="grid gap-2">
          {Array.from(disciplines, ([subject, entries]) => {
            const relevant = visibleTasks.filter(
              (task) =>
                task.subject === subject ||
                (task.id === "program" && entries.some((e) => e.id === "programming")),
            );
            return (
              <details key={subject} className="glass-inset rounded-[14px] px-3 py-2.5">
                <summary className="cursor-pointer font-semibold text-ink">{subject}</summary>
                <div className="mt-2.5 grid gap-2.5">
                  <div className="grid divide-y divide-hairline">
                    {entries.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          resetAndClose();
                          router.push(`/lesson/${encodeURIComponent(item.id)}`);
                        }}
                        className="flex items-center justify-between gap-2 py-2 text-left hover:bg-hover rounded-[8px] px-1 cursor-pointer"
                      >
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          <strong className="block text-[13px] font-semibold text-ink">
                            {word(lang, KIND_LABELS[item.kind])}
                            {item.topic ? ` · ${item.topic}` : ""}
                          </strong>
                          <small className="block text-[12px] text-ink-muted">
                            {formatTimeRange(item, lang)}
                          </small>
                        </span>
                        <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  {entries.some((e) => e.kind !== "lecture") && (
                    <div>
                      <GlassPill
                        onClick={() =>
                          downloadBuiltinDocument({ id: "assignment", lessons, group })
                        }
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        {tr(lang, "Материалы к практическим занятиям", "Practice materials")}
                      </GlassPill>
                    </div>
                  )}
                  {relevant.map((t) => (
                    <p key={t.id} className="text-[12px] text-ink-muted">
                      {t.title} · {tr(lang, "Сдать до", "Due")} {dateLabel(t.date, lang)}
                    </p>
                  ))}
                  {RETAKE_SLOTS.some((s) => s.title === subject) && (
                    <div>
                      <GlassPill onClick={() => openDialog("retakes")}>
                        {tr(lang, "Контроль и пересдача", "Assessment and retake")}
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </GlassPill>
                    </div>
                  )}
                </div>
              </details>
            );
          })}
          </div>
        </div>
      );
      break;
    }

    case "profile-edit": {
      title = tr(lang, "Редактировать профиль", "Edit profile");
      body = (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const nextName = String(fd.get("name") ?? "").trim();
            const nextEmail = String(fd.get("email") ?? "").trim();
            if (!nextName) {
              setFormError(tr(lang, "Введите имя.", "Enter a name."));
              return;
            }
            let avatar = fd.has("removeAvatar") ? "" : profileInfo.avatar;
            const file = fd.get("avatar");
            if (file instanceof File && file.size > 0) {
              if (
                !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                file.size > 256 * 1024
              ) {
                setFormError(
                  tr(
                    lang,
                    "Выберите PNG, JPEG или WebP до 256 КБ.",
                    "Choose a PNG, JPEG or WebP under 256 KB.",
                  ),
                );
                return;
              }
              const bytes = new Uint8Array(await file.arrayBuffer());
              let bin = "";
              for (const b of bytes) bin += String.fromCharCode(b);
              avatar = `data:${file.type};base64,${btoa(bin)}`;
            }
            saveProfileInfo({
              name: nextName,
              email: nextEmail,
              avatar,
              notices: fd.has("notices"),
            });
            resetAndClose();
          }}
        >
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Имя", "Name")}
            <input
              name="name"
              defaultValue={displayName}
              required
              maxLength={70}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Контактная почта", "Contact email")}
            <input
              type="email"
              name="email"
              defaultValue={profileInfo.email}
              maxLength={150}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Фото профиля", "Profile photo")}
            <input type="file" name="avatar" accept="image/png,image/jpeg,image/webp" />
          </label>
          {profileInfo.avatar && (
            <label className="flex items-center gap-2 text-[13px] text-ink-secondary">
              <input type="checkbox" name="removeAvatar" />
              {tr(lang, "Удалить текущее фото", "Remove current photo")}
            </label>
          )}
          <label className="flex items-center gap-2 text-[13px] text-ink-secondary">
            <input type="checkbox" name="notices" defaultChecked={profileInfo.notices} />
            {tr(lang, "Показывать уведомления о конференциях", "Show meeting notices")}
          </label>
          {formError && (
            <p className="text-[13px] text-danger" role="alert">
              {formError}
            </p>
          )}
          <div>
            <PrimaryPill type="submit">{tr(lang, "Сохранить профиль", "Save profile")}</PrimaryPill>
          </div>
        </form>
      );
      break;
    }

    case "integrations": {
      title = tr(lang, "Импорт и экспорт", "Import and export");
      body = (
        <div className="grid divide-y divide-hairline">
          <article className="grid gap-2.5 py-3">
            <h3 className="font-semibold text-ink">{tr(lang, "Календари", "Calendars")}</h3>
            <p className="text-[13px] text-ink-muted">
              {tr(
                lang,
                "ICS для Google Calendar и других календарей. Включает расписание, события и согласованные окна.",
                "ICS for Google Calendar and other calendars. Includes the timetable, events and approved slots.",
              )}
            </p>
            <div>
              <GlassPill
                onClick={() =>
                  downloadBlob(
                    "burmalstu-calendar.ics",
                    buildCalendarIcs({
                      lessons,
                      events,
                      retakes,
                      placed,
                      group,
                      includeExtra: true,
                    }),
                    "text/calendar;charset=utf-8",
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {tr(lang, "Скачать ICS", "Download ICS")}
              </GlassPill>
            </div>
            <label className="grid gap-1 text-[13px] text-ink-muted">
              {tr(lang, "Импортировать события из ICS", "Import events from ICS")}
              <input
                type="file"
                accept=".ics,text/calendar"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1024 * 1024) {
                    announce(tr(lang, "Файл больше 1 МБ.", "The file is larger than 1 MB."));
                    return;
                  }
                  try {
                    const text = await file.text();
                    importEventsBatch(parseCalendarIcsImport(text));
                    e.target.value = "";
                  } catch {
                    e.target.value = "";
                    announce(
                      tr(
                        lang,
                        "Формат файла не поддерживается. Используйте ICS с обычными событиями со временем.",
                        "Unsupported file format. Use an ICS file with regular timed events.",
                      ),
                    );
                  }
                }}
              />
            </label>
          </article>
          <article className="grid gap-2.5 py-3">
            <h3 className="font-semibold text-ink">
              {tr(lang, "Задачи и документы", "Tasks and documents")}
            </h3>
            <p className="text-[13px] text-ink-muted">
              {tr(
                lang,
                "JSON для обмена, CSV для Notion, Markdown для Obsidian.",
                "JSON for exchange, CSV for Notion, Markdown for Obsidian.",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {(["json", "csv", "md"] as const).map((fmt) => (
                <GlassPill key={fmt} onClick={() => exportTasksFile(fmt, visibleTasks)}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {fmt.toUpperCase()}
                </GlassPill>
              ))}
            </div>
            <label className="grid gap-1 text-[13px] text-ink-muted">
              {tr(lang, "Импортировать задачи Burmalstu из JSON", "Import Burmalstu tasks from JSON")}
              <input
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1024 * 1024) {
                    announce(tr(lang, "Файл больше 1 МБ.", "The file is larger than 1 MB."));
                    return;
                  }
                  try {
                    const text = await file.text();
                    importTasksBatch(parseTasksJsonImport(text));
                    e.target.value = "";
                  } catch {
                    e.target.value = "";
                    announce(
                      tr(
                        lang,
                        "Формат файла не поддерживается. Используйте JSON Burmalstu.",
                        "Unsupported file format. Use Burmalstu JSON.",
                      ),
                    );
                  }
                }}
              />
            </label>
          </article>
        </div>
      );
      break;
    }

    default:
      return null;
  }

  return (
    <GlassModal
      open={Boolean(dialog)}
      title={title}
      onClose={resetAndClose}
      closeLabel={closeLabel}
      wide={isWide}
      popover={isPopover}
    >
      {body}
    </GlassModal>
  );
}
