"use client";

import React from "react";
import { motion } from "framer-motion";
import { Bookmark, NotebookPen, Plus, Trash2 } from "lucide-react";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { SCREEN_TITLES, tr, word } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function NotesView() {
  const {
    lang,
    notes,
    selectedNoteId,
    setSelectedNoteId,
    toggleNoteBookmark,
    openDialog,
  } = usePortal();

  const current = notes.find((n) => n.id === selectedNoteId) ?? notes[0];

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Заметки", "Notes")}
        backHref="/"
        backLabel={word(lang, SCREEN_TITLES.overview)}
        actions={
          <PrimaryPill onClick={() => openDialog("new-note")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Новая заметка", "New note")}</span>
          </PrimaryPill>
        }
      />

      <InteractiveCard
        padded={false}
        rim
        tilt={false}
        accent="amber"
        className="overview-reveal grid grid-cols-1 md:grid-cols-[minmax(240px,30%)_1fr] overflow-hidden min-h-[460px]"
      >
        <aside className="border-b md:border-b-0 md:border-r border-hairline divide-y divide-hairline overflow-y-auto max-h-[300px] md:max-h-[540px]">
          {notes.length === 0 ? (
            <div className="p-3">
              <StateBlock
                variant="empty"
                message={tr(lang, "Заметок пока нет", "No notes yet")}
              />
            </div>
          ) : (
            notes.map((note) => {
              const selected = note.id === current?.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => setSelectedNoteId(note.id)}
                  className={`relative w-full px-4 py-3 text-left transition-colors cursor-pointer grid gap-1 ${
                    selected ? "bg-selected" : "hover:bg-hover"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="notes-active-bar"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-[14px] font-semibold text-ink">
                      {note.title}
                    </strong>
                    {note.saved && (
                      <Bookmark
                        className="h-3.5 w-3.5 shrink-0 text-accent fill-accent"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {note.subtitle && (
                    <span className="truncate text-[12px] text-ink-muted">{note.subtitle}</span>
                  )}
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {formatDay(note.date, lang, { day: "numeric", month: "short" })}
                  </span>
                </button>
              );
            })
          )}
        </aside>

        {current ? (
          <article className="p-[clamp(16px,2.2vw,26px)] grid gap-4 content-start min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
              <div className="grid gap-1 min-w-0">
                <h2 className="text-[20px] font-bold text-ink wrap-anywhere">{current.title}</h2>
                {current.subtitle && (
                  <p className="text-[14px] text-ink-secondary wrap-anywhere">{current.subtitle}</p>
                )}
                <p className="text-[12px] text-ink-muted tabular-nums">
                  {formatDay(current.date, lang, {
                    weekday: "short",
                    day: "numeric",
                    month: "long",
                  })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <GlassPill
                  onClick={() => toggleNoteBookmark(current.id)}
                  aria-pressed={Boolean(current.saved)}
                >
                  <Bookmark
                    className={`h-4 w-4 ${current.saved ? "text-accent fill-accent" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {current.saved
                      ? tr(lang, "В закладках", "Saved")
                      : tr(lang, "В закладки", "Save")}
                  </span>
                </GlassPill>
                <GlassPill onClick={() => openDialog("edit-note", current.id)}>
                  <NotebookPen className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Редактировать", "Edit")}</span>
                </GlassPill>
                <DangerPill onClick={() => openDialog("delete-note", current.id)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Удалить", "Delete")}</span>
                </DangerPill>
              </div>
            </div>

            <div className="text-[14px] leading-relaxed text-ink whitespace-pre-line wrap-anywhere">
              {current.text || tr(lang, "Текст заметки пуст.", "Note content is empty.")}
            </div>
          </article>
        ) : (
          <div className="p-6 text-[13px] text-ink-muted">
            {tr(lang, "Выберите заметку или создайте новую.", "Select a note or create a new one.")}
          </div>
        )}
      </InteractiveCard>
    </div>
  );
}
