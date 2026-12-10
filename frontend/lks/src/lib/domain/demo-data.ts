import type {
  ContactThread,
  GroupPost,
  Lesson,
  PortalNote,
  PortalTask,
  RetakeSlotEntry,
  RoomCatalogEntry,
  TeamCatalogEntry,
  TicketRecord,
  UniversityWidgetMeta,
} from "@/lib/schemas/portal";

export const TODAY = "2026-12-09";
export const DEMO_NOW_CLOCK = "14:56";
export const DEMO_GROUPS = ["ИУ5-12/4", "ИУ5-12/5"] as const;
export const DEMO_DAYS = [
  "2026-12-07",
  "2026-12-08",
  TODAY,
  "2026-12-10",
  "2026-12-11",
] as const;

export const DEMO_PROFILE = {
  name: ["Артём", "Artyom"] as [string, string],
  role: ["Студент", "Student"] as [string, string],
};

export const AFFECTED_LESSONS: Record<
  string,
  { status: "cancelled" | "moved"; previous?: string }
> = {
  "history-tue": { status: "cancelled" },
  "geometry-thu": { status: "moved", previous: "13:35–15:05" },
};

export const COMPACT_TITLES: Record<string, string> = {
  "Физическая культура": "Физкультура",
  "Физическая культура и спорт": "Физкультура",
  "Математический анализ": "Мат. анализ",
  "Алгоритмизация и программирование": "Алгоритмизация",
};

const RAW_LESSONS: Array<
  [string, number, string, string, string, "lecture" | "seminar" | "practice", string | null, string?, string?]
> = [
  ["sport-mon", 0, "09:25", "10:55", "Физическая культура", "practice", "Измайлово"],
  ["geometry-mon", 0, "11:50", "13:20", "Начертательная геометрия", "seminar", "111п, 113п"],
  ["analysis-mon", 0, "14:05", "15:35", "Аналитическая геометрия", "lecture", "115к"],
  ["calculus-tue", 1, "08:30", "10:00", "Математический анализ", "seminar", "216к"],
  ["calculus-lecture", 1, "10:10", "11:40", "Математический анализ", "lecture", "115к"],
  ["history-tue", 1, "12:25", "13:55", "История России", "lecture", "322к"],
  [
    "sport",
    2,
    "11:00",
    "12:20",
    "Физическая культура и спорт",
    "practice",
    "Кафедра ФВ",
    "Кафедра ФВ",
    "Общая физическая подготовка",
  ],
  [
    "programming",
    2,
    "12:50",
    "14:20",
    "Алгоритмизация и программирование",
    "seminar",
    null,
    "Алексей Воронов",
    "Массивы и сортировка",
  ],
  [
    "informatics",
    2,
    "15:10",
    "16:40",
    "Теоретическая информатика",
    "lecture",
    "Конгресс-холл, ауд. 637к",
    "Борис Горячкин",
    "Конечные автоматы",
  ],
  ["intro", 3, "11:50", "13:20", "Введение в специальность", "seminar", "903.3"],
  ["geometry-thu", 3, "14:05", "15:35", "Начертательная геометрия", "lecture", "221к"],
  ["history-thu", 3, "16:20", "17:50", "История России", "seminar", "216к"],
  ["programming-fri", 4, "11:50", "13:20", "Алгоритмизация и программирование", "practice", "401м"],
  ["informatics-fri", 4, "14:05", "15:35", "Теоретическая информатика", "seminar", "618к"],
  ["geometry-fri", 4, "15:55", "17:25", "Аналитическая геометрия", "lecture", "521к"],
];

export const INITIAL_LESSONS: Lesson[] = RAW_LESSONS.map(
  ([id, dayIdx, start, end, title, kind, room, teacher, topic]) => {
    const affected = AFFECTED_LESSONS[id];
    return {
      id,
      day: DEMO_DAYS[dayIdx],
      start,
      end,
      title,
      kind,
      room,
      teacher: teacher ?? null,
      topic: topic ?? null,
      status: affected?.status ?? "scheduled",
      previousTime: affected?.previous ?? null,
    };
  },
);

export const ALTERNATIVE_LESSONS: Lesson[] = [
  {
    id: "math-b",
    day: DEMO_DAYS[0],
    start: "10:10",
    end: "11:40",
    title: "Математический анализ",
    kind: "lecture",
    room: "527к",
  },
  {
    id: "programming-b",
    day: TODAY,
    start: "15:10",
    end: "16:40",
    title: "Алгоритмизация и программирование",
    kind: "seminar",
    room: "322к",
    teacher: "Алексей Воронов",
    topic: "Массивы и сортировка",
  },
  {
    id: "history-b",
    day: DEMO_DAYS[3],
    start: "16:20",
    end: "17:50",
    title: "История России",
    kind: "lecture",
    room: "216к",
  },
  {
    id: "geometry-b",
    day: DEMO_DAYS[4],
    start: "11:50",
    end: "13:20",
    title: "Начертательная геометрия",
    kind: "practice",
    room: "221к",
  },
];

export function createInitialTasks(): PortalTask[] {
  return [
    {
      id: "program",
      title: "Сдать практику по программированию",
      description: "Проверить код и прикрепить файл",
      subject: "Алгоритмизация и программирование",
      date: DEMO_DAYS[2],
      minutes: 105,
      done: false,
      group: "homework",
      priority: "normal",
    },
    {
      id: "math",
      title: "Решить задачи по матанализу",
      description: "Решить задачи 3–5 из конспекта",
      subject: "Математический анализ",
      date: DEMO_DAYS[3],
      minutes: 75,
      done: false,
      group: "homework",
      priority: "normal",
    },
    {
      id: "seminar",
      title: "Подготовиться к семинару",
      description: "Повторить тему и записать вопросы",
      subject: "Теоретическая информатика",
      date: DEMO_DAYS[4],
      minutes: 50,
      done: false,
      group: "prep",
      priority: "normal",
    },
    {
      id: "download",
      title: "Скачать расписание",
      description: "Сохранить файл для просмотра офлайн",
      date: TODAY,
      minutes: 10,
      done: true,
      group: "other",
      priority: "normal",
    },
  ];
}

export function createInitialGroupPosts(): GroupPost[] {
  return [
    {
      id: "post-seed-1",
      title: "Сбор группы в пятницу после 3-й пары в ауд. 637к",
      group: DEMO_GROUPS[0],
      createdAt: "2026-12-09T10:15:00+03:00",
    },
    {
      id: "post-seed-2",
      title: "Семинар по программированию сегодня проходит в онлайн-формате",
      group: DEMO_GROUPS[0],
      createdAt: "2026-12-09T09:00:00+03:00",
    },
  ];
}

export function createInitialTickets(): TicketRecord[] {
  return [
    {
      id: "demo-ticket-1",
      service: "Учебный офис",
      location: "Главный корпус",
      description: "Доступ к учебным материалам",
      status: "pending",
      createdAt: "2026-12-09T09:30:00+03:00",
    },
    {
      id: "demo-ticket-2",
      service: "Учебный офис",
      location: "Главный корпус, каб. 214",
      description: "Справка об обучении готова к выдаче",
      status: "resolved",
      createdAt: "2026-12-09T11:20:00+03:00",
    },
  ];
}

export function createInitialContacts(): ContactThread[] {
  return [
    {
      id: "office",
      name: ["Учебный офис", "Academic office"],
      initials: ["УО", "AO"],
      preview: ["Обновление расписания", "Schedule update"],
      time: ["10:24", "10:24"],
      unread: true,
      messages: [
        {
          id: "m-office-1",
          text: [
            "Занятие по программированию сегодня пройдёт онлайн. Ссылка на конференцию — в разделе «Учёба».",
            "Today’s programming class will be online. You’ll find the conference link in Study.",
          ],
          time: "10:24",
        },
        {
          id: "m-office-2",
          text: ["Спасибо, увидел!", "Thanks, I saw it!"],
          time: "10:26",
          own: true,
        },
      ],
    },
    {
      id: "tutor",
      name: ["Куратор группы", "Group tutor"],
      initials: ["КГ", "GT"],
      preview: ["Встреча группы", "Group meeting"],
      time: ["Вчера", "Yesterday"],
      unread: true,
      messages: [
        {
          id: "m-tutor-1",
          text: [
            "Напоминаю про встречу группы в пятницу после занятий.",
            "A reminder about Friday’s group meeting after class.",
          ],
          time: "18:40",
        },
      ],
    },
    {
      id: "irina",
      name: ["Ирина Волкова", "Ирина Волкова"],
      initials: ["ИВ", "ИВ"],
      preview: ["Материалы к семинару", "Seminar materials"],
      time: ["09:17", "09:17"],
      unread: false,
      messages: [
        {
          id: "m-irina-1",
          text: [
            "К семинару повторите свойства пределов и разберите задачи 3–5.",
            "For the seminar, review the properties of limits and work on problems 3–5.",
          ],
          time: "09:17",
        },
      ],
    },
  ];
}

export function createInitialNotes(): PortalNote[] {
  return [
    {
      id: "calculus",
      title: "Математический анализ",
      subtitle: "Пределы и непрерывность",
      text: "Повторить свойства пределов\nРазобрать примеры с лекции\nРешить задачи 3–5",
      date: TODAY,
    },
    {
      id: "english",
      title: "Семинар по английскому",
      subtitle: "Обсудить тему презентации",
      text: "Подготовить два варианта темы и примеры для обсуждения.",
      date: DEMO_DAYS[1],
    },
    {
      id: "project",
      title: "Идеи для проекта",
      subtitle: "Варианты тем и распределение задач",
      text: "Сверить идеи на встрече группы. Записать, кто за что отвечает.",
      date: DEMO_DAYS[0],
    },
  ];
}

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
    title: ["Бронирование аудитории", "Room booking"],
    description: ["Интервалы и статусы заявок", "Time slots and booking status"],
  },
  {
    id: "faculty",
    icon: "user",
    title: ["Преподаватели", "Faculty"],
    description: ["Преподаватели и их занятия", "Instructors and their classes"],
  },
  {
    id: "qr-codes",
    icon: "qr-code",
    title: ["Аудитория по QR-кодам", "Room by QR codes"],
    description: ["Навигация по кампусу", "Campus navigation"],
  },
  {
    id: "documents",
    icon: "file-text",
    title: ["Документы", "Documents"],
    description: ["Памятки, задания и расписание", "Guides, assignments and timetable"],
  },
  {
    id: "requests",
    icon: "ticket",
    title: ["Обращения", "Support requests"],
    description: ["Запросы в службы университета", "Requests to university services"],
  },
  {
    id: "teams",
    icon: "users",
    title: ["Поиск команды", "Find a team"],
    description: ["Навыки, интересы и направления", "Skills, interests and fields of study"],
  },
  {
    id: "campus-question",
    icon: "sparkles",
    title: ["Задать вопрос", "Ask a question"],
    description: ["Вопросы об университетских сервисах", "Questions about campus services"],
  },
];

export const QUICK_PROMPTS: Array<[string, string]> = [
  ["Когда следующая пара?", "When is my next class?"],
  ["Где находится аудитория?", "Where is the classroom?"],
  ["Что нужно сдать?", "What’s due next?"],
];

export const ROOM_CATALOG: RoomCatalogEntry[] = [
  {
    id: "637k",
    name: "637к",
    location: ["Конгресс-холл, 6 этаж", "Congress Hall, floor 6"],
    capacity: 44,
    equipment: ["projector", "board"],
    accessible: true,
  },
  {
    id: "322k",
    name: "322к",
    location: ["Главный корпус, 3 этаж", "Main building, floor 3"],
    capacity: 24,
    equipment: ["projector", "computers"],
    accessible: true,
  },
  {
    id: "216k",
    name: "216к",
    location: ["Учебный корпус, 2 этаж", "Academic building, floor 2"],
    capacity: 18,
    equipment: ["board"],
    accessible: false,
  },
];

export const RETAKE_SLOTS: RetakeSlotEntry[] = [
  {
    id: "math",
    title: "Математический анализ",
    day: "2026-12-14",
    start: "12:00",
    end: "13:00",
    room: "216k",
  },
  {
    id: "theory",
    title: "Теоретическая информатика",
    day: "2026-12-15",
    start: "16:00",
    end: "17:00",
    room: "637k",
  },
];

export const TEAM_CATALOG: TeamCatalogEntry[] = [
  {
    id: "team-1",
    title: ["Мария Соколова", "Maria Sokolova"],
    skill: ["Дизайн интерфейсов", "UI design"],
    interest: ["Кампус и карты", "Campus and maps"],
    field: ["Информатика", "Computer science"],
    project: ["Гид по кампусу", "Campus guide"],
  },
  {
    id: "team-2",
    title: ["Илья Смирнов", "Ilya Smirnov"],
    skill: ["Python и базы данных", "Python and databases"],
    interest: ["Боты и автоматизация", "Bots and automation"],
    field: ["Прикладная математика", "Applied mathematics"],
    project: ["Учебный бот", "Study bot"],
  },
  {
    id: "team-3",
    title: ["Анна Миронова", "Anna Mironova"],
    skill: ["Аналитика данных", "Data analysis"],
    interest: ["Хакатоны и исследования", "Hackathons and research"],
    field: ["Информатика", "Computer science"],
    project: ["Анализ расписания", "Schedule analysis"],
  },
];

export const DOCUMENTS_LIST: Array<{
  id: "guide" | "assignment" | "schedule";
  format: "PDF" | "DOCX" | "ICS";
  title: [string, string];
}> = [
  { id: "guide", format: "PDF", title: ["Памятка студента", "Student guide"] },
  { id: "assignment", format: "DOCX", title: ["Задание к семинару", "Seminar assignment"] },
  { id: "schedule", format: "ICS", title: ["Расписание группы", "Group schedule"] },
];

export const ASSIGNMENT_DOCX_BASE64 =
  "UEsDBBQAAAAIAAAAiV340OLv3wAAAGwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbJWQu1LDMBBF+3yFRi1jyVAwTMZ2Ch4lUI" +
  "QP2JHWtga9RquE8PesHZKCjlJzz96j3W53Cl4csZBLsZe3qpUCo0nWxamXH/uX5kHuhk23/85IgtlIvZxrzVutycwYgFTKGDkZ" +
  "UwlQ+VkmncF8woT6rm3vtUmxYqxNXTrksBGie8IRDr6K5xMnZ3VBT1I8ntlF10vI2TsDlXN9jPaPqPmVKJ5cGZpdphsGpF4lb7" +
  "xWcRbFO5T6CoEb9VcqVttkDoEtamH/pUzj6Axe55e2XJJBIr5X8OqaBHDx8pVOr9cbfgBQSwMEFAAAAAgAAACJXTzDyG+oAAAA" +
  "HQEAAAsAAABfcmVscy8ucmVsc42POw7CMBBE+5zC2p5sQoEQwkmDkNKicADL3jgR8Ue2+d0eFxQEUVDu7Mwbzb59mJndKMTJWQ" +
  "51WQEjK52arOZw7o+rLbRNsT/RLFK2xHHykeWMjRzGlPwOMcqRjIil82TzZ3DBiJTPoNELeRGacF1VGwyfDGgKxhZY1ikOoVM1" +
  "sP7p6R+8G4ZJ0sHJqyGbfrR8OTJZBE2Jw90FheotlxkLmFfiYmbzAlBLAwQUAAAACAAAAIld1nQ3tdYBAAAWAwAAEQAAAHdvcm" +
  "QvZG9jdW1lbnQueG1sjVLNbtNAEL73KUZ7J5s0JQpR7V4QNyRE4QEce2Jb8u5au0tMOaVwAIkjSBx5BSuq1dCSVOIJ1q/AkzBr" +
  "J/QCUg87O3/7zew3c3r2VhSwRG1yJQM2GgwZoIxVkss0YK9fPXs0ZWBsJJOoUBIDdoGGnYVHp9UsUfEbgdICIUgzqwKWWVvOOD" +
  "dxhiIyA1WipNhCaRFZMnXKK6WTUqsYjaECouDHw+GEiyiXLDwCINS5Si682hllSEJ34kV3zbmX5h1Us2VUBGx8zMjD/8Zt6L65" +
  "2l3R2bqNa8DdQHvpGveTrK2r21X7ATico8hlpCGiNlLpP+ExbI/UyfIfPRD4d7dz6/a927Urt6G78ehrcv5oL8lcuxrcHcUaaq" +
  "Fxtz4b3Aa8p/20f+Gu+w7bjxQZ/159eUwp7ppapfQt4d3R0xtKrQcP6+olLnOswGYIxG2J2uZoQC2gyEVuDdDwwKhi2YXnBQqz" +
  "L7vQSnTPpLJoHljNc+AZIGZ/UdNfO3J3dGr/O88Lfe+2/Uw0P0WhgGaPOo8K8394g7Ht51em5362tEuj0ZPhhJGekT6ZjqeM9w" +
  "nPaW4EpEryn5wMfYrO08zem3NlrRL3doGLQ7Rfln09v3D8sHFeO2x0+AdQSwECFAMUAAAACAAAAIld+NDi798AAABsAQAAEwAA" +
  "AAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAAAAiV08w8hvqAAAAB0BAAALAAAAAAAAAAAAAA" +
  "CAARABAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAAAAiV3WdDe11gEAABYDAAARAAAAAAAAAAAAAACAAeEBAAB3b3JkL2RvY3Vt" +
  "ZW50LnhtbFBLBQYAAAAAAwADALkAAADmAwAAAAA=";

export const QR_MATRICES: Record<string, string> = {
  "637k":
    "111111100100101111111/100000100111001000001/101110101101001011101/101110100101101011101/101110100010001011101/100000100000001000001/111111101010101111111/000000001100100000000/111011111111111000100/100111010100101100110/011010101110110111011/110001010100100110010/010100101010101011101/000000001100101000000/111111101000110110111/100000101111100110001/101110101111101000110/101110100110101010110/101110101100111011001/100000101101110010010/111111101000010000111",
  "322k":
    "111111100100101111111/100000100111001000001/101110101101001011101/101110100101101011101/101110100010001011101/100000100000001000001/111111101010101111111/000000001101100000000/111011111110111000100/011011000010101100110/111111100110110111011/010000001111100110010/010101100100101011101/000000001000101000000/111111101100110110111/100000101000100110001/101110101110101000110/101110100000101010110/101110101100111011001/100000101111110010010/111111101110010000111",
  "216k":
    "111111100100101111111/100000100111001000001/101110101101001011101/101110100101101011101/101110100010001011101/100000100000001000001/111111101010101111111/000000001101100000000/111011111111111000100/010111001110101100110/011011110100110111011/110001000100000110010/100111100110101011101/000000001000101000000/111111101000110110111/100000101111100110001/101110101010101000110/101110100000101010110/101110101110111011001/100000101011110010010/111111101110010000111",
};
