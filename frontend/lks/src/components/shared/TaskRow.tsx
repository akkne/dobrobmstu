"use client";

import React from "react";
import { Check, Pencil } from "lucide-react";
import { RoundButton } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import { dateShort, formatDuration } from "@/lib/i18n/format";
import type { PortalTask } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function TaskRow({ task }: { task: PortalTask }) {
  const { lang, effectiveRole, toggleTask, openDialog } = usePortal();
  const canEdit = !task.ownerGroup || effectiveRole === "lead";

  return (
    <div className="min-w-0 py-1 first:pt-0 last:pb-0">
      <div
        className={`group relative z-[1] flex min-h-[54px] w-full min-w-0 items-center gap-2 rounded-[12px] transition-colors duration-150 hover:bg-inset ${
          canEdit ? "pl-3 pr-2" : "px-3"
        }`}
      >
        <label className="flex min-h-[54px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5">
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
              <strong className={`block truncate font-semibold ${task.done ? "line-through text-ink-muted" : "text-ink"}`}>
                {task.title}
              </strong>
            </span>
            {(task.subject || task.description) && (
              <small className="block text-[13px] text-ink-muted">
                {[task.subject, task.description].filter(Boolean).join(" · ")}
              </small>
            )}
          </span>
          {!task.done && (
            <span className="tabular-num shrink-0 text-right text-[12px] text-ink-muted">
              {dateShort(task.date, lang)} · {formatDuration(task.minutes, lang)}
              {task.priority === "high" ? ` · ${tr(lang, "Высокий приоритет", "High priority")}` : ""}
            </span>
          )}
        </label>
        {canEdit && (
          <RoundButton
            ghost
            className="hover:bg-selected/70"
            aria-label={tr(
              lang,
              `Редактировать задачу «${task.title}»`,
              `Edit task “${task.title}”`,
            )}
            onClick={() => openDialog("edit-task", task.id)}
          >
            <Pencil className="h-4 w-4 text-ink-muted transition-colors group-hover:text-ink" aria-hidden="true" />
          </RoundButton>
        )}
      </div>
    </div>
  );
}
