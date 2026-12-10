"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PortalApiError } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";
import { StateBlock } from "@/components/ui/StateBlock";

type Labels = Record<string, readonly [string, string]>;
export const workStatusLabels = {
  new: ["В очереди", "Queued"],
  in_progress: ["В работе", "In progress"],
  waiting_requester: ["Нужно уточнение", "Waiting for requester"],
  closed: ["Закрыто", "Closed"],
} satisfies Labels;
export const priorityLabels = {
  low: ["Низкий", "Low"],
  normal: ["Обычный", "Normal"],
  high: ["Высокий", "High"],
  urgent: ["Срочный", "Urgent"],
} satisfies Labels;
export const queueLabels = {
  attention: ["Требует внимания", "Needs attention"],
  all: ["Все", "All"],
  open: ["Открытые", "Open"],
  mine: ["Мои", "Assigned to me"],
  unassigned: ["Без исполнителя", "Unassigned"],
  overdue: ["Просроченные", "Overdue"],
  access: ["Доступ к аккаунту", "Account access"],
  awaiting_reply: ["Без ответа", "Awaiting reply"],
} satisfies Labels;
export const bookingStatusLabels = {
  pending: ["Ожидает решения", "Pending decision"],
  approved: ["Подтверждена", "Approved"],
  rejected: ["Отклонена", "Rejected"],
  conflict: ["Конфликт", "Conflict"],
  cancelled: ["Отменена", "Cancelled"],
} satisfies Labels;
export const bookingKindLabels = {
  booking: ["Бронь", "Booking"],
  transfer: ["Перенос", "Transfer"],
} satisfies Labels;

export const fieldClass = "glass-inset min-h-10 w-full max-w-full min-w-0 rounded-xl px-3 py-2 text-sm text-ink";
export const panelClass = "glass-panel grid min-w-0 content-start gap-4 rounded-[22px] p-4 sm:p-5";
export const headingClass = "text-lg font-semibold tracking-tight text-ink";

export function label(lang: Language, names: Labels, key: string): string {
  return names[key]?.[lang === "ru" ? 0 : 1] ?? key;
}

export function dateTime(lang: Language, value: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function dateAt(lang: Language, value: string | null | undefined): string {
  return value ? dateTime(lang, value) : "—";
}

type Result<T> =
  | { state: "loading" }
  | { state: "error"; error: unknown }
  | { state: "ready"; data: T };

export function useAdminSource<T>(
  key: string, lang: Language, refresh: number,
  read: (key: string, lang: Language, signal: AbortSignal) => Promise<T>,
): Result<T> {
  const [delivery, setDelivery] = useState<{ key: string; refresh: number; read: typeof read; result: Result<T> }>();
  useEffect(() => {
    const controller = new AbortController();
    void read(key, lang, controller.signal).then((data) => {
      if (!controller.signal.aborted) setDelivery({ key, refresh, read, result: { state: "ready", data } });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setDelivery({ key, refresh, read, result: { state: "error", error } });
    });
    return () => controller.abort();
  }, [key, lang, read, refresh]);
  if (delivery?.key === key && delivery.refresh === refresh && delivery.read === read) return delivery.result;
  return { state: "loading" };
}

export function ErrorBlock({ error, lang, retry }: { error: unknown; lang: Language; retry?: () => void }) {
  const ru = lang === "ru";
  const apiError = error instanceof PortalApiError ? error : null;
  let message = ru ? "Источник временно недоступен." : "The source is temporarily unavailable.";
  if (apiError?.status === 401) message = ru ? "Сеанс истёк. Войдите снова." : "Your session expired. Sign in again.";
  if (apiError?.status === 403) message = ru ? "Недостаточно прав." : "You do not have permission.";
  if (apiError?.status === 400) message = ru ? "Проверьте введённые данные." : "Check the entered information.";
  if (apiError?.status === 404) message = ru ? "Запись или источник не найдены." : "The record or source was not found.";
  if (apiError?.status === 409) message = ru ? "Данные изменились. Проверьте актуальную карточку." : "The data changed. Check the latest record.";
  if (apiError?.code === "room_unavailable") message = ru ? "Интервал уже занят." : "The time slot is already occupied.";
  if (apiError?.code === "invalid_assignee") message = ru ? "Исполнитель должен быть действующим администратором." : "The assignee must be an active administrator.";
  return <StateBlock variant="error" message={message} requestId={apiError?.requestId}
    retryLabel={ru ? "Повторить" : "Retry"} onRetry={retry} />;
}

export function Source<T>({ result, lang, retry, children }: {
  result: Result<T>; lang: Language; retry?: () => void; children: (data: T) => ReactNode;
}) {
  if (result.state === "ready") return children(result.data);
  if (result.state === "loading") return <StateBlock variant="loading" message={lang === "ru" ? "Загрузка данных" : "Loading data"} />;
  return <ErrorBlock error={result.error} lang={lang} retry={retry} />;
}

export function Freshness({ lang, value }: { lang: Language; value: string }) {
  return <p className="text-xs text-ink-muted">
    {lang === "ru" ? "Данные на" : "Data as of"} <time dateTime={value}>{dateTime(lang, value)}</time>
  </p>;
}

export function CountCard({ title, value, open, attention }: {
  title: string; value: number | null; open: () => void; attention?: boolean;
}) {
  return <button type="button" onClick={open} className={
    "glass-panel grid min-h-[106px] content-between gap-3 rounded-[20px] p-4 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
  }>
    <span className="text-sm font-medium text-ink-secondary">{title}</span>
    <strong className={attention && value ? "text-3xl tabular-nums text-danger" : "text-3xl tabular-nums text-ink"}>{value ?? "—"}</strong>
  </button>;
}
