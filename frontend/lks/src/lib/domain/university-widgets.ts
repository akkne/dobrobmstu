import type { UniversityWidgetMeta } from "@/lib/schemas/portal";

export const UNIVERSITY_WIDGETS: UniversityWidgetMeta[] = [
  {
    id: "campus-map",
    icon: "map",
    title: ["Карта кампуса", "Campus map"],
    description: ["Корпуса и ориентиры", "Buildings and landmarks"],
  },
  {
    id: "booking",
    icon: "calendar-plus",
    title: ["Бронирование аудиторий", "Classroom reservation"],
    description: ["Поиск свободных аудиторий и бронирование", "Find and reserve available classrooms"],
  },
  {
    id: "faculty",
    icon: "user",
    title: ["Преподаватели", "Faculty"],
    description: ["Преподаватели и их занятия", "Instructors and their classes"],
  },
];
