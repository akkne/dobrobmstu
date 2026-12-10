"use client";

import { Video } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LessonGradebook } from "@/components/gradebook/LessonGradebook";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { PortalApiError } from "@/lib/api/client";
import { createLessonConference, saveLessonMaterials, type LessonMaterials, type TeachingLesson } from "@/lib/api/teaching";
import { localTime } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

type Operation = "save" | "conference";

function failureMessage(lang: Language, operation: Operation, code: string): string {
  switch (code) {
    case "unauthorized":
      return tr(lang, "Войдите снова.", "Sign in again.");
    case "not_found":
    case "forbidden":
      return tr(lang, "Доступ к занятию изменился. Обновите расписание.", "Access to the class has changed. Refresh the schedule.");
    case "revision_conflict":
      return tr(lang, "Материалы уже изменились. Загрузите сохранённую версию.", "The materials have changed. Reload the saved version.");
    case "validation_error":
      return tr(lang, "Проверьте введённые материалы.", "Check the materials you entered.");
    case "active_room_exists":
      return tr(lang, "У вас уже есть активная конференция.", "You already have an active conference.");
    case "room_closed":
      return tr(lang, "Конференция этого занятия завершена.", "The conference for this class has ended.");
    default:
      return operation === "save"
        ? tr(lang, "Не удалось сохранить материалы.", "Could not save the materials.")
        : tr(lang, "Не удалось создать конференцию.", "Could not create the conference.");
  }
}

export function TeachingLessonCard({ lesson, lang, onRefresh }: { lesson: TeachingLesson; lang: Language; onRefresh: () => void }) {
  const heading = useId();
  const [materials, setMaterials] = useState(lesson.materials);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState<{ operation: Operation; code: string } | null>(null);
  const [showGradebook, setShowGradebook] = useState(false);
  const gradebookId = useId();
  const [saved, setSaved] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const edit = (field: keyof Omit<LessonMaterials, "revision">, value: string) => {
    setMaterials(previous => ({ ...previous, [field]: value }));
    setSaved(false);
  };

  async function run(next: Operation) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setOperation(next);
    setError(null);
    let navigating = false;
    try {
      if (next === "save") {
        const updated = await saveLessonMaterials(lesson.id, materials, lang, request.signal);
        if (request.signal.aborted) return;
        setMaterials(updated);
        setSaved(true);
      } else {
        const destination = await createLessonConference(lesson, lang, request.signal);
        if (request.signal.aborted) return;
        location.assign(destination);
        navigating = true;
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        const code = failure instanceof PortalApiError ? failure.code : "unavailable";
        setError({ operation: next, code });
      }
    } finally {
      if (!navigating) {
        active.current = null;
        if (!request.signal.aborted) setOperation(null);
      }
    }
  }

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run("save");
  };
  const fieldClass = "glass-inset w-full rounded-lg px-3 py-2 font-normal text-ink";

  return (
    <article aria-labelledby={heading} className="glass-inset grid min-w-0 gap-3 rounded-xl px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <p className="text-sm text-ink-muted tabular-nums">
            <time dateTime={lesson.startsAt}>{localTime(lesson.startsAt)}</time>
            {" – "}
            <time dateTime={lesson.endsAt}>{localTime(lesson.endsAt)}</time>
            {lesson.room && ` · ${lesson.room}`}
          </p>
          <h4 id={heading} className="break-words font-semibold">{lesson.title}</h4>
          <p className="break-words text-sm text-ink-muted">
            {lesson.groups.map(group => group.name).join(", ")}
          </p>
        </div>
        <PrimaryPill disabled={operation !== null} loading={operation === "conference"} onClick={() => void run("conference")}>
          <Video className="size-4" aria-hidden="true" />
          {tr(lang, "Создать конференцию", "Create conference")}
        </PrimaryPill>
      </div>
      <details className="border-t border-hairline pt-2">
        <summary className="cursor-pointer rounded text-sm font-semibold text-accent-text">
          {materials.revision > 0
            ? tr(lang, "Редактировать материалы занятия", "Edit class materials")
            : tr(lang, "Добавить материалы занятия", "Add class materials")}
        </summary>
        <form className="mt-3 grid gap-3" onSubmit={save}>
          <fieldset disabled={operation !== null} className="grid gap-3 text-sm font-medium">
            <label className="grid gap-1">
              {tr(lang, "Тема занятия", "Class topic")}
              <input className={fieldClass} value={materials.topic ?? ""} maxLength={200} onChange={e => edit("topic", e.target.value)} />
            </label>
            <label className="grid gap-1">
              {tr(lang, "Описание занятия", "Class description")}
              <textarea className={fieldClass} value={materials.description ?? ""} maxLength={4000} rows={3} onChange={e => edit("description", e.target.value)} />
            </label>
            <label className="grid gap-1">
              {tr(lang, "Домашнее задание", "Homework")}
              <textarea className={fieldClass} value={materials.homework ?? ""} maxLength={4000} rows={3} onChange={e => edit("homework", e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <GlassPill type="submit">{tr(lang, "Сохранить", "Save")}</GlassPill>
              {saved && <p role="status" className="text-sm text-ink-muted">{tr(lang, "Материалы сохранены", "Materials saved")}</p>}
            </div>
          </fieldset>
        </form>
      </details>
      <div className="grid justify-items-start gap-3 border-t border-hairline pt-2">
        <GlassPill aria-expanded={showGradebook} aria-controls={gradebookId} onClick={() => setShowGradebook(value => !value)}>
          {tr(lang, "Оценки за пару", "Class grades")}
        </GlassPill>
        <div id={gradebookId} className="w-full" hidden={!showGradebook}>
          {showGradebook && <LessonGradebook lessonId={lesson.id} lang={lang} canDelete={false} />}
        </div>
      </div>
      {error && <div className="grid justify-items-start gap-1">
        <p role="alert" className="text-sm text-danger">{failureMessage(lang, error.operation, error.code)}</p>
        {["revision_conflict", "not_found", "forbidden"].includes(error.code) && (
          <GlassPill onClick={onRefresh}>{tr(lang, "Обновить расписание", "Refresh schedule")}</GlassPill>
        )}
      </div>}
    </article>
  );
}
