import { tr, word } from "@/lib/i18n/dictionaries";
import { dateLabel, formatTimeRange } from "@/lib/i18n/format";
import {
  DEMO_NOW_CLOCK,
  EQUIPMENT_LABELS_MAP,
  TODAY,
} from "@/lib/domain/assistant-helpers";
import { ROOM_CATALOG, UNIVERSITY_WIDGETS } from "@/lib/domain/demo-data";
import type { AssistantAction, Language, Lesson, LocalizedText, PortalTask } from "@/lib/schemas/portal";

export interface OfflineAssistantReply {
  title: string;
  line?: string;
  room?: string;
  source?: string;
  targetRoute?: string;
  lessonId?: string;
  widgetId?: string;
  roomId?: string;
  action?: AssistantAction;
}

export function buildPresetAssistantAnswer(params: {
  index: number;
  question: LocalizedText;
  lang: Language;
  group: string;
  lessons: Lesson[];
  pendingTasks: PortalTask[];
}): OfflineAssistantReply {
  const { index, question, lang, group, lessons, pendingTasks } = params;
  if (index === 2) {
    const first = [...pendingTasks].sort((a, b) => a.date.localeCompare(b.date))[0];
    return {
      title: first ? first.title : tr(lang, "Все задачи выполнены.", "All tasks are complete."),
      line: first
        ? tr(lang, `Сдать до ${dateLabel(first.date, lang)}`, `Due ${dateLabel(first.date, lang)}`)
        : undefined,
      source: tr(lang, "Учёба", "Study"),
      targetRoute: "/study",
    };
  }
  if (index === 3) {
    return {
      title: tr(
        lang,
        "Могу подсказать расписание, аудиторию или ближайший дедлайн.",
        "I can look up the timetable, a classroom or the next deadline.",
      ),
    };
  }

  const scheduleSource = tr(lang, `Расписание ${group}`, `${group} schedule`);
  const query = word(lang, question).toLowerCase();
  const words = query.match(/[а-яёa-z0-9]{5,}/gi) ?? [];
  const named = lessons.find((item) =>
    words.some((w) =>
      item.title
        .toLowerCase()
        .split(/[^а-яёa-z0-9]+/i)
        .some((part) => part.length >= 5 && part.slice(0, 5) === w.slice(0, 5)),
    ),
  );
  const next =
    named ??
    lessons
      .filter((item) => item.status !== "cancelled")
      .filter((item) => item.day > TODAY || (item.day === TODAY && item.start >= DEMO_NOW_CLOCK))
      .sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start))[0];

  if (!next) {
    return {
      title: tr(lang, "Предстоящих занятий в расписании нет.", "There are no upcoming classes."),
      source: scheduleSource,
      targetRoute: "/calendar",
    };
  }
  return {
    title: named
      ? next.title
      : tr(lang, `Следующая пара — ${next.title}.`, `Next class — ${next.title}.`),
    line: `${next.day === TODAY ? tr(lang, "Сегодня", "Today") : dateLabel(next.day, lang)}, ${next.start}–${next.end}`,
    room: next.room ?? tr(lang, "Онлайн", "Online"),
    source: scheduleSource,
    lessonId: next.id,
  };
}

export function buildContextualAssistantAnswer(params: {
  question: LocalizedText;
  lang: Language;
  group: string;
  lessons: Lesson[];
  pendingTasks: PortalTask[];
  campusOnly?: boolean;
}): OfflineAssistantReply {
  const { question, lang, group, lessons, pendingTasks, campusOnly = false } = params;
  const query = word(lang, question).toLowerCase();

  // Facility / malfunction -> draft ticket preview
  if (/не работа|сломал|неисправ|почин|broken|malfunction|repair/i.test(query)) {
    const room = ROOM_CATALOG.find(
      (item) => query.includes(item.name.toLowerCase()) || query.includes(item.id),
    );
    const location = room
      ? `${room.name} (${word(lang, room.location)})`
      : tr(lang, "Не указано в запросе", "Not specified");
    return {
      title: tr(
        lang,
        "Подготовил черновик обращения в техническую службу.",
        "Prepared a support request draft.",
      ),
      line: location,
      source: tr(lang, "Обращения", "Support requests"),
      action: {
        kind: "create_ticket",
        service: tr(lang, "IT и техническая служба", "IT & Facilities Support"),
        location,
        description: word(lang, question),
      },
    };
  }

  const room = ROOM_CATALOG.find(
    (item) => query.includes(item.name.toLowerCase()) || query.includes(item.id),
  );
  if (room) {
    return {
      title: tr(lang, `Аудитория ${room.name}`, `Room ${room.name}`),
      line: `${word(lang, room.location)} · ${room.capacity} ${tr(lang, "мест", "seats")} · ${room.equipment.map((eq) => word(lang, EQUIPMENT_LABELS_MAP[eq])).join(", ")}`,
      source: tr(lang, "Карточка аудитории", "Room details"),
      roomId: room.id,
    };
  }

  const services: Array<[RegExp, string, string]> = [
    [
      /брон|booking|reserv/i,
      "booking",
      tr(
        lang,
        "Найди свободное помещение по времени, вместимости и оборудованию. Заявку может подать преподаватель или староста.",
        "Filter available rooms by time, capacity and equipment. An instructor or group representative can request a booking.",
      ),
    ],
    [
      /документ|памятк|document|guide/i,
      "documents",
      tr(
        lang,
        "В документах доступны памятка студента, задание к семинару и файл расписания.",
        "Documents includes the student guide, seminar assignment and timetable file.",
      ),
    ],
    [
      /команд|хакатон|team|hackathon/i,
      "teams",
      tr(
        lang,
        "Подбери студентов по навыкам, интересам и направлению обучения.",
        "Find students by skill, interest and field of study.",
      ),
    ],
    [
      /обращ|учебн. офис|support|academic office/i,
      "requests",
      tr(
        lang,
        "В «Обращениях» можно посмотреть пример запроса в учебный офис.",
        "Support requests shows a sample request to the academic office.",
      ),
    ],
    [
      /кампус|корпус|карт|campus|building|map/i,
      "campus-map",
      tr(
        lang,
        "Схема показывает корпуса и главный вход в демоверсии.",
        "The sample map shows campus buildings and the main entrance.",
      ),
    ],
  ];

  const matchedService = services.find(([pattern]) => pattern.test(query));
  if (matchedService) {
    const [, widgetId, title] = matchedService;
    const widget = UNIVERSITY_WIDGETS.find((item) => item.id === widgetId);
    return {
      title,
      source: widget ? word(lang, widget.title) : widgetId,
      widgetId,
    };
  }

  const instructor = lessons.find(
    (item) =>
      item.teacher &&
      item.teacher !== item.room &&
      item.teacher
        .toLowerCase()
        .split(" ")
        .some((name) => name.length > 3 && query.includes(name.slice(0, -1))),
  );
  if (instructor) {
    return {
      title: instructor.teacher ?? "",
      line: `${instructor.title} · ${formatTimeRange(instructor, lang)}`,
      source: tr(lang, "Профиль преподавателя", "Faculty profile"),
      lessonId: instructor.id,
      targetRoute: `faculty:${instructor.id}`,
    };
  }

  if (/преподавател|instructor|faculty/i.test(query)) {
    return {
      title: tr(
        lang,
        "Преподаватели и их занятия собраны в разделе «Университет».",
        "Faculty and their classes are listed under University.",
      ),
      source: tr(lang, "Преподаватели", "Faculty"),
      widgetId: "faculty",
    };
  }

  if (campusOnly) {
    return {
      title: tr(
        lang,
        "Уточни, какой сервис нужен: карта кампуса, документы, бронирование аудитории, обращения или поиск команды.",
        "Which service do you need: campus map, documents, room booking, support requests or team search?",
      ),
    };
  }

  if (/пересдач|retake/i.test(query)) {
    return {
      title: tr(
        lang,
        "Даты пересдач и заявки доступны в «Учёбе».",
        "Retake dates and requests are available in Study.",
      ),
      source: tr(lang, "Пересдачи", "Retakes"),
      targetRoute: "retakes",
    };
  }

  if (/сда|зада|дз|дедлайн|due|task|homework/i.test(query)) {
    return buildPresetAssistantAnswer({
      index: 2,
      question,
      lang,
      group,
      lessons,
      pendingTasks,
    });
  }

  if (
    /пар[аыуе]|пары|заняти|аудитор|расписани|следующ|когда|где|class|schedule|room|next|when|where/i.test(
      query,
    ) ||
    lessons.some((item) => query.includes(item.title.toLowerCase()))
  ) {
    return buildPresetAssistantAnswer({
      index: 1,
      question,
      lang,
      group,
      lessons,
      pendingTasks,
    });
  }

  return buildPresetAssistantAnswer({
    index: 3,
    question,
    lang,
    group,
    lessons,
    pendingTasks,
  });
}
