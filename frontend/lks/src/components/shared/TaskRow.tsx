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
  task: PortalTask;
  deadline?: {
    nextSlot?: Pick<PlanSlot, "day" | "start" | "end">;
    hasUnscheduledTime: boolean;
  };
}

export function TaskRow({ task, deadline }: TaskRowProps) {
  const { lang, effectiveRole, toggleTask, openDialog } = usePortal();
  const canEdit = !task.ownerGroup || effectiveRole === "lead";
  const date = dateShort(task.date, lang);
  const duration = formatDuration(task.minutes, lang);
  const nextSlot = deadline?.nextSlot;

  return (
    <div className={deadline ? "deadline-task grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 rounded-xl border pr-1.5" : "flex min-w-0 items-center gap-1"}>
      <label className={`flex min-h-[49px] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2 ${
        deadline ? "py-2" : "py-2.5 transition-colors hover:bg-inset"
      }`}>
        <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            checked={task.done}
            onChange={(e) => toggleTask(task.id, e.target.checked)}
            aria-label={task.title}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="grid h-[19px] w-[19px] place-items-center rounded-full border-[1.5px] border-placeholder bg-transparent transition-all duration-200 peer-checked:scale-105 peer-checked:border-accent-cta peer-checked:bg-accent-cta peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
          >
            {task.done && <Check className="h-3 w-3 text-white stroke-[2.6]" />}
          </span>
        </span>
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="flex items-center gap-1.5 min-w-0">
            {!task.done && task.priority === "high" && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-danger"
              />
            )}
            <strong className={`block truncate font-semibold ${deadline ? "text-[14px]" : ""} ${task.done ? "line-through text-ink-muted" : "text-ink"}`}>
              {task.title}
            </strong>
          </span>
          {(task.subject || task.description) && (
            <small className={deadline ? "block truncate text-[12px] text-ink-muted" : "block text-[13px] text-ink-muted"}>
              {[task.subject, task.description].filter(Boolean).join(" · ")}
            </small>
          )}
          {deadline && (
            <small className="tabular-num flex flex-wrap items-baseline gap-x-1 text-[11px] text-accent-text">
              <time dateTime={task.date} className="font-semibold">{date}</time>
              <span>· {duration}</span>
              {task.date < TODAY && <span className="font-semibold text-danger">· {tr(lang, "Просрочено", "Overdue")}</span>}
              {task.date === TODAY && <span className="font-semibold">· {tr(lang, "Сдать сегодня", "Due today")}</span>}
              {task.priority === "high" && <span>· {tr(lang, "Высокий приоритет", "High priority")}</span>}
            </small>
          )}
        </span>
        {!task.done && !deadline && (
          <span className="tabular-num shrink-0 text-right text-[12px] text-ink-muted">
            {date} · {duration}
            {task.priority === "high" ? ` · ${tr(lang, "Высокий приоритет", "High priority")}` : ""}
          </span>
        )}
      </label>
      {canEdit && (
        <RoundButton
          ghost
          aria-label={tr(
            lang,
            `Редактировать задачу «${task.title}»`,
            `Edit task “${task.title}”`,
          )}
          onClick={() => openDialog("edit-task", task.id)}
        >
          <Pencil className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </RoundButton>
      )}
      {(nextSlot || deadline?.hasUnscheduledTime) && (
        <div className="col-span-2 ml-[2.375rem] grid justify-items-start gap-0.5 pb-2 text-[11px]">
          {nextSlot && (
            <button
              type="button"
              onClick={() => openDialog("plan-task", task.id)}
              className="tabular-num inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-md bg-accent-soft px-1.5 py-0.5 text-left font-semibold text-accent-text transition-colors hover:bg-selected"
            >
              <Clock3 className="size-3 shrink-0" aria-hidden="true" />
              <span>
                {tr(lang, "В плане", "Planned")} · {dateShort(nextSlot.day, lang)} · {clock(nextSlot.start)}–{clock(nextSlot.end)}
              </span>
            </button>
          )}
          {deadline?.hasUnscheduledTime && (
            <span className="font-medium text-danger">
              {tr(lang, "Не хватает времени в плане", "Not enough time in the plan")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
