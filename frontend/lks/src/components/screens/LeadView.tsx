"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarPlus, Megaphone, Plus, Trash2, Users } from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { tr } from "@/lib/i18n/dictionaries";
import { formatTimeRange } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function LeadView() {
  const {
    lang,
    group,
    authMode,
    effectiveRole,
    setRole,
    groupPosts,
    addGroupPost,
    tasks,
    events,
    deleteEvent,
    openDialog,
  } = usePortal();

  const [postTitle, setPostTitle] = useState("");
  const posts = groupPosts.filter((p) => p.group === group);
  const groupTasks = tasks.filter((t) => t.ownerGroup === group);
  const groupEvents = events.filter((e) => e.kind === "groupEvent" && e.group === group);

  const handlePost = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = postTitle.trim();
    if (!clean) return;
    addGroupPost(clean);
    setPostTitle("");
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="btn-glass-pill">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Обзор", "Overview")}</span>
          </Link>
          <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink">
            {tr(lang, "Режим старосты", "Group representative")}
          </h1>
        </div>
        <Chip>{group}</Chip>
      </div>

      {effectiveRole !== "lead" ? (
        <GlassPanel className="grid gap-3 max-w-[620px]">
          <div className="flex items-center gap-2 text-ink font-semibold text-[16px]">
            <Users className="h-5 w-5 text-accent" aria-hidden="true" />
            <span>
              {tr(lang, "Доступно только для старосты группы", "Available for group representatives")}
            </span>
          </div>
          <p className="text-[14px] text-ink-muted">
            {tr(
              lang,
              "Староста может публиковать объявления группы, назначать общие дедлайны и события в календаре.",
              "Group representatives can post group announcements, shared deadlines, and group calendar events.",
            )}
          </p>
          {authMode === "demo" && (
            <div>
              <PrimaryPill onClick={() => setRole("lead")}>
                {tr(lang, "Переключиться на роль «Староста»", "Switch to Group representative role")}
              </PrimaryPill>
            </div>
          )}
        </GlassPanel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <GlassPanel className="grid gap-3">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <Megaphone className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Объявление для группы", "Group announcement")}</span>
            </h2>
            <form onSubmit={handlePost} className="grid gap-2.5">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Текст объявления", "Announcement text")}
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder={tr(lang, "Например: сбор группы в 13:15", "E.g. group briefing at 13:15")}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              <div>
                <PrimaryPill type="submit">{tr(lang, "Опубликовать", "Publish")}</PrimaryPill>
              </div>
            </form>

            <div className="grid divide-y divide-hairline border-t border-hairline pt-1">
              {posts.length ? (
                posts.map((p, idx) => (
                  <p key={p.id ?? `${p.title}-${idx}`} className="py-2 text-[13px] text-ink wrap-anywhere">
                    {p.title}
                  </p>
                ))
              ) : (
                <p className="py-2 text-[13px] text-ink-muted">
                  {tr(lang, "Объявлений пока нет", "No announcements yet")}
                </p>
              )}
            </div>
          </GlassPanel>

          <GlassPanel className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold text-ink">
                {tr(lang, "Дедлайны группы", "Group deadlines")}
              </h2>
              <GlassPill onClick={() => openDialog("new-group-task")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Добавить", "Add")}</span>
              </GlassPill>
            </div>
            <div className="grid divide-y divide-hairline">
              {groupTasks.length ? (
                groupTasks.map((t) => (
                  <div key={t.id} className="py-2.5 grid gap-0.5">
                    <strong className="text-[14px] text-ink wrap-anywhere">{t.title}</strong>
                    <span className="text-[12px] text-ink-muted tabular-nums">
                      {t.date} · {t.minutes} {tr(lang, "мин", "min")}
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-2 text-[13px] text-ink-muted">
                  {tr(lang, "Общих дедлайнов пока нет", "No shared deadlines yet")}
                </p>
              )}
            </div>
          </GlassPanel>

          <GlassPanel className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold text-ink">
                {tr(lang, "События группы", "Group events")}
              </h2>
              <GlassPill onClick={() => openDialog("group-event")}>
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Событие", "Event")}</span>
              </GlassPill>
            </div>
            <div className="grid divide-y divide-hairline">
              {groupEvents.length ? (
                groupEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <strong className="block truncate text-[14px] text-ink">{ev.title}</strong>
                      <span className="text-[12px] text-ink-muted tabular-nums">
                        {formatTimeRange(ev, lang)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteEvent(ev.id)}
                      aria-label={tr(lang, `Удалить ${ev.title}`, `Delete ${ev.title}`)}
                      className="text-danger hover:opacity-80 p-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="py-2 text-[13px] text-ink-muted">
                  {tr(lang, "Групповых событий пока нет", "No group events yet")}
                </p>
              )}
            </div>
          </GlassPanel>
        </div>
      )}
    </div>
  );
}
