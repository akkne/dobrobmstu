"use client";

import { Check, Clock3, Pencil } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { TODAY } from "@/lib/domain/demo-data";
import type { PlanSlot } from "@/lib/domain/planner";
import { tr } from "@/lib/i18n/dictionaries";
import { clock, dateShort, formatDuration } from "@/lib/i18n/format";
import type { PortalTask } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

interface TaskRowProps {
  task: Omit<PortalTask, "minutes"> & { minutes: number | null };
  groupedByDate?: boolean;
  onToggle?: (done: boolean) => void;
  onEdit?: (() => void) | null;
  pending?: boolean;
  deadline?: {
    nextSlot?: Pick<PlanSlot, "day" | "start" | "end">;
    hasUnscheduledTime: boolean;
  };
}

export function TaskRow({ task, groupedByDate = false, deadline, onToggle, onEdit, pending = false }: TaskRowProps) {
  const { lang, effectiveRole, toggleTask, openDialog } = usePortal();
  const canEdit = onEdit === undefined ? !task.ownerGroup || effectiveRole === "lead" : onEdit !== null;
  const date = task.date ? dateShort(task.date, lang) : tr(lang, "Без срока", "No deadline");
  const duration = task.minutes === null ? tr(lang, "Без оценки", "No estimate") : formatDuration(task.minutes, lang);
  const nextSlot = deadline?.nextSlot;
  const highPriority = !task.done && task.priority === "high";
  const description = [task.subject, task.description].filter(Boolean).join(" · ");
  const TaskDetails = deadline ? "div" : "label";

  return (
    <div className={deadline ? "deadline-task grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 rounded-xl border pr-1.5" : "flex min-w-0 items-center gap-1"}>
      <TaskDetails className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl ${
        deadline ? "px-3 pt-2" : "min-h-[49px] cursor-pointer px-2 py-2.5 transition-colors hover:bg-inset"
      }`}>
        {!deadline && (
          <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
            <input
              type="checkbox"
              checked={task.done}
              disabled={pending}
              onChange={(e) => onToggle ? onToggle(e.target.checked) : toggleTask(task.id, e.target.checked)}
              aria-label={task.title}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="grid h-[19px] w-[19px] place-items-center rounded-full border-[1.5px] border-placeholder bg-transparent transition-all duration-200 peer-checked:scale-105 peer-checked:border-accent-cta peer-checked:bg-accent-cta peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
            >
              {task.done && <Check className="h-3 w-3 text-accent-cta-ink stroke-[2.6]" />}
            </span>
          </span>
        )}
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="flex items-center gap-1.5 min-w-0">
            {highPriority && !groupedByDate && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-danger"
              />
            )}
            <strong className={`font-semibold ${deadline ? "line-clamp-2 text-[14px]" : groupedByDate ? "text-sm" : "block truncate"} ${task.done ? "line-through text-ink-muted" : "text-ink"}`}>
              {task.title}
            </strong>
          </span>
          {(description || (groupedByDate && highPriority)) && (
            <small className={deadline ? "block truncate text-[12px] text-ink-muted" : "block text-[13px] text-ink-muted"}>
              {groupedByDate && highPriority && (
                <span className="font-medium text-danger">
                  {tr(lang, "Высокий приоритет", "High priority")}
                  {description && <span className="text-ink-muted"> · </span>}
                </span>
              )}
              {description}
            </small>
          )}
          {!task.done && !groupedByDate && !deadline && (
            <small className="sm:hidden tabular-num block text-[12px] text-ink-muted">
              {date} · {duration}
              {task.priority === "high" ? ` · ${tr(lang, "Высокий приоритет", "High priority")}` : ""}
            </small>
          )}
        </span>
        {!task.done && groupedByDate && (
          <span className="tabular-num shrink-0 rounded-md bg-hover px-1.5 py-0.5 text-xs font-medium text-ink-secondary">
            {duration}
          </span>
        )}
        {!task.done && !groupedByDate && !deadline && (
          <span className="hidden sm:inline tabular-num shrink-0 text-right text-[12px] text-ink-muted">
            {date} · {duration}
            {task.priority === "high" ? ` · ${tr(lang, "Высокий приоритет", "High priority")}` : ""}
          </span>
        )}
      </TaskDetails>
      {canEdit && (
        <RoundButton
          ghost
          className={deadline ? "col-start-2 row-span-2 row-start-1" : ""}
          aria-label={tr(
            lang,
            `Редактировать задачу «${task.title}»`,
            `Edit task “${task.title}”`,
          )}
          disabled={pending}
          onClick={onEdit ?? (() => openDialog("edit-task", task.id))}
        >
          <Pencil className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </RoundButton>
      )}
      {deadline && (
        <div className="col-start-1 row-start-2 mb-1.5 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-0.5 px-3 text-[11px] text-accent-text">
          <span className="tabular-num">
            <time dateTime={task.date} className="font-semibold">{date}</time>
            {" · "}{duration}
            {task.date < TODAY && <span className="font-semibold text-danger"> · {tr(lang, "Просрочено", "Overdue")}</span>}
            {task.date === TODAY && <span className="font-semibold"> · {tr(lang, "Сдать сегодня", "Due today")}</span>}
            {task.priority === "high" && <> · {tr(lang, "Высокий приоритет", "High priority")}</>}
          </span>
          {nextSlot && (
            <button
              type="button"
              onClick={() => openDialog("plan-task", task.id)}
              className="tabular-num inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-md bg-accent-soft px-1.5 py-0.5 text-left font-semibold text-accent-text transition-colors hover:bg-selected"
            >
              <Clock3 className="size-3 shrink-0" aria-hidden="true" />
              <span>
                {tr(lang, "В плане", "Planned")} ·{" "}
                {nextSlot.day !== task.date && <>{dateShort(nextSlot.day, lang)} · </>}
                {clock(nextSlot.start)}–{clock(nextSlot.end)}
              </span>
            </button>
          )}
          {deadline.hasUnscheduledTime && (
            <span className="basis-full font-medium text-danger">
              {tr(lang, "Не хватает времени в плане", "Not enough time in the plan")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
