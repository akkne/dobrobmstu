import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ApiError, Gateway, type Language, type User } from "./api/client";
import type { Route } from "./navigation";

type Appearance = "system" | "light" | "dark";
export type TextPair = [string, string];

export type Settings = {
  api: Gateway;
  lang: Language;
  t: (ru: string, en: string) => string;
  theme: Appearance;
  sounds: boolean;
  pushEnabled: boolean;
  setPushEnabled: (enabled: boolean) => void;
  setSounds: (enabled: boolean) => void;
  setTheme: (theme: Appearance) => void;
  setLang: (lang: Language) => void;
};
export const SettingsContext = createContext<Settings>(null!);
export const useSettings = () => useContext(SettingsContext);

type Portal = {
  user: User;
  setUser: (user: User) => void;
  group: string | null;
  refreshAcademic: () => void;
  navigate: (route: Route) => void;
  back: () => void;
  signOut: (all?: boolean) => Promise<void>;
};
export const PortalContext = createContext<Portal>(null!);
export const usePortal = () => useContext(PortalContext);

export function errorText(error: unknown, t: Settings["t"]) {
  if (!(error instanceof ApiError)) return t("Действие не выполнено. Попробуйте ещё раз.", "The action failed. Try again.");
  const messages: Record<string, TextPair> = {
    push_configuration: ["Укажите Expo Project ID для системных уведомлений.", "Set the Expo Project ID for system notifications."],
    push_permission: ["Разрешите системные уведомления в настройках устройства.", "Allow system notifications in device settings."],
    push_disabled: ["Системная доставка выключена на сервере.", "System delivery is disabled on the server."],
    push_notice_unavailable: ["Уведомление недоступно. Обновите ленту.", "This notification is unavailable. Refresh the inbox."],
    api_configuration: ["Укажите адрес Gateway в EXPO_PUBLIC_API_URL.", "Set the Gateway address in EXPO_PUBLIC_API_URL."],
    network: ["Нет связи с порталом. Проверьте сеть и повторите.", "Can't reach the portal. Check your connection and retry."],
    invalid_credentials: ["Неверная почта или пароль.", "Incorrect email or password."],
    email_unconfirmed: ["Учётная запись ещё не активирована. Обратитесь в поддержку.", "This account is not active yet. Contact support."],
    telegram_reset_unavailable: ["Восстановление через Telegram сейчас недоступно.", "Password reset via Telegram is currently unavailable."],
    unsupported_role: ["Эта роль недоступна в мобильном приложении.", "This role cannot use the mobile app."],
    bad_response: ["Портал вернул данные в неизвестном формате.", "The portal returned an unsupported response."],
    import_file: ["Проверьте формат и размер файла. Поддерживаются JSON задач и ICS без повторений.", "Check the file format and size. Task JSON and non-recurring ICS events are supported."],
    sharing_unavailable: ["На устройстве недоступен экспорт файлов.", "File sharing is not available on this device."],
    data_not_synchronized: ["Данные группы ещё не синхронизированы с помощником.", "The assistant has not received synchronized data for this group yet."],
    avatar_file: ["Выберите файл PNG, JPEG или WebP размером до 260 КБ.", "Choose a PNG, JPEG or WebP file up to 260 KB."],
    room_unavailable: ["Аудитория занята. Обновите результаты поиска.", "This classroom is busy. Refresh the availability search."],
    idempotency_conflict: ["Параметры брони изменились. Выполните поиск ещё раз.", "The reservation changed. Search again to start a new booking."],
    attachment_invalid: ["Выберите файл с допустимым именем размером до 256 КБ.", "Choose a file up to 256 KB with a valid name."],
    invalid_input: ["Проверьте заполненные поля.", "Check the form fields."],
    study_group_not_found: ["Группа не найдена. Проверьте её название.", "Study group not found. Check the group name."],
    study_group_catalog_unavailable: ["Справочник групп недоступен. Попробуйте позже.", "The study group catalog is unavailable. Try again later."],
    invalid_preferences: ["Интервал напоминания должен быть от 0 до 1440 минут.", "Reminder lead time must be between 0 and 1440 minutes."],
    unavailable: ["Раздел временно недоступен.", "This section is temporarily unavailable."],
  };
  const defaults: Record<number, TextPair> = {
    400: messages.invalid_input, 401: ["Сеанс завершён. Войдите снова.", "Session expired. Sign in again."],
    403: ["Действие недоступно для вашей роли.", "Your role cannot perform this action."],
    404: ["Запись или маршрут недоступны.", "The record or route is unavailable."],
    409: ["Данные изменились. Обновите экран перед повтором.", "The data changed. Refresh the screen before retrying."],
    422: messages.invalid_input, 429: ["Слишком много запросов. Повторите позже.", "Too many requests. Retry later."],
  };
  const pair = messages[error.code] ?? defaults[error.status] ?? messages.unavailable;
  return [t(...pair), error.requestId].filter(Boolean).join(" · ");
}

export type Resource<T> = {
  data?: T;
  error?: unknown;
  loading: boolean;
  retry: () => void;
};

export function useResource<T>(load: () => Promise<T>, key: string, active = true): Resource<T> {
  const operation = useRef(load);
  operation.current = load;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown; loading: boolean }>({ key, loading: active });
  useEffect(() => {
    if (!active) return;
    let valid = true;
    setState((previous) => ({
      key, loading: true, data: previous.key === key ? previous.data : undefined,
    }));
    operation.current().then(
      (data) => { if (valid) setState({ key, data, loading: false }); },
      (error: unknown) => { if (valid) setState({ key, error, loading: false }); },
    );
    return () => { valid = false; };
  }, [key, active, revision]);
  const retry = useCallback(() => setRevision((value) => value + 1), []);
  return { ...(state.key === key ? state : { loading: active }), retry };
}

export function useAction() {
  const active = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const run = async (execute: () => Promise<void>) => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await execute();
    } catch (failure) {
      if (mounted.current) setError(failure);
    } finally {
      active.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return { run, busy, error, clearError: () => setError(undefined) };
}

export type Action = ReturnType<typeof useAction>;
export type Children = { children: ReactNode };
