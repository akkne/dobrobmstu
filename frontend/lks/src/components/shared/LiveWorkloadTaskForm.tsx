"use client";

import { ClipboardList } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { categoryLabel } from "@/components/shared/WorkloadAnalytics";
import type { WorkloadSnapshot, WorkloadTask, WorkloadTaskInput } from "@/lib/api/workload";
import { dateInZone } from "@/lib/domain/personal-calendar";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const categories = ["homework", "prep", "other"] as const;
const priorities = ["low", "normal", "high"] as const;
const field = "min-h-11 w-full min-w-0 rounded-xl border border-hairline bg-inset px-3 py-2 text-ink focus:outline-2 focus:-outline-offset-2 focus:outline-focus aria-invalid:border-danger";
const label = "grid min-w-0 gap-2 text-sm font-medium text-ink-secondary";

export type TaskEditorContext = {
  task: WorkloadTask | null;
  offerings: WorkloadSnapshot["offerings"];
  timeZone: string;
};

type TaskFieldError = "title" | "date" | "estimate";

export function taskDueDay(task: WorkloadTask) {
  if (task.due?.kind === "date") return task.due.date;
  if (task.due?.kind === "dateTime") {
    return dateInZone(task.due.at, task.due.timeZone);
  }
  return "";
}

export function LiveWorkloadTaskForm({ task, offerings, timeZone, lang, pending, onCancel, onSave, onDelete }: TaskEditorContext & {
  lang: Language;
  pending: boolean;
  onCancel: () => void;
  onSave: (input: WorkloadTaskInput) => void;
  onDelete: () => void;
}) {
  const id = useId();
  const initialDate = task ? taskDueDay(task) : "";
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [category, setCategory] = useState<WorkloadTask["category"]>(task?.category ?? "other");
  const [priority, setPriority] = useState<WorkloadTask["priority"]>(task?.priority ?? "normal");
  const [date, setDate] = useState(initialDate);
  const [estimate, setEstimate] = useState(task?.estimatedMinutes?.toString() ?? "");
  const [offering, setOffering] = useState(task?.offeringId ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<TaskFieldError | null>(null);
  const errorMessages = {
    title: tr(lang, "Укажите название.", "Enter a title."),
    date: tr(lang, "Укажите корректную дату с 1900 по 2200 год.", "Enter a valid date from 1900 to 2200."),
    estimate: tr(lang, "Введите целое число от 1 до 10 080.", "Enter a whole number from 1 to 10,080."),
  };

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const controls = event.currentTarget.elements;
    for (const name of ["title", "date", "estimate"] as const) {
      const input = controls.namedItem(name);
      if (input instanceof HTMLInputElement && (!input.validity.valid || (name === "title" && !title.trim()))) {
        setError(name);
        input.focus();
        return;
      }
    }

    setError(null);
    onSave({
      title: title.trim(), description: description.trim() || null, category, priority,
      estimatedMinutes: estimate ? Number(estimate) : null,
      offeringId: offering === (task?.offeringId ?? "") ? undefined : offering || null,
      due: date === initialDate ? task?.due ?? null : date ? { kind: "date", date, timeZone } : null,
    });
  }

  function errorAttributes(name: TaskFieldError) {
    return error === name ? { "aria-invalid": true, "aria-describedby": `${id}-${name}-error` } : {};
  }

  function fieldError(name: TaskFieldError) {
    return error === name && (
      <p id={`${id}-${name}-error`} role="alert" className="mt-1.5 text-sm text-danger">{errorMessages[name]}</p>
    );
  }

  return (
    <GlassPanel aria-labelledby={`${id}-heading`} interactive={false} padded={false} className="overflow-hidden">
      <header className="flex items-center gap-3 border-b border-hairline bg-linear-to-r from-accent-soft to-transparent px-4 py-4 sm:px-6">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
          <ClipboardList className="size-5" aria-hidden="true" />
        </span>
        <h2 id={`${id}-heading`} className="text-lg leading-tight font-semibold">
          {task ? tr(lang, "Редактировать задачу", "Edit task") : tr(lang, "Новая задача", "New task")}
        </h2>
      </header>
      <form noValidate onSubmit={handleSubmit}>
        <fieldset disabled={pending} className="min-w-0">
          <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-6">
            <div className="grid min-w-0 content-start gap-4">
              <div>
                <label className={label}>
                  <span>
                    {tr(lang, "Название", "Title")} <span className="text-accent-text" aria-hidden="true">*</span>
                  </span>
                  <input autoFocus name="title" className={field} required maxLength={200} value={title}
                    {...errorAttributes("title")} onChange={event => {
                      setTitle(event.target.value);
                      if (error === "title") setError(null);
                    }} />
                </label>
                {fieldError("title")}
              </div>
              <label className={label}>
                {tr(lang, "Описание", "Description")}
                <textarea className={`${field} min-h-28 resize-y`} rows={3} maxLength={8000}
                  value={description} onChange={event => setDescription(event.target.value)} />
              </label>
            </div>
            <div className="grid min-w-0 content-start gap-4 rounded-2xl border border-hairline bg-hover p-3 sm:grid-cols-2 sm:p-4">
              <label className={label}>
                <span>{tr(lang, "Категория", "Category")}</span>
                <select className={field} value={category} onChange={event => setCategory(categories[event.target.selectedIndex])}>
                  {categories.map(value => <option key={value} value={value}>{categoryLabel(value, lang)}</option>)}
                </select>
              </label>
              <label className={label}>
                <span>{tr(lang, "Приоритет", "Priority")}</span>
                <select className={field} value={priority} onChange={event => setPriority(priorities[event.target.selectedIndex])}>
                  <option value="low">{tr(lang, "Низкий", "Low")}</option>
                  <option value="normal">{tr(lang, "Обычный", "Normal")}</option>
                  <option value="high">{tr(lang, "Высокий", "High")}</option>
                </select>
              </label>
              <div>
                <label className={label}>
                  <span>{tr(lang, "Срок", "Deadline")}</span>
                  <input name="date" className={field} type="date" min="1900-01-01" max="2200-12-31" value={date}
                    {...errorAttributes("date")} onChange={event => {
                      setDate(event.target.value);
                      if (error === "date") setError(null);
                    }} />
                </label>
                {fieldError("date")}
              </div>
              <div>
                <label className={label}>
                  <span>{tr(lang, "Оценка в минутах", "Estimated minutes")}</span>
                  <input name="estimate" className={field} type="number" min={1} max={10080} step={1} value={estimate}
                    {...errorAttributes("estimate")} onChange={event => {
                      setEstimate(event.target.value);
                      if (error === "estimate") setError(null);
                    }} />
                </label>
                {fieldError("estimate")}
              </div>
              <label className={`${label} sm:col-span-2`}>
                <span>{tr(lang, "Дисциплина", "Subject")}</span>
                <select className={field} value={offering} onChange={event => setOffering(event.target.value)}>
                  <option value="">{tr(lang, "Без дисциплины", "No subject")}</option>
                  {task?.offeringId && !offerings.some(course => course.id === task.offeringId) && (
                    <option value={task.offeringId}>{tr(lang, "Текущая дисциплина", "Current subject")}</option>
                  )}
                  {offerings.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-hairline px-4 py-3 sm:px-6">
            {task && <DangerPill className="mr-auto" type="button" onClick={() => confirmDelete ? onDelete() : setConfirmDelete(true)}>
              {confirmDelete ? tr(lang, "Подтвердить удаление", "Confirm deletion") : tr(lang, "Удалить задачу", "Delete task")}
            </DangerPill>}
            <GlassPill type="button" onClick={onCancel}>{tr(lang, "Отмена", "Cancel")}</GlassPill>
            <PrimaryPill type="submit">{tr(lang, "Сохранить задачу", "Save task")}</PrimaryPill>
          </div>
        </fieldset>
      </form>
    </GlassPanel>
  );
}
