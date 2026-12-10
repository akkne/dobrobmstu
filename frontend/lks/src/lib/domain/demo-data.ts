import type {
  ContactThread,
  DirectoryPerson,
  Lesson,
  PortalTask,
  RetakeSlotEntry,
  RoomCatalogEntry,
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

export const DEMO_PEOPLE: DirectoryPerson[] = [
  {
    id: "student-sokolov",
    fullName: "Соколов Артём Дмитриевич",
    displayName: "Артём Соколов",
    role: "student",
    groupId: "ИУ5-12/4",
    groupName: "ИУ5-12/4",
    studyMode: "fullTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "sokolov.ad@bmstu.example",
    bio: [
      "Студент 1 курса, интересуюсь алгоритмами и системным программированием.",
      "1st-year student interested in algorithms and systems programming.",
    ],
  },
  {
    id: "student-kuznetsova",
    fullName: "Кузнецова Мария Алексеевна",
    displayName: "Мария Кузнецова",
    role: "student",
    groupId: "ИУ5-12/4",
    groupName: "ИУ5-12/4",
    studyMode: "fullTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "kuznetsova.ma@bmstu.example",
    bio: [
      "Участница студенческого научного общества, дежурная по лабораторным.",
      "Student research society member and lab coordinator.",
    ],
  },
  {
    id: "lead-morozova",
    fullName: "Морозова Екатерина Сергеевна",
    displayName: "Екатерина Морозова",
    role: "lead",
    groupId: "ИУ5-12/4",
    groupName: "ИУ5-12/4",
    leadGroupId: "ИУ5-12/4",
    studyMode: "fullTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "morozova.es@bmstu.example",
    bio: [
      "Староста группы ИУ5-12/4: расписание, посещаемость и организационные вопросы.",
      "Group representative for ИУ5-12/4: schedule updates, attendance, and coordination.",
    ],
  },
  {
    id: "student-orlov",
    fullName: "Орлов Дмитрий Игоревич",
    displayName: "Дмитрий Орлов",
    role: "student",
    groupId: "ИУ5-12/5",
    groupName: "ИУ5-12/5",
    studyMode: "fullTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "orlov.di@bmstu.example",
  },
  {
    id: "student-belova",
    fullName: "Белова Анна Владимировна",
    displayName: "Анна Белова",
    role: "student",
    groupId: "ИУ5-12/5",
    groupName: "ИУ5-12/5",
    studyMode: "partTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "belova.av@bmstu.example",
  },
  {
    id: "lead-smirnov",
    fullName: "Смирнов Никита Олегович",
    displayName: "Никита Смирнов",
    role: "lead",
    groupId: "ИУ5-12/5",
    groupName: "ИУ5-12/5",
    leadGroupId: "ИУ5-12/5",
    studyMode: "fullTime",
    faculty: "ИУ — Информатика и системы управления",
    contactEmail: "smirnov.no@bmstu.example",
    bio: [
      "Староста группы ИУ5-12/5. Помогаю с объявлениями и переносами занятий.",
      "Group representative for ИУ5-12/5. Helping with announcements and schedule changes.",
    ],
  },
  {
    id: "teacher-voronov",
    fullName: "Воронов Алексей Сергеевич",
    displayName: "Алексей Воронов",
    role: "teacher",
    department: "ИУ5 — Системы обработки информации и управления",
    officeRoom: "322к",
    disciplines: ["Алгоритмизация и программирование", "Структуры данных"],
    contactEmail: "voronov.as@bmstu.example",
    scheduleTeacherId: "teacher-voronov",
    bio: [
      "Консультации по лабораторным работам по средам после 4 пары.",
      "Lab consultations on Wednesdays after the 4th period.",
    ],
  },
  {
    id: "teacher-goryachkin",
    fullName: "Горячкин Борис Сергеевич",
    displayName: "Борис Горячкин",
    role: "teacher",
    department: "ИУ5 — Системы обработки информации и управления",
    officeRoom: "637к",
    disciplines: ["Теоретическая информатика", "Конечные автоматы"],
    contactEmail: "goryachkin.bs@bmstu.example",
    scheduleTeacherId: "teacher-goryachkin",
  },
  {
    id: "irina",
    fullName: "Волкова Ирина Андреевна",
    displayName: "Ирина Волкова",
    role: "teacher",
    department: "ФН12 — Математическое моделирование",
    officeRoom: "216к",
    disciplines: ["Математический анализ", "Линейная алгебра"],
    contactEmail: "volkova.ia@bmstu.example",
    scheduleTeacherId: "teacher-volkova",
    bio: [
      "Семинары и разбор типовых расчётов для 1 курса.",
      "Seminars and problem-set reviews for 1st-year groups.",
    ],
  },
  {
    id: "tutor",
    fullName: "Куратор группы ИУ5-12/4",
    displayName: "Куратор группы",
    role: "teacher",
    department: "Деканат ИУ",
    officeRoom: "221к",
    disciplines: ["Кураторские часы", "Введение в специальность"],
    contactEmail: "tutor-iu5@bmstu.example",
  },
  {
    id: "office",
    fullName: "Учебный офис",
    displayName: "Учебный офис",
    role: "service",
    department: "Учебное управление МГТУ",
    officeRoom: "115к",
    contactEmail: "office@bmstu.example",
    bio: [
      "Справки, расписание, онлайн-ссылки и поддержка учебного процесса.",
      "Certificates, schedule updates, conference links, and academic support.",
    ],
  },
];

export function createInitialContacts(): ContactThread[] {
  return [
    {
      id: "office",
      name: ["Учебный офис", "Academic office"],
      initials: ["УО", "AO"],
      preview: ["Обновление расписания", "Schedule update"],
      time: ["10:24", "10:24"],
      unread: true,
      peer: DEMO_PEOPLE.find((p) => p.id === "office") ?? null,
      messages: [
        {
          id: "m-office-1",
          text: [
            "Занятие по программированию сегодня пройдёт онлайн. Ссылка на конференцию — в разделе «Учёба».",
            "Today’s programming class will be online. You’ll find the conference link in Study.",
          ],
          time: "10:24",
          sentAt: `${TODAY}T10:24:00+03:00`,
        },
        {
          id: "m-office-2",
          text: ["Спасибо, увидел!", "Thanks, I saw it!"],
          time: "10:26",
          sentAt: `${TODAY}T10:26:00+03:00`,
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
      peer: DEMO_PEOPLE.find((p) => p.id === "tutor") ?? null,
      messages: [
        {
          id: "m-tutor-1",
          text: [
            "Напоминаю про встречу группы в пятницу после занятий.",
            "A reminder about Friday’s group meeting after class.",
          ],
          time: "18:40",
          sentAt: "2026-12-08T18:40:00+03:00",
        },
      ],
    },
    {
      id: "irina",
      name: ["Волкова Ирина Андреевна", "Irina Volkova"],
      initials: ["ИВ", "IV"],
      preview: ["Материалы к семинару", "Seminar materials"],
      time: ["09:17", "09:17"],
      unread: false,
      peer: DEMO_PEOPLE.find((p) => p.id === "irina") ?? null,
      messages: [
        {
          id: "m-irina-1",
          text: [
            "К семинару повторите свойства пределов и разберите задачи 3–5.",
            "For the seminar, review the properties of limits and work on problems 3–5.",
          ],
          time: "09:17",
          sentAt: `${TODAY}T09:17:00+03:00`,
        },
      ],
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
    title: ["Бронирование аудиторий", "Classroom reservation"],
    description: ["Поиск свободных аудиторий и бронирование", "Find and reserve available classrooms"],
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
    title: ["QR-коды", "QR codes"],
    description: ["Навигация по кампусу", "Campus navigation"],
  },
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
