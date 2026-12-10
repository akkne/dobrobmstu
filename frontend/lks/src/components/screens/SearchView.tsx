"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Calendar,
  GraduationCap,
  Newspaper,
  Search,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { UNIVERSITY_WIDGETS } from "@/lib/domain/university-widgets";
import { searchRooms } from "@/lib/api/portal";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { KIND_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

export function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const initialQuery = params.get("q") ?? "";

  const {
    lang,
    groupOptions,
    lessons,
    selectGroup,
    openDialog,
  } = usePortal();

  const [query, setQuery] = useState(initialQuery);
  const needle = query.trim().toLowerCase();

  const matchedGroups = useMemo(
    () =>
      groupOptions.filter(
        (g) =>
          !needle ||
          g.name.toLowerCase().includes(needle) ||
          g.id.toLowerCase().includes(needle),
      ),
    [groupOptions, needle],
  );

  const rooms = useRoutingQuery(lang + ":" + needle, (signal) => searchRooms(needle, lang, signal));

  const matchedFaculty = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of lessons) {
      if (l.teacher && l.teacher.trim().length > 0 && !map.has(l.teacher)) {
        map.set(l.teacher, l.id);
      }
    }
    return Array.from(map.entries()).filter(
      ([name]) => !needle || name.toLowerCase().includes(needle),
    );
  }, [lessons, needle]);

  const matchedLessons = useMemo(
    () =>
      lessons.filter(
        (l) =>
          !needle ||
          l.title.toLowerCase().includes(needle) ||
          (l.room && l.room.toLowerCase().includes(needle)) ||
          (l.topic && l.topic.toLowerCase().includes(needle)),
      ),
    [lessons, needle],
  );

  const matchedWidgets = useMemo(
    () =>
      UNIVERSITY_WIDGETS.filter(
        (w) =>
          !needle ||
          w.title.some((t) => t.toLowerCase().includes(needle)) ||
          w.description.some((d) => d.toLowerCase().includes(needle)),
      ),
    [needle],
  );

  const quickLinks = useMemo(
    () =>
      [
        { href: "/grades", label: tr(lang, "Успеваемость", "Academic progress"), kind: "grades" as const },
        { href: "/news", label: tr(lang, "Новости кампуса", "Campus news"), kind: "news" as const },
      ].filter((item) => !needle || item.label.toLowerCase().includes(needle)),
    [lang, needle],
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Поиск по порталу", "Search portal")}
        subtitle={tr(
          lang,
          "Группы, аудитории, преподаватели, пары и сервисы кампуса",
          "Groups, classrooms, faculty, classes and campus services",
        )}
      />

      <GlassPanel className="p-3">
        <div className="glass-inset flex items-center gap-2.5 rounded-full px-4 py-2.5">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <label htmlFor="burmalstu-portal-search" className="sr-only">
            {tr(lang, "Поиск по порталу", "Search portal")}
          </label>
          <input
            id="burmalstu-portal-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(lang, "Группа, преподаватель или аудитория", "Group, instructor or room")}
            className="w-full rounded-md bg-transparent text-[15px] text-ink outline-none"
          />
        </div>
      </GlassPanel>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <InteractiveCard accent="blue" tilt={false} className="grid gap-2.5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Users className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Учебные группы", "Academic groups")}</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {matchedGroups.length ? (
              matchedGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    void selectGroup(g.id).then(() => router.push("/calendar"));
                  }}
                  className="btn-glass-pill"
                >
                  {g.name}
                </button>
              ))
            ) : (
              <StateBlock variant="empty" message={tr(lang, "Совпадений нет", "No matches")} className="w-full" />
            )}
          </div>
        </InteractiveCard>

        <InteractiveCard accent="teal" tilt={false} className="grid gap-2.5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Building2 className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Аудитории", "Classrooms")}</span>
          </h2>
          <div className="grid divide-y divide-hairline">
            {rooms.status === "loading" ? (
              <StateBlock variant="loading" message={tr(lang, "Загрузка аудиторий…", "Loading rooms…")} />
            ) : rooms.status === "error" ? (
              <StateBlock variant="error" message={tr(lang, "Не удалось загрузить аудитории", "Could not load rooms")} />
            ) : rooms.value.rooms.length ? (
              rooms.value.rooms.map((room) => (
                <Link
                  key={room.id}
                  href={`/room/${encodeURIComponent(room.id)}`}
                  className="flex items-center justify-between gap-2 py-2 hover:text-accent-text"
                >
                  <strong className="text-[14px] text-ink">{room.label}</strong>
                  <span className="text-[12px] text-ink-muted">{lang === "ru" ? room.buildingRu : room.buildingEn}</span>
                </Link>
              ))
            ) : (
              <StateBlock variant="empty" message={tr(lang, "Совпадений нет", "No matches")} />
            )}
          </div>
        </InteractiveCard>

        <InteractiveCard accent="violet" tilt={false} className="grid gap-2.5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <Calendar className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Пары", "Classes")}</span>
          </h2>
          <div className="grid divide-y divide-hairline">
            {matchedLessons.slice(0, 6).map((lesson) => (
              <Link
                key={lesson.id}
                href={`/lesson/${encodeURIComponent(lesson.id)}`}
                className="flex items-center justify-between gap-2 py-2 hover:text-accent-text"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-[14px] text-ink">{lesson.title}</strong>
                  <span className="text-[12px] text-ink-muted">
                    {word(lang, KIND_LABELS[lesson.kind])}
                    {lesson.room ? ` · ${lesson.room}` : ""}
                  </span>
                </div>
                <Chip neutral>{lesson.start}</Chip>
              </Link>
            ))}
            {matchedLessons.length === 0 && (
              <StateBlock variant="empty" message={tr(lang, "Совпадений нет", "No matches")} />
            )}
          </div>
        </InteractiveCard>

        <InteractiveCard accent="amber" tilt={false} className="grid gap-2.5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
            <User className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Преподаватели и сервисы", "Faculty & services")}</span>
          </h2>
          <div className="grid divide-y divide-hairline">
            {quickLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-2 py-2 text-left hover:text-accent-text"
              >
                <span className="flex items-center gap-1.5 text-[14px] text-ink truncate">
                  {item.kind === "grades" ? (
                    <GraduationCap className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                  ) : (
                    <Newspaper className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                <Chip>{tr(lang, "Раздел", "Section")}</Chip>
              </Link>
            ))}
            {matchedFaculty.map(([name, lessonId]) => (
              <button
                key={name}
                type="button"
                onClick={() => openDialog("faculty-profile", lessonId)}
                className="flex items-center justify-between gap-2 py-2 text-left hover:text-accent-text cursor-pointer"
              >
                <span className="text-[14px] font-medium text-ink">{name}</span>
                <Chip>{tr(lang, "Профиль", "Profile")}</Chip>
              </button>
            ))}
            {matchedWidgets.slice(0, 3).map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  if (w.id === "campus-map") {
                    router.push("/navigation");
                  } else {
                    openDialog("university-widget", w.id);
                  }
                }}
                className="flex items-center justify-between gap-2 py-2 text-left hover:text-accent-text cursor-pointer"
              >
                <span className="flex items-center gap-1.5 text-[14px] text-ink truncate">
                  <Sparkles className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                  <span>{word(lang, w.title)}</span>
                </span>
                <Chip neutral>{tr(lang, "Сервис", "Service")}</Chip>
              </button>
            ))}
          </div>
        </InteractiveCard>
      </div>
    </div>
  );
}
