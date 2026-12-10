"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ErrorBlock, fieldClass } from "@/components/admin/shared";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import {
  removeLessonGrade, saveLessonGrade,
  type AssessmentKind, type GradebookLesson, type LessonGrade,
} from "@/lib/api/grades";
import { PortalApiError } from "@/lib/api/client";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export function GradeForm({ studentId, lesson, kind, initial, canDelete, lang, onChange, onReload, onBusy }: {
  studentId: string;
  lesson: GradebookLesson;
  kind: AssessmentKind;
  initial: LessonGrade | undefined;
  canDelete: boolean;
  lang: Language;
  onChange: (grade: LessonGrade | undefined) => void;
  onReload: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [points, setPoints] = useState(initial?.value ?? "");
  const [maxPoints, setMaxPoints] = useState(initial?.scale ?? "");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<"saved" | "deleted" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function submit(action: "save" | "delete"): Promise<void> {
    if (active.current) return;
    if (action === "delete" && !initial) return;
    const request = new AbortController();
    active.current = request;
    setError(null);
    setNotice(null);
    setPending(true);
    onBusy(true);
    try {
      if (action === "delete" && initial) {
        await removeLessonGrade(lesson, initial, lang, request.signal);
        if (request.signal.aborted) return;
        onChange(undefined);
        setPoints("");
        setMaxPoints("");
        setNotice("deleted");
      } else {
        const updated = await saveLessonGrade(lesson, studentId, kind, {
          points: Number(points), maxPoints: Number(maxPoints), revision: initial?.revision ?? 0,
        }, lang, request.signal);
        if (request.signal.aborted) return;
        onChange(updated);
        setPoints(updated.value);
        setMaxPoints(updated.scale);
        setNotice("saved");
      }
    } catch (failure) {
      if (!request.signal.aborted) setError(failure);
    } finally {
      active.current = null;
      if (!request.signal.aborted) {
        setPending(false);
        setConfirm(false);
        onBusy(false);
      }
    }
  }

  function save(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submit("save");
  }

  const stale = error instanceof PortalApiError && [404, 409].includes(error.status);
  return (
    <form onSubmit={save} className="grid gap-2">
      <fieldset disabled={pending || stale || confirm} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end">
        <label className="grid gap-1 text-sm">
          {tr(lang, "Баллы", "Points")}
          <input required type="number" min="0" max={maxPoints || "100"} step="0.01" value={points}
            className={`${fieldClass} min-w-0 tabular-nums sm:w-24`}
            onChange={event => { setPoints(event.target.value); setNotice(null); }} />
        </label>
        <label className="grid gap-1 text-sm">
          {tr(lang, "Максимум баллов", "Maximum points")}
          <input required type="number" min="0.01" max="100" step="0.01" value={maxPoints}
            className={`${fieldClass} min-w-0 tabular-nums sm:w-32`}
            onChange={event => { setMaxPoints(event.target.value); setNotice(null); }} />
        </label>
        <PrimaryPill type="submit" loading={pending}>{tr(lang, "Сохранить оценку", "Save grade")}</PrimaryPill>
        {canDelete && initial && <GlassPill onClick={() => setConfirm(true)}>
          {tr(lang, "Удалить оценку", "Delete grade")}
        </GlassPill>}
      </fieldset>
      {confirm && <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">{tr(lang, "Удалить выставленную оценку?", "Delete this grade?")}</span>
        <DangerPill disabled={pending} onClick={() => void submit("delete")}>{tr(lang, "Подтвердить удаление", "Confirm deletion")}</DangerPill>
        <GlassPill disabled={pending} onClick={() => setConfirm(false)}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
      </div>}
      {error != null && <ErrorBlock lang={lang} error={error} retry={stale ? onReload : undefined} />}
      {notice && <p role="status" className="text-sm text-ink-muted">
        {notice === "saved" ? tr(lang, "Оценка сохранена.", "Grade saved.") : tr(lang, "Оценка удалена.", "Grade deleted.")}
      </p>}
    </form>
  );
}
