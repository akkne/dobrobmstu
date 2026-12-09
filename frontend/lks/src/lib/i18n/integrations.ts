import type { IntegrationDirection, IntegrationJob } from "@/lib/api/integrations";
import { PortalApiError } from "@/lib/api/client";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export function directionLabel(direction: IntegrationDirection, lang: Language): string {
  const labels = {
    import_only: ["Только импорт", "Import only"],
    export_only: ["Только экспорт", "Export only"],
    bidirectional: ["В обе стороны", "Two-way sync"],
  } as const;
  const [ru, en] = labels[direction];
  return tr(lang, ru, en);
}

export function integrationStatus(status: string, lang: Language): string {
  const labels: Record<string, readonly [string, string]> = {
    validating: ["Проверяется", "Checking"],
    connected: ["Подключено", "Connected"],
    paused: ["На паузе", "Paused"],
    reauthorization_required: ["Нужно обновить доступ", "Reconnection required"],
    disconnecting: ["Отключается", "Disconnecting"],
    disconnected: ["Отключено", "Disconnected"],
    pending: ["В очереди", "Queued"],
    running: ["Выполняется", "Running"],
    retry_scheduled: ["Запланирован повтор", "Retry scheduled"],
    succeeded: ["Завершено", "Completed"],
    dead_letter: ["Требует внимания", "Needs attention"],
    cancelled: ["Отменено", "Cancelled"],
    degraded: ["Сбой синхронизации", "Sync interrupted"],
    not_found: ["Календарь недоступен", "Calendar unavailable"],
    provider_unavailable: ["Провайдер временно недоступен", "Provider temporarily unavailable"],
    revocation_unconfirmed: ["Отзыв доступа у провайдера не подтверждён", "Provider revocation could not be confirmed"],
    rate_limited: ["Провайдер ограничил частоту запросов", "Provider rate limit reached"],
    transient: ["Временная ошибка", "Temporary error"],
    permission_denied: ["Недостаточно прав", "Permission denied"],
    pending_user: ["Ожидает решения", "Needs a decision"],
    auto_resolved_with_backup: ["Создана резервная копия", "Backup saved"],
  };
  return tr(lang, ...(labels[status] ?? ["Проверьте состояние", "Check status"]));
}

export function integrationJobLabel(job: IntegrationJob, lang: Language): string {
  switch (job.kind) {
    case "discover": return tr(lang, "Поиск календарей", "Calendar discovery");
    case "disconnect_cleanup": return tr(lang, "Отключение", "Disconnect");
    case "webhook_renewal": return tr(lang, "Обновление подписки", "Subscription renewal");
    case "initial_sync": return tr(lang, "Первая синхронизация", "Initial sync");
    case "full_resync": return tr(lang, "Полная синхронизация", "Full sync");
    default: return tr(lang, "Синхронизация", "Sync");
  }
}

export function integrationError(error: unknown, lang: Language): string {
  if (error instanceof PortalApiError) {
    switch (error.code) {
      case "invalid_provider_credentials":
        return tr(lang, "Проверьте адрес Apple Account и пароль приложения.", "Check your Apple Account email and app-specific password.");
      case "invalid_input":
        return tr(lang, "Проверьте заполнение полей.", "Check the form fields.");
      case "concurrent_update":
      case "idempotency_conflict":
        return tr(lang, "Настройки изменились. Обновите данные и повторите.", "Settings changed. Refresh and retry.");
      case "unauthorized":
        return tr(lang, "Войдите в портал, чтобы продолжить.", "Sign in to continue.");
      case "forbidden":
        return tr(lang, "У подключения нет нужных прав.", "The connection lacks the required permissions.");
      case "rate_limited":
        return tr(lang, "Повторите попытку через несколько секунд.", "Try again in a few seconds.");
      case "unsupported":
        return tr(lang, "Этот календарь не поддерживает операцию.", "This calendar does not support the operation.");
      case "reauthorization_required":
        return tr(lang, "Обновите доступ к календарю.", "Reconnect to the calendar.");
    }
  }
  return tr(lang, "Интеграции временно недоступны. Повторите попытку.", "Integrations are temporarily unavailable. Try again.");
}

export function integrationDate(value: string | null | undefined, lang: Language): string {
  if (!value) return tr(lang, "Ещё не было", "Never");
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
