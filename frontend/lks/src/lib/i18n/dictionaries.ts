import type { Language, LocalizedText } from "@/lib/schemas/portal";

export function tr(lang: Language, ru: string, en: string): string {
  return lang === "en" ? en : ru;
}

export function word(lang: Language, pair: LocalizedText): string {
  return Array.isArray(pair) ? (lang === "en" ? pair[1] : pair[0]) : pair;
}

export const BRAND_NAME: [string, string] = ["Burmalstu", "Burmalstu"];
export const BRAND_FULL: [string, string] = ["Burmalstu", "Burmalstu"];

export const KIND_LABELS: Record<
  "lecture" | "seminar" | "practice" | "planned" | "personal" | "retake" | "groupEvent",
  [string, string]
> = {
  lecture: ["Лекция", "Lecture"],
  seminar: ["Семинар", "Seminar"],
  practice: ["Практика", "Practice"],
  planned: ["Учебный план", "Study plan"],
  personal: ["Личное событие", "Personal event"],
  retake: ["Пересдача", "Retake"],
  groupEvent: ["Событие группы", "Group event"],
};

export const CALENDAR_VIEWS: Record<"day" | "week" | "month" | "year", [string, string]> = {
  day: ["День", "Day"],
  week: ["Неделя", "Week"],
  month: ["Месяц", "Month"],
  year: ["Год", "Year"],
};

export const ROLE_LABELS: Record<"student" | "lead" | "teacher" | "admin", [string, string]> = {
  student: ["Студент", "Student"],
  lead: ["Староста", "Group representative"],
  teacher: ["Преподаватель", "Instructor"],
  admin: ["Администратор", "Administrator"],
};

export const TASK_PRIORITIES: Record<"normal" | "high" | "low", [string, string]> = {
  normal: ["Обычный", "Normal"],
  high: ["Высокий", "High"],
  low: ["Низкий", "Low"],
};

export const EQUIPMENT_LABELS: Record<"projector" | "board" | "computers", [string, string]> = {
  projector: ["Проектор", "Projector"],
  board: ["Доска", "Board"],
  computers: ["Компьютеры", "Computers"],
};

export const WORKFLOW_STATUS: Record<
  "pending" | "approved" | "rejected" | "conflict" | "cancelled",
  [string, string]
> = {
  pending: ["На рассмотрении", "Pending"],
  approved: ["Подтверждено", "Approved"],
  rejected: ["Отклонено", "Rejected"],
  conflict: ["Время занято", "Slot unavailable"],
  cancelled: ["Отменено", "Cancelled"],
};

export const TICKET_STATUS: Record<"pending" | "in_progress" | "resolved", [string, string]> = {
  pending: ["Принято", "Received"],
  in_progress: ["В работе", "In progress"],
  resolved: ["Решено", "Resolved"],
};

export const SCREEN_TITLES: Record<string, [string, string]> = {
  overview: ["Главная", "Home"],
  calendar: ["Календарь", "Calendar"],
  study: ["Учёба", "Study"],
  curriculum: ["Учебный план", "Curriculum"],
  grades: ["Успеваемость", "Academic progress"],
  lesson: ["Учёба", "Study"],
  ai: ["AI", "AI"],
  messages: ["Мессенджер", "Messages"],
  university: ["Университет", "University"],
  news: ["Новости кампуса", "Campus news"],
  navigation: ["Навигация по кампусу", "Campus navigation"],
  profile: ["Личный кабинет", "My account"],
  settings: ["Настройки", "Settings"],
  planner: ["Распределение нагрузки", "Workload planning"],
  lead: ["Режим старосты", "Group representative"],
  room: ["Карточка аудитории", "Room details"],
  rooms: ["Подбор аудиторий", "Rooms"],
  requests: ["Заявки", "Requests"],
  tickets: ["Обращения", "Tickets"],
  search: ["Поиск по порталу", "Search portal"],
  login: ["Вход", "Sign in"],
  admin: ["Администрирование", "Administration"],
};

export const SHORT_DOCK_LABELS: Record<string, [string, string]> = {
  calendar: ["Календ.", "Calendar"],
  messages: ["Чаты", "Chats"],
  university: ["Вуз", "Campus"],
};

export function mapApiErrorMessage(code: string, lang: Language, fallback?: string): string {
  const table: Record<string, [string, string]> = {
    invalid_input: ["Проверьте введённые данные.", "Check the information you entered."],
    study_group_not_found: ["Группа не найдена. Проверьте её название.", "Study group not found. Check the group name."],
    study_group_catalog_unavailable: [
      "Справочник групп недоступен. Попробуйте позже.",
      "The study group catalog is unavailable. Try again later.",
    ],
    busy: ["Помощник занят. Повторите запрос позже.", "The assistant is busy. Try again later."],
    question_too_long: ["Сократите вопрос и повторите запрос.", "Shorten the question and try again."],
    model_unavailable: ["Модель временно недоступна.", "The model is temporarily unavailable."],
    model_invalid_response: ["Модель вернула некорректный ответ.", "The model returned an invalid response."],
    context_unavailable: ["Учебные данные временно недоступны.", "Academic data is temporarily unavailable."],
    library_unavailable: ["Поиск по библиотеке временно недоступен.", "Library search is temporarily unavailable."],
    data_not_synchronized: ["Данные ещё не синхронизированы.", "The data has not been synchronized yet."],
    data_stale: ["Данные устарели. Повторите позже.", "The data is stale. Try again later."],
    data_outside_coverage: ["На этот период нет проверенных данных.", "Verified data does not cover this period."],
    invalid_credentials: ["Неверный email или пароль.", "Invalid email or password."],
    email_unconfirmed: [
      "Электронная почта не подтверждена. Отправьте письмо повторно.",
      "Email address is not confirmed. Resend the confirmation link.",
    ],
    rate_limited: [
      "Слишком много попыток. Подождите немного и повторите.",
      "Too many attempts. Please wait and try again.",
    ],
    database_unavailable: [
      "Сервис данных временно недоступен.",
      "The data service is temporarily unavailable.",
    ],
    upstream_unavailable: [
      "Шлюз не получил ответ от сервиса.",
      "The gateway could not reach the upstream service.",
    ],
    upstream_timeout: [
      "Превышено время ожидания ответа сервера.",
      "The upstream request timed out.",
    ],
    room_unavailable: [
      "Аудитория занята в выбранное время.",
      "The room is occupied during the selected interval.",
    ],
    concurrent_update: [
      "Запись была изменена. Обновите данные и повторите действие.",
      "The record was modified concurrently. Refresh and retry.",
    ],
    idempotency_conflict: [
      "Повторный запрос содержит изменённые параметры.",
      "Idempotency key was reused with different parameters.",
    ],
    unauthorized: ["Сессия истекла. Войдите снова.", "Session expired. Please sign in again."],
    invalid_session: ["Сессия истекла. Войдите снова.", "Session expired. Please sign in again."],
    account_disabled: ["Учётная запись отключена.", "This account has been disabled."],
    forbidden: ["Недостаточно прав для этого действия.", "Action not permitted for your role."],
    not_found: ["Запрошенные данные не найдены.", "The requested data was not found."],
    revision_conflict: [
      "Запись была изменена. Обновите данные и повторите действие.",
      "The record was modified concurrently. Refresh and retry.",
    ],
    owner_unavailable: [
      "Сервис данных временно недоступен.",
      "The data service is temporarily unavailable.",
    ],
    unavailable: [
      "Не удалось получить ответ от сервера.",
      "Could not reach the server.",
    ],
    bad_response: [
      "Сервер вернул некорректный ответ.",
      "The server returned an invalid response.",
    ],
    email_in_use: [
      "Этот email уже зарегистрирован.",
      "This email address is already registered.",
    ],
  };
  const hit = table[code];
  if (hit) return tr(lang, hit[0], hit[1]);
  if (fallback) return fallback;
  return tr(lang, "Не удалось выполнить запрос.", "Could not complete the request.");
}
