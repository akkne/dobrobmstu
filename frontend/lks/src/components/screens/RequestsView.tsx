"use client";

import React from "react";
import Link from "next/link";
import { Building2, RefreshCw, XCircle } from "lucide-react";
import { Chip, WorkflowStatusChip } from "@/components/ui/Badges";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { getRoom } from "@/lib/domain/calendar";
import { RETAKE_SLOTS } from "@/lib/domain/demo-data";
import { tr } from "@/lib/i18n/dictionaries";
import { formatTimeRange } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function RequestsView() {
  const {
    lang,
    effectiveRole,
    bookings,
    retakes,
    decideBooking,
    cancelBooking,
    refreshBooking,
    decideRetake,
    openDialog,
  } = usePortal();

  const canReview = effectiveRole === "admin";
  const canCancel = effectiveRole === "teacher" || effectiveRole === "lead" || effectiveRole === "admin";

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink">
            {tr(lang, "Заявки на аудитории и пересдачи", "Booking & retake requests")}
          </h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            {tr(
              lang,
              "Согласование броней, переносов и записей на пересдачу",
              "Approval queue for classroom bookings, transfers, and retakes",
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/rooms" className="btn-glass-pill">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Подбор аудиторий", "Find room")}</span>
          </Link>
          <GlassPill onClick={() => openDialog("retakes")}>
            {tr(lang, "Слоты пересдач", "Retake slots")}
          </GlassPill>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4 items-start">
        <GlassPanel className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-ink">
              {tr(lang, "Заявки на аудитории", "Classroom requests")}
            </h2>
            <Chip neutral>{bookings.length}</Chip>
          </div>

          <div className="grid divide-y divide-hairline">
            {bookings.length === 0 ? (
              <p className="py-3 text-[13px] text-ink-muted">
                {tr(
                  lang,
                  "Заявок пока нет. Подберите свободную аудиторию в разделе «Аудитории».",
                  "No booking requests yet. Pick a free slot in the Rooms section.",
                )}
              </p>
            ) : (
              bookings.map((item) => (
                <article key={item.id} className="grid gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <strong className="text-[15px] text-ink wrap-anywhere">
                        {getRoom(item.room)?.name ?? item.room} · {item.title}
                      </strong>
                      <Chip neutral>
                        {item.kind === "transfer"
                          ? tr(lang, "Перенос", "Transfer")
                          : tr(lang, "Бронь", "Booking")}
                      </Chip>
                    </div>
                    <WorkflowStatusChip status={item.status} lang={lang} />
                  </div>

                  <p className="text-[13px] text-ink-muted tabular-nums">
                    {formatTimeRange(item, lang)}
                  </p>

                  {item.decisionReason && (
                    <p className="text-[13px] text-danger font-medium">{item.decisionReason}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canReview && item.status === "pending" && (
                      <>
                        <PrimaryPill onClick={() => void decideBooking(item.id, "approve")}>
                          {tr(lang, "Подтвердить", "Approve")}
                        </PrimaryPill>
                        <GlassPill onClick={() => void decideBooking(item.id, "reject")}>
                          {tr(lang, "Отклонить", "Reject")}
                        </GlassPill>
                      </>
                    )}
                    {canCancel && (item.status === "pending" || item.status === "approved") && (
                      <DangerPill onClick={() => void cancelBooking(item.id)}>
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>{tr(lang, "Отменить", "Cancel")}</span>
                      </DangerPill>
                    )}
                    <GlassPill onClick={() => void refreshBooking(item.id)}>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr(lang, "Проверить статус", "Check status")}</span>
                    </GlassPill>
                  </div>
                </article>
              ))
            )}
          </div>
        </GlassPanel>

        <GlassPanel className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-ink">
              {tr(lang, "Заявки на пересдачу", "Retake requests")}
            </h2>
            <Chip neutral>{retakes.length}</Chip>
          </div>

          <div className="grid divide-y divide-hairline">
            {retakes.length === 0 ? (
              <p className="py-3 text-[13px] text-ink-muted">
                {tr(lang, "Заявок на пересдачу пока нет.", "No retake requests yet.")}
              </p>
            ) : (
              retakes.map((ret) => {
                const slot = RETAKE_SLOTS.find((s) => s.id === ret.slot);
                return (
                  <article key={ret.id} className="grid gap-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-[14px] text-ink">
                        {slot?.title ?? ret.slot} ({ret.group})
                      </strong>
                      <WorkflowStatusChip status={ret.status} lang={lang} />
                    </div>
                    {slot && (
                      <p className="text-[12px] text-ink-muted tabular-nums">
                        {formatTimeRange(slot, lang)} · {getRoom(slot.room)?.name ?? slot.room}
                      </p>
                    )}
                    {canReview && ret.status === "pending" && (
                      <div className="flex flex-wrap gap-2">
                        <PrimaryPill onClick={() => decideRetake(ret.id, "approve")}>
                          {tr(lang, "Подтвердить", "Approve")}
                        </PrimaryPill>
                        <GlassPill onClick={() => decideRetake(ret.id, "reject")}>
                          {tr(lang, "Отклонить", "Reject")}
                        </GlassPill>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}
