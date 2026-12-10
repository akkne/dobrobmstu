"use client";

import Link from "next/link";
import React from "react";
import {
  Bell,
  CalendarDays,
  CheckSquare,
  KeyRound,
  LogOut,
  MessageCircle,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Ticket,
  UserCog,
  Users,
} from "lucide-react";
import { StudentProfileCard } from "@/components/shared/StudentProfileCard";
import { TelegramLinkButton } from "@/components/shared/TelegramLinkButton";
import { Chip, UserAvatar } from "@/components/ui/Badges";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { DEMO_ROLES, tr, word } from "@/lib/i18n/dictionaries";
import type { DemoRole } from "@/lib/schemas/portal";
import { openAuth, openAuthAfterSignOut } from "@/lib/auth-navigation";
import { usePortal } from "@/lib/store/PortalContext";

export function ProfileView() {
  const {
    lang,
    authMode,
    ssoUser,
    displayName,
    profileInfo,
    selectedGroupName,
    role,
    effectiveRole,
    setRole,
    lessons,
    pendingTasks,
    contacts,
    bookings,
    openDialog,
    signOut,
  } = usePortal();

  const unreadCount = contacts.filter((c) => c.unread).length;
  const emailDisplay =
    authMode === "live" && ssoUser
      ? ssoUser.email
      : profileInfo.email || tr(lang, "Локальный профиль", "Local demo profile");

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Личный кабинет", "My account")}
        subtitle={
          authMode === "live" && ssoUser
            ? tr(lang, "Авторизованная сессия Burmalstu SSO", "Authenticated Burmalstu SSO session")
            : tr(lang, "Автономный деморежим", "Offline demo mode")
        }
        actions={
          <>
            <Link href="/settings" className="btn-glass-pill">
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Настройки", "Settings")}</span>
            </Link>
            {effectiveRole === "admin" && (
              <Link href="/admin" className="btn-glass-pill">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Администрирование", "Administration")}</span>
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4 items-start">
        <InteractiveCard rim dotGrid tilt={false} accent="blue" className="overview-reveal grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <UserAvatar name={displayName} avatarUrl={profileInfo.avatar} size="lg" />
              <div className="grid gap-1 min-w-0">
                <h2 className="truncate text-[20px] font-bold text-ink">{displayName}</h2>
                <p className="truncate text-[13px] text-ink-muted">{emailDisplay}</p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Chip>{word(lang, DEMO_ROLES[effectiveRole])}</Chip>
                  <button
                    type="button"
                    onClick={() => openDialog("group")}
                    className="btn-glass-pill !min-h-[28px] !px-2.5 !text-[12px]"
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{selectedGroupName || tr(lang, "Группа не выбрана", "No group selected")}</span>
                  </button>
                </div>
              </div>
            </div>

            <GlassPill onClick={() => openDialog("profile-edit")}>
              <UserCog className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Редактировать", "Edit profile")}</span>
            </GlassPill>
          </div>

          <div className="border-t border-hairline pt-3 grid gap-3">
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-2 text-ink-secondary">
                <Bell className="h-4 w-4 text-accent" aria-hidden="true" />
                {tr(lang, "Уведомления о парах", "Class change notifications")}
              </span>
              <Chip neutral={!profileInfo.notices}>
                {profileInfo.notices ? tr(lang, "Включены", "Enabled") : tr(lang, "Выключены", "Muted")}
              </Chip>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-inset p-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Send className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">
                    {tr(lang, "Telegram-уведомления", "Telegram alerts")}
                  </span>
                  <span className="block text-[12px] text-ink-muted">
                    {tr(lang, "Напоминания о парах и дедлайнах", "Class and deadline reminders")}
                  </span>
                </div>
              </div>
              <TelegramLinkButton lang={lang} />
            </div>
          </div>

          {authMode === "demo" && (
            <div className="border-t border-hairline pt-3 grid gap-2">
              <span className="text-[13px] font-semibold text-ink">
                {tr(lang, "Демороль", "Demo role")}
              </span>
              <SegmentedControl<DemoRole>
                layoutId="profile-demo-role"
                ariaLabel={tr(lang, "Переключение демороли", "Switch demo role")}
                value={role}
                onChange={setRole}
                options={[
                  { value: "student", label: word(lang, DEMO_ROLES.student) },
                  { value: "lead", label: word(lang, DEMO_ROLES.lead) },
                  { value: "teacher", label: word(lang, DEMO_ROLES.teacher) },
                  { value: "admin", label: word(lang, DEMO_ROLES.admin) },
                ]}
              />
            </div>
          )}

          <div className="border-t border-hairline pt-3 flex flex-wrap gap-2">
            {authMode === "live" && ssoUser ? (
              <DangerPill
                onClick={() => {
                  void signOut().then(() => openAuthAfterSignOut(lang));
                }}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Выйти", "Sign out")}</span>
              </DangerPill>
            ) : (
              <>
                <PrimaryPill onClick={() => openAuth()}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Войти через SSO", "Sign in with SSO")}</span>
                </PrimaryPill>
                <GlassPill onClick={() => openAuth("register")}>
                  {tr(lang, "Зарегистрироваться", "Register")}
                </GlassPill>
                <GlassPill onClick={() => openDialog("reset-demo")}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Сбросить демоданные", "Reset demo data")}</span>
                </GlassPill>
              </>
            )}
          </div>
        </InteractiveCard>

        <div className="overview-reveal overview-reveal-secondary grid grid-cols-2 gap-3 content-start">
          <InteractiveCard rim dotGrid accent="blue" className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-muted">{tr(lang, "Пар в неделе", "Weekly classes")}</span>
              <CalendarDays className="h-4 w-4 text-accent" aria-hidden="true" />
            </div>
            <strong className="text-[24px] font-bold text-ink tabular-nums">{lessons.length}</strong>
          </InteractiveCard>
          <InteractiveCard rim dotGrid accent="violet" className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-muted">{tr(lang, "Открытых задач", "Open tasks")}</span>
              <CheckSquare className="h-4 w-4 text-[var(--tint-violet-ink)]" aria-hidden="true" />
            </div>
            <strong className="text-[24px] font-bold text-ink tabular-nums">{pendingTasks.length}</strong>
          </InteractiveCard>
          <InteractiveCard rim dotGrid accent="amber" className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-muted">{tr(lang, "Непрочитанных чатов", "Unread chats")}</span>
              <MessageCircle className="h-4 w-4 text-[var(--tint-amber-ink)]" aria-hidden="true" />
            </div>
            <strong className="text-[24px] font-bold text-ink tabular-nums">{unreadCount}</strong>
          </InteractiveCard>
          <InteractiveCard rim dotGrid accent="teal" className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-muted">{tr(lang, "Активных заявок", "Booking requests")}</span>
              <Ticket className="h-4 w-4 text-[var(--tint-teal-ink)]" aria-hidden="true" />
            </div>
            <strong className="text-[24px] font-bold text-ink tabular-nums">{bookings.length}</strong>
          </InteractiveCard>

          <InteractiveCard
            rim
            dotGrid
            tilt={false}
            accent="teal"
            className="col-span-2 flex flex-wrap items-center justify-between gap-3"
          >
            <span className="text-[13px] text-ink-secondary">
              {tr(lang, "Экспорт расписания и задач", "Export timetable & tasks")}
            </span>
            <PrimaryPill onClick={() => openDialog("integrations")}>
              {tr(lang, "Интеграции и экспорт", "Integrations & export")}
            </PrimaryPill>
          </InteractiveCard>
        </div>
        {authMode === "live" && ssoUser && (ssoUser.role === "student" || ssoUser.role === "lead") && (
          <StudentProfileCard key={ssoUser.id} lang={lang} />
        )}
      </div>
    </div>
  );
}
