import type { Recipient } from "./api/messenger";
import type { Lesson, Room, Task, Note } from "./api/contracts";
import type { User } from "./api/client";

export type Route =
  | { name: "overview" | "study" | "ai" | "messages" | "university" |
    "profile" | "settings" | "groups" | "notifications" | "noticeSettings" | "search" |
    "notes" | "tasks" | "grades" | "requests" | "retakes" | "lead" |
    "teachers" | "teams" | "classroomReservation" | "exchange" | "documents" | "qr" | "portalPages" }
  | { name: "workload" | "curriculum"; week?: string }
  | { name: "planner"; prompt?: string; week?: string; compose?: boolean }
  | { name: "calendar"; day?: string; mode?: "day" | "week" | "month" | "year" }
  | { name: "lesson"; lesson: Lesson }
  | { name: "room"; id: string }
  | { name: "rooms"; transfer?: Lesson }
  | { name: "chat"; id: string; title: string; legacy?: boolean; peer?: Recipient }
  | { name: "task"; task?: Task; day?: string; groupTask?: boolean }
  | { name: "note"; note?: Note }
  | { name: "event"; day: string; id?: string; prompt?: string; groupEvent?: boolean }
  | { name: "booking"; room: Room; day: string; start: string; end: string; lessonId?: string }
  | { name: "tickets"; draft?: { service: string; location: string; description: string } }
  | { name: "teacher"; teacher: { id: string; displayName: string; disciplines: string[]; department?: string; officeRoomId?: string | null } };

export type Screen = Route["name"];
export const titles: Record<Screen, [string, string]> = {
  overview: ["Главная", "Home"], calendar: ["Календарь", "Calendar"],
  study: ["Учёба", "Study"], ai: ["ИИ-помощник", "AI assistant"],
  messages: ["Мессенджер", "Messages"], university: ["Университет", "University"],
  profile: ["Профиль", "Profile"], settings: ["Настройки", "Settings"],
  groups: ["Учебная группа", "Study group"], notifications: ["Уведомления", "Notifications"],
  noticeSettings: ["Настройки уведомлений", "Notification preferences"], search: ["Поиск", "Search"],
  notes: ["Заметки", "Notes"], tasks: ["Задачи", "Tasks"], grades: ["Успеваемость", "Academic progress"],
  curriculum: ["Учебный план", "Curriculum"], workload: ["Распределение нагрузки", "Workload distribution"],
  planner: ["Планировщик", "Planner"], rooms: ["Аудитории", "Rooms"],
  requests: ["Мои заявки", "My requests"], retakes: ["Пересдачи", "Retakes"],
  lead: ["Старосте", "Group representative"], teachers: ["Преподаватели", "Instructors"],
  teams: ["Команды", "Teams"], tickets: ["Обращения", "Support tickets"],
  exchange: ["Импорт и экспорт", "Import and export"], documents: ["Документы", "Documents"],
  qr: ["Сканировать QR", "Scan QR"], lesson: ["Занятие", "Class"],
  room: ["Аудитория", "Room"], chat: ["Диалог", "Conversation"],
  task: ["Задача", "Task"], note: ["Заметка", "Note"], event: ["Событие", "Event"],
  booking: ["Заявка на аудиторию", "Room request"], teacher: ["Преподаватель", "Instructor"],
  portalPages: ["Все разделы сайта", "All website sections"],
  classroomReservation: ["Быстрое бронирование", "Instant classroom reservation"],
};

export function allowed(role: User["role"], route: Route) {
  if (route.name === "classroomReservation") return role === "teacher";
  if (route.name === "booking") return role === "teacher" || (role === "lead" && !route.lessonId);
  if (route.name === "rooms" && route.transfer) return role === "teacher";
  if (route.name === "lead" || (route.name === "event" && route.groupEvent) ||
    (route.name === "task" && route.groupTask)) return role === "lead";
  return true;
}
