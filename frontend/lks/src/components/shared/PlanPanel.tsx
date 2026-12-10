"use client";

import React from "react";
import Link from "next/link";
import { CalendarPlus, Check, ChevronRight, Sparkles } from "lucide-react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { tr } from "@/lib/i18n/dictionaries";
import { clock, dateShort, formatDuration } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function PlanPanel({ hidePreferencesLink = false }: { hidePreferencesLink?: boolean }) {
  const { lang, plan, pendingTasks, placed, openDialog, removePlan } = usePortal();

  const activePlaced = placed.filter((slot) => !slot.task.done);
  const total = pendingTasks.reduce((sum, t) => sum + t.minutes, 0);
  const matches =
    activePlaced.length === plan.slots.length &&
    plan.slots.every((item, idx) => {
      const cur = activePlaced[idx];
      return (
        cur &&
        item.task.id === cur.task.id &&
        item.day === cur.day &&
        item.start === cur.start &&
        item.end === cur.end
      );
    });
  const applied = activePlaced.length > 0 && matches;

  return (
    <GlassPanel as="aside" aria-labelledby="burmalstu-plan-title" className="flex flex-col gap-3 h-full">
      <div className="flex items-start gap-2.5">
        <Sparkles className="mt-0.5 h-[19px] w-[19px] shrink-0 text-accent" aria-hidden="true" />
        <div>
          <h2 id="burmalstu-plan-title" className="text-[19px] font-bold tracking-tight text-ink">
            {tr(lang, "План от AI", "AI study plan")}
          </h2>
          <p className="text-[13px] text-ink-muted">
            {tr(lang, "По дедлайнам из «Учёбы»", "Based on deadlines from Study")}
          </p>
        </div>
      </div>

      <div>
        <div className="tabular-num text-[26px] font-bold leading-tight tracking-tight text-ink">
          {formatDuration(total, lang)}
        </div>
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "Осталось по задачам", "Remaining on tasks")}
        </p>
      </div>

      {!hidePreferencesLink && (
        <Link
          href="/planner"
          className="inline-flex min-h-[33px] w-max items-center gap-1 text-[13px] font-semibold text-accent-text hover:opacity-80"
        >
          <span>{tr(lang, "Настроить план", "Plan preferences")}</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      {plan.slots.length > 0 && (
        <div className="grid border-t border-hairline">
          {plan.slots.map((slot, index) => (
            <button
              key={`${slot.task.id}-${slot.day}-${slot.start}-${index}`}
              type="button"
              onClick={() => openDialog("plan-task", slot.task.id)}
              className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 border-b border-hairline px-1.5 py-2.5 text-left transition-colors hover:bg-inset rounded-[10px] cursor-pointer"
            >
              <span>
                <span className="tabular-num mb-0.5 block text-[11px] text-ink-muted">
                  {dateShort(slot.day, lang)} · {clock(slot.start)}–{clock(slot.end)}
                </span>
                <strong className="block font-semibold leading-snug text-ink wrap-anywhere">
                  {slot.task.title}
                </strong>
              </span>
              <ChevronRight
                className="h-3.5 w-3.5 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      )}

      {plan.missed.length > 0 && (
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "Не удалось разместить до срока", "Could not fit before the deadline")} ·{" "}
          <span className="tabular-num">
            {formatDuration(
              plan.missed.reduce((sum, m) => sum + m.minutes, 0),
              lang,
            )}
          </span>
        </p>
      )}

      {total === 0 && (
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "Все задачи выполнены", "All tasks are complete")}
        </p>
      )}

      {plan.slots.length > 0 && (
        <div className="mt-auto pt-1">
          {applied ? (
            <GlassPill onClick={removePlan}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {tr(lang, "Убрать из календаря", "Remove from calendar")}
            </GlassPill>
          ) : (
            <PrimaryPill onClick={() => openDialog("preview-plan")}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {activePlaced.length > 0
                ? tr(lang, "Обновить окна", "Update time blocks")
                : tr(lang, "Добавить в календарь", "Add to calendar")}
            </PrimaryPill>
          )}
        </div>
      )}
    </GlassPanel>
  );
}
