"use client";

import React from "react";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Crown,
  GraduationCap,
  Mail,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { UserAvatar } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill, RoundButton } from "@/components/ui/Buttons";
import { tr, word } from "@/lib/i18n/dictionaries";
import type { DirectoryPerson, Language, PersonRole, StudyMode } from "@/lib/schemas/portal";

const ROLE_THEME: Record<
  PersonRole,
  {
    glow: string;
    badgeBg: string;
    badgeInk: string;
    label: [string, string];
  }
> = {
  student: {
    glow: "bg-[radial-gradient(65%_55%_at_50%_0%,var(--tint-blue),transparent_78%)]",
    badgeBg: "bg-[var(--tint-blue)]",
    badgeInk: "text-[var(--tint-blue-ink)]",
    label: ["Студент", "Student"],
  },
  lead: {
    glow: "bg-[radial-gradient(65%_55%_at_50%_0%,var(--tint-amber),transparent_78%)]",
    badgeBg: "bg-[var(--tint-amber)]",
    badgeInk: "text-[var(--tint-amber-ink)]",
    label: ["Староста", "Headman"],
  },
  teacher: {
    glow: "bg-[radial-gradient(65%_55%_at_50%_0%,var(--tint-violet),transparent_78%)]",
    badgeBg: "bg-[var(--tint-violet)]",
    badgeInk: "text-[var(--tint-violet-ink)]",
    label: ["Преподаватель", "Instructor"],
  },
  admin: {
    glow: "bg-[radial-gradient(65%_55%_at_50%_0%,var(--tint-emerald),transparent_78%)]",
    badgeBg: "bg-[var(--tint-emerald)]",
    badgeInk: "text-[var(--tint-emerald-ink)]",
    label: ["Администратор", "Admin"],
  },
  service: {
    glow: "bg-[radial-gradient(65%_55%_at_50%_0%,var(--tint-teal),transparent_78%)]",
    badgeBg: "bg-[var(--tint-teal)]",
    badgeInk: "text-[var(--tint-teal-ink)]",
    label: ["Служба вуза", "Campus service"],
  },
};

export function studyModeLabel(mode: StudyMode | null | undefined, lang: Language): string {
  if (mode === "fullTime") return tr(lang, "Очная форма", "Full-time");
  if (mode === "partTime") return tr(lang, "Очно-заочная форма", "Part-time");
  if (mode === "correspondence") return tr(lang, "Заочная форма", "Correspondence");
  return "";
}

export function roleBadges(person: DirectoryPerson, lang: Language): Array<{
  key: string;
  label: string;
  className: string;
  kind: PersonRole;
}> {
  if (person.role === "lead") {
    return [
      {
        key: "student",
        label: word(lang, ROLE_THEME.student.label),
        className: `${ROLE_THEME.student.badgeBg} ${ROLE_THEME.student.badgeInk}`,
        kind: "student",
      },
      {
        key: "lead",
        label: word(lang, ROLE_THEME.lead.label),
        className: `${ROLE_THEME.lead.badgeBg} ${ROLE_THEME.lead.badgeInk}`,
        kind: "lead",
      },
    ];
  }
  const theme = ROLE_THEME[person.role];
  return [
    {
      key: person.role,
      label: word(lang, theme.label),
      className: `${theme.badgeBg} ${theme.badgeInk}`,
      kind: person.role,
    },
  ];
}

export function personSummaryLine(person: DirectoryPerson, lang: Language): string {
  const parts: string[] = [];
  if (person.role === "lead") {
    parts.push(tr(lang, "Студент · Староста", "Student · Headman"));
  } else {
    parts.push(word(lang, ROLE_THEME[person.role].label));
  }
  const groupText = person.groupName ?? person.leadGroupId;
  if (groupText) parts.push(groupText);
  if (person.department) parts.push(person.department);
  if (person.officeRoom) parts.push(person.officeRoom);
  return parts.join(" · ");
}

export function PersonProfileCard({
  person,
  lang,
  onStartChat,
  chatBusy = false,
  canStartConversation,
  onOpenSchedule,
  onClose,
}: {
  person: DirectoryPerson;
  lang: Language;
  onStartChat: (person: DirectoryPerson) => void;
  chatBusy?: boolean;
  canStartConversation: boolean;
  onOpenSchedule?: (person: DirectoryPerson) => void;
  onClose?: () => void;
}) {
  const chatHintId = React.useId();
  const chatHint = person.id.startsWith("catalog:")
    ? tr(lang, "Это карточка из расписания. Для переписки нужен аккаунт на портале.",
        "This profile comes from the timetable. Messaging requires a portal account.")
    : !canStartConversation
      ? tr(lang, "Сейчас открыть чат не удаётся.", "Chat is currently unavailable.")
      : null;
  const theme = ROLE_THEME[person.role];
  const badges = roleBadges(person, lang);
  const groupText = person.groupName ?? person.leadGroupId;
  const studyModeText = studyModeLabel(person.studyMode, lang);
  const isStudentOrLead = person.role === "student" || person.role === "lead";
  const canOpenSchedule =
    Boolean(onOpenSchedule) &&
    (Boolean(person.scheduleTeacherId) || (isStudentOrLead && Boolean(groupText)));

  return (
    <article
      aria-label={person.fullName}
      className="relative flex flex-col gap-4 overflow-hidden rounded-[22px] border border-glass-border bg-glass-strong/75 p-4 shadow-glass"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-36 opacity-80 ${theme.glow}`}
      />

      {onClose && (
        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">
            {tr(lang, "Карточка участника", "Member profile")}
          </span>
          <RoundButton
            ghost
            className="!h-7 !w-7"
            aria-label={tr(lang, "Закрыть карточку", "Close profile")}
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </RoundButton>
        </div>
      )}

      <div className="relative z-10 flex flex-col items-center gap-2.5 text-center pt-1">
        <UserAvatar
          name={person.fullName}
          avatarUrl={person.avatar ?? undefined}
          size="lg"
        />
        <div className="grid gap-1">
          <h3 className="text-[17px] font-bold leading-snug tracking-[-0.02em] text-ink wrap-anywhere">
            {person.fullName}
          </h3>
          {person.displayName && person.displayName !== person.fullName && (
            <p className="text-[12px] text-ink-muted">{person.displayName}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {badges.map((badge) => (
            <span
              key={badge.key}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${badge.className}`}
            >
              {badge.kind === "lead" ? (
                <Crown className="h-3 w-3" aria-hidden="true" />
              ) : badge.kind === "student" ? (
                <GraduationCap className="h-3 w-3" aria-hidden="true" />
              ) : badge.kind === "teacher" ? (
                <BookOpen className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{badge.label}</span>
            </span>
          ))}
        </div>
      </div>

      {person.bio && (
        <p className="relative z-10 rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5 text-[12.5px] leading-[1.45] text-ink-secondary">
          {word(lang, person.bio)}
        </p>
      )}

      <dl className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2">
        {isStudentOrLead && groupText && (
          <div className="rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Учебная группа", "Academic group")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold text-ink tabular-num">
              {groupText}
            </dd>
          </div>
        )}

        {isStudentOrLead && studyModeText && (
          <div className="rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <GraduationCap className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Обучение", "Study mode")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold text-ink">
              {studyModeText}
            </dd>
          </div>
        )}

        {person.role === "lead" && person.leadGroupId && (
          <div className="sm:col-span-2 rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Crown className="h-3.5 w-3.5 text-[var(--tint-amber-ink)]" aria-hidden="true" />
              <span>{tr(lang, "Роль в группе", "Group role")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold text-ink">
              {tr(
                lang,
                `Староста группы ${person.leadGroupId}`,
                `Group representative for ${person.leadGroupId}`,
              )}
            </dd>
          </div>
        )}

        {person.faculty && (
          <div className="sm:col-span-2 rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Building2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Факультет", "Faculty")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium text-ink wrap-anywhere">
              {person.faculty}
            </dd>
          </div>
        )}

        {person.department && (
          <div className="sm:col-span-2 rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Building2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Кафедра / подразделение", "Department / unit")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold text-ink wrap-anywhere">
              {person.department}
            </dd>
          </div>
        )}

        {person.officeRoom && (
          <div className="rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Кабинет", "Office")}</span>
            </dt>
            <dd className="mt-0.5 text-[13px] font-semibold text-ink tabular-num">
              {person.officeRoom}
            </dd>
          </div>
        )}

        {person.contactEmail && (
          <div className={`${person.officeRoom ? "" : "sm:col-span-2"} rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5`}>
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Mail className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Контакт", "Contact")}</span>
            </dt>
            <dd className="mt-0.5 truncate text-[12.5px] font-medium text-ink">
              {person.contactEmail}
            </dd>
          </div>
        )}

        {person.disciplines && person.disciplines.length > 0 && (
          <div className="sm:col-span-2 rounded-[14px] border border-hairline bg-bento-cell px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Дисциплины", "Disciplines")}</span>
            </dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {person.disciplines.map((subject) => (
                <span
                  key={subject}
                  className="inline-flex items-center rounded-full border border-hairline bg-inset px-2.5 py-0.5 text-[11.5px] font-medium text-ink-secondary"
                >
                  {subject}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      <div className="relative z-10 flex flex-wrap items-center gap-2 pt-1">
        <PrimaryPill
          disabled={Boolean(chatHint)}
          aria-describedby={chatHint ? chatHintId : undefined}
          loading={chatBusy}
          onClick={() => onStartChat(person)}
          className="flex-1 justify-center !min-h-[38px]"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>{tr(lang, "Написать в чат", "Open chat")}</span>
        </PrimaryPill>
        {canOpenSchedule && onOpenSchedule && (
          <GlassPill
            onClick={() => onOpenSchedule(person)}
            className="flex-1 justify-center !min-h-[38px]"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Расписание", "Schedule")}</span>
          </GlassPill>
        )}
        {chatHint && (
          <p id={chatHintId} className="w-full text-[13px] text-ink-muted">{chatHint}</p>
        )}
      </div>
    </article>
  );
}
