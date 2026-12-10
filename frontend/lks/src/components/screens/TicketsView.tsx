"use client";

import React, { useState } from "react";
import { CheckCircle2, Edit3, Send, Ticket } from "lucide-react";
import { Chip, TicketStatusChip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { tr } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function TicketsView() {
  const { lang, tickets, submitTicket } = usePortal();

  const services = [
    tr(lang, "Учебный офис", "Academic office"),
    tr(lang, "ИТ-поддержка", "IT support"),
    tr(lang, "АХО / эксплуатация", "Facilities"),
    tr(lang, "Библиотека", "Library"),
  ];

  const [service, setService] = useState(services[0] ?? "Учебный офис");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [draftPreview, setDraftPreview] = useState<{
    service: string;
    location: string;
    description: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePreview = (e: React.FormEvent) => {
    e.preventDefault();
    const loc = location.trim();
    const desc = description.trim();
    if (!loc || !desc) return;
    setDraftPreview({ service, location: loc, description: desc });
  };

  const handleConfirm = async () => {
    if (!draftPreview || submitting) return;
    setSubmitting(true);
    try {
      await submitTicket(draftPreview);
      setDraftPreview(null);
      setLocation("");
      setDescription("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Обращения в службы", "Support tickets")}
        subtitle={tr(
          lang,
          "Заявка отправляется после проверки черновика и подтверждения",
          "Tickets require reviewing the draft preview before final submission",
        )}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-4 items-start">
        <GlassPanel className="grid gap-4">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
            <Ticket className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Новое обращение", "New support request")}</span>
          </h2>

          {draftPreview ? (
            <div className="glass-inset rounded-[16px] p-4 grid gap-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-accent-text">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Предпросмотр черновика", "Draft preview")}</span>
              </div>
              <dl className="grid gap-2 text-[14px]">
                <div>
                  <dt className="text-[12px] text-ink-muted">{tr(lang, "Служба", "Service")}</dt>
                  <dd className="font-semibold text-ink">{draftPreview.service}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-ink-muted">{tr(lang, "Корпус / аудитория", "Location")}</dt>
                  <dd className="font-medium text-ink wrap-anywhere">{draftPreview.location}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-ink-muted">{tr(lang, "Описание", "Description")}</dt>
                  <dd className="text-ink wrap-anywhere">{draftPreview.description}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2 pt-1">
                <PrimaryPill onClick={() => void handleConfirm()} loading={submitting}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Подтвердить и отправить", "Confirm & submit")}</span>
                </PrimaryPill>
                <GlassPill onClick={() => setDraftPreview(null)}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  <span>{tr(lang, "Изменить", "Edit")}</span>
                </GlassPill>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePreview} className="grid gap-3">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Служба университета", "University service")}
                <select
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                >
                  {services.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Местоположение / аудитория", "Building / room")}
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={tr(lang, "Например: Главный корпус, ауд. 322к", "E.g. Main building, room 322k")}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>

              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Что нужно сделать", "Issue description")}
                <textarea
                  required
                  rows={4}
                  maxLength={400}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr(lang, "Опишите проблему или запрос...", "Describe the issue or request...")}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>

              <div>
                <PrimaryPill type="submit">
                  {tr(lang, "Предпросмотр черновика", "Preview draft")}
                </PrimaryPill>
              </div>
            </form>
          )}
        </GlassPanel>

        <GlassPanel className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-ink">
              {tr(lang, "История обращений", "Ticket history")}
            </h2>
            <Chip neutral className="tabular-num">
              {tickets.length}
            </Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {tickets.length === 0 ? (
              <StateBlock
                variant="empty"
                message={tr(lang, "Обращений пока нет.", "No support tickets yet.")}
              />
            ) : (
              tickets.map((ticket) => (
                <article key={ticket.id} className="grid gap-1.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-[15px] text-ink">{ticket.service}</strong>
                    <TicketStatusChip status={ticket.status} lang={lang} />
                  </div>
                  <p className="text-[13px] text-ink-secondary wrap-anywhere">{ticket.location}</p>
                  <p className="text-[13px] text-ink wrap-anywhere">{ticket.description}</p>
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {formatDay(ticket.createdAt.slice(0, 10), lang, {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </article>
              ))
            )}
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}
