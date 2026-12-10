"use client";

import { useState } from "react";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { categoryLabel } from "@/components/shared/WorkloadAnalytics";
import type { WorkloadSnapshot, WorkloadTask, WorkloadTaskInput } from "@/lib/api/workload";
import { dateInZone } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const categories = ["homework", "prep", "other"] as const;
const priorities = ["low", "normal", "high"] as const;
const field = "glass-inset rounded-[9px] px-2.5 py-2 w-full";

export function taskDueDay(task: WorkloadTask) {
  if (task.due?.kind === "date") return task.due.date;
  if (task.due?.kind === "dateTime") {
    return dateInZone(task.due.at, task.due.timeZone);
  }
  return "";
}

export function LiveWorkloadTaskForm({ task, offerings, timeZone, lang, pending, onCancel, onSave, onDelete }: {
  task: WorkloadTask | null;
  offerings: WorkloadSnapshot["offerings"];
  timeZone: string;
  lang: Language;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: WorkloadTaskInput) => void;
  onDelete: () => void;
}) {
  const initialDate = task ? taskDueDay(task) : "";
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [category, setCategory] = useState<WorkloadTask["category"]>(task?.category ?? "other");
  const [priority, setPriority] = useState<WorkloadTask["priority"]>(task?.priority ?? "normal");
  const [date, setDate] = useState(initialDate);
  const [estimate, setEstimate] = useState(task?.estimatedMinutes?.toString() ?? "");
  const [offering, setOffering] = useState(task?.offeringId ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  return <GlassPanel>
    <h2 className="mb-3 text-lg font-semibold">{task ? tr(lang, "Редактировать задачу", "Edit task") : tr(lang, "Новая задача", "New task")}</h2>
    <form className="grid gap-3" onSubmit={event => {
      event.preventDefault();
      if (!title.trim()) {
        setError(tr(lang, "Укажите название.", "Enter a title."));
        return;
      }
      setError("");
      onSave({
        title: title.trim(), description: description.trim() || null, category, priority,
        estimatedMinutes: estimate ? Number(estimate) : null,
        offeringId: offering === (task?.offeringId ?? "") ? undefined : offering || null,
        due: date === initialDate ? task?.due ?? null : date ? { kind: "date", date, timeZone } : null,
      });
    }}>
      <fieldset disabled={pending} className="grid gap-3">
        <label>{tr(lang, "Название", "Title")}
          <input autoFocus className={field} required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} />
        </label>
        <label>{tr(lang, "Описание", "Description")}
          <textarea className={field} rows={2} maxLength={8000} value={description} onChange={event => setDescription(event.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>{tr(lang, "Категория", "Category")}
            <select aria-label={tr(lang, "Категория", "Category")} className={field} value={category}
              onChange={event => setCategory(categories[event.target.selectedIndex])}>
              {categories.map(value => <option key={value} value={value}>{categoryLabel(value, lang)}</option>)}
            </select>
          </label>
          <label>{tr(lang, "Приоритет", "Priority")}
            <select aria-label={tr(lang, "Приоритет", "Priority")} className={field} value={priority}
              onChange={event => setPriority(priorities[event.target.selectedIndex])}>
              <option value="low">{tr(lang, "Низкий", "Low")}</option>
              <option value="normal">{tr(lang, "Обычный", "Normal")}</option>
              <option value="high">{tr(lang, "Высокий", "High")}</option>
            </select>
          </label>
          <label>{tr(lang, "Срок", "Deadline")}
            <input className={field} type="date" min="1900-01-01" max="2200-12-31" value={date} onChange={event => setDate(event.target.value)} />
          </label>
          <label>{tr(lang, "Оценка в минутах", "Estimated minutes")}
            <input className={field} type="number" min={1} max={10080} step={1} value={estimate} onChange={event => setEstimate(event.target.value)} />
          </label>
        </div>
        <label>{tr(lang, "Дисциплина", "Subject")}
          <select aria-label={tr(lang, "Дисциплина", "Subject")} className={field} value={offering}
            onChange={event => setOffering(event.target.value)}>
            <option value="">{tr(lang, "Без дисциплины", "No subject")}</option>
            {task?.offeringId && !offerings.some(course => course.id === task.offeringId) && (
              <option value={task.offeringId}>{tr(lang, "Текущая дисциплина", "Current subject")}</option>
            )}
            {offerings.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <PrimaryPill type="submit">{tr(lang, "Сохранить задачу", "Save task")}</PrimaryPill>
          <GlassPill type="button" onClick={onCancel}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
          {task && <DangerPill type="button" onClick={() => confirmDelete ? onDelete() : setConfirmDelete(true)}>
            {confirmDelete ? tr(lang, "Подтвердить удаление", "Confirm deletion") : tr(lang, "Удалить задачу", "Delete task")}
          </DangerPill>}
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  </GlassPanel>;
}
