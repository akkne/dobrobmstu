import type { CardAccent } from "@/components/ui/InteractiveCard";
import type { Language } from "@/lib/schemas/portal";

export type NewsCategory = "study" | "campus" | "science" | "events";

export interface CampusNewsArticle {
  id: string;
  titleRu: string;
  titleEn: string;
  summaryRu: string;
  summaryEn: string;
  bodyRu: string[];
  bodyEn: string[];
  category: NewsCategory;
  departmentRu: string;
  departmentEn: string;
  locationRu: string;
  locationEn: string;
  publishedAt: string;
  readMinutes: number;
  pinned?: boolean;
  tagsRu: string[];
  tagsEn: string[];
  relatedHref?: string;
  relatedLabelRu?: string;
  relatedLabelEn?: string;
  accent: CardAccent;
}

export interface LiveNewsApiItem {
  id: string;
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  publishedAt: string;
}

export const NEWS_CATEGORY_META: Record<
  NewsCategory,
  { labelRu: string; labelEn: string; accent: CardAccent }
> = {
  study: { labelRu: "Учёба", labelEn: "Study", accent: "blue" },
  campus: { labelRu: "Кампус", labelEn: "Campus", accent: "teal" },
  science: { labelRu: "Наука", labelEn: "Science", accent: "violet" },
  events: { labelRu: "События", labelEn: "Events", accent: "amber" },
};

export const DEMO_NEWS_ARTICLES: CampusNewsArticle[] = [
  {
    id: "winter-session-retakes",
    titleRu: "Зимняя сессия, рубежный контроль и слоты пересдач",
    titleEn: "Winter exams, final midterms, and retake slots",
    summaryRu:
      "Открыта предварительная запись на пересдачи и консультации кафедр перед зачётной неделей.",
    summaryEn:
      "Preliminary booking is now open for retakes and departmental consultations ahead of finals.",
    bodyRu: [
      "Учебный офис опубликовал график консультаций и предварительных окон пересдач по базовым дисциплинам первого и второго курсов.",
      "Актуальные баллы БРС доступны в разделе «Успеваемость». При сумме ниже 60 баллов вы можете сразу выбрать удобный слот пересдачи в разделе «Учёба».",
      "Напоминаем, что допуск к экзамену оформляется автоматически при сдаче всех лабораторных работ до 22 декабря.",
    ],
    bodyEn: [
      "The academic office has published the schedule for consultations and preliminary retake windows for foundational courses.",
      "Current BRS scores are available in Academic Progress. If your total score is below 60 points, you can pick an available retake slot directly in Study.",
      "Please note that exam clearance is granted automatically once all laboratory assignments are submitted by December 22.",
    ],
    category: "study",
    departmentRu: "Учебное управление",
    departmentEn: "Academic Office",
    locationRu: "Главный корпус · ауд. 216к",
    locationEn: "Main Building · Room 216k",
    publishedAt: "2026-12-09T11:20:00+03:00",
    readMinutes: 3,
    pinned: true,
    tagsRu: ["Сессия", "БРС", "Пересдачи"],
    tagsEn: ["Finals", "BRS", "Retakes"],
    relatedHref: "/grades",
    relatedLabelRu: "Проверить успеваемость",
    relatedLabelEn: "Check academic progress",
    accent: "blue",
  },
  {
    id: "campus-pass-issuance",
    titleRu: "Продление кампусных пропусков и режим прохода в корпуса",
    titleEn: "Campus pass renewal and building access hours",
    summaryRu:
      "Бюро пропусков в Главном корпусе перешло на продлённый график работы до 19:00 по будням.",
    summaryEn:
      "The pass office in the Main Building now operates with extended weekday hours until 19:00.",
    bodyRu: [
      "Для комфортного продления студенческих пропусков перед сессией бюро пропусков в Главном корпусе работает по будням с 09:30 до 19:00 без перерыва.",
      "Чтобы не стоять в очереди, проверьте расписание корпусов в навигаторе кампуса или оформите обращение в службу поддержки через портал.",
      "Доступ в Учебно-лабораторный корпус и Конгресс-холл сохраняется по действующим электронным картам до 31 января.",
    ],
    bodyEn: [
      "To avoid queues before winter finals, the Main Building pass office is open weekdays from 09:30 to 19:00 without lunch breaks.",
      "You can inspect building entrances on the Campus Navigation map or file an access ticket directly through Portal Support.",
      "Existing student smartcards remain valid for the Academic Lab Building and Congress Hall through January 31.",
    ],
    category: "campus",
    departmentRu: "Служба кампуса",
    departmentEn: "Campus Services",
    locationRu: "Главный корпус · центральный вход",
    locationEn: "Main Building · Main Entrance",
    publishedAt: "2026-12-09T09:00:00+03:00",
    readMinutes: 2,
    tagsRu: ["Пропуска", "Инфраструктура"],
    tagsEn: ["Access", "Infrastructure"],
    relatedHref: "/tickets",
    relatedLabelRu: "Обращения в службы",
    relatedLabelEn: "Support tickets",
    accent: "teal",
  },
  {
    id: "bauman-winter-hackathon",
    titleRu: "Зимний инженерный хакатон в Конгресс-холле",
    titleEn: "Winter Engineering Hackathon at Congress Hall",
    summaryRu:
      "48 часов на прототипы сервисов кампуса, ИИ-помощников и визуализацию расписания.",
    summaryEn:
      "48 hours to build campus service prototypes, AI assistants, and timetable visualizations.",
    bodyRu: [
      "С 18 по 20 декабря в Конгресс-холле (ауд. 637к и коворкинг 6 этажа) пройдёт открытый инженерный хакатон факультета ИУ.",
      "Участники смогут выбрать один из трёх треков: цифровая среда кампуса, локальные языковые модели и аналитика учебной нагрузки.",
      "Для команд открыто бронирование переговорных аудиторий на всё время мероприятия.",
    ],
    bodyEn: [
      "From December 18 to 20, Congress Hall (Room 637k and 6th-floor coworking) will host the open IU faculty engineering hackathon.",
      "Teams can choose from three tracks: smart campus digital services, local language models, and study load analytics.",
      "Dedicated project rooms are available for reservation throughout the weekend.",
    ],
    category: "events",
    departmentRu: "Факультет ИУ",
    departmentEn: "IU Faculty",
    locationRu: "Конгресс-холл · ауд. 637к",
    locationEn: "Congress Hall · Room 637k",
    publishedAt: "2026-12-08T16:45:00+03:00",
    readMinutes: 3,
    pinned: true,
    tagsRu: ["Хакатон", "Конгресс-холл", "AI"],
    tagsEn: ["Hackathon", "Congress Hall", "AI"],
    relatedHref: "/rooms",
    relatedLabelRu: "Подобрать аудиторию",
    relatedLabelEn: "Find a room",
    accent: "amber",
  },
  {
    id: "ntb-extended-hours",
    titleRu: "Читальные залы НТБ открыты до 22:00 на время подготовки",
    titleEn: "NTB library reading halls open until 22:00 for exam prep",
    summaryRu:
      "В главном читальном зале добавлены места с розетками и доступ к электронному каталогу.",
    summaryEn:
      "Additional power-equipped desks and instant digital catalog lookup are now open.",
    bodyRu: [
      "Научно-техническая библиотека продлевает работу залов самостоятельной подготовки с 10 декабря по 25 января до 22:00 по будням и до 19:00 в субботу.",
      "Найти нужные учебники и методические пособия по номеру или теме можно прямо в диалоге с AI-помощником портала.",
    ],
    bodyEn: [
      "From December 10 through January 25, the Scientific and Technical Library reading halls stay open until 22:00 on weekdays and 19:00 on Saturdays.",
      "You can search textbooks and study guides by title, author, or course directly via the portal AI Assistant.",
    ],
    category: "campus",
    departmentRu: "Библиотека НТБ",
    departmentEn: "NTB Library",
    locationRu: "Главный корпус · читальный зал",
    locationEn: "Main Building · Reading Hall",
    publishedAt: "2026-12-07T14:15:00+03:00",
    readMinutes: 2,
    tagsRu: ["Библиотека", "Подготовка"],
    tagsEn: ["Library", "Study prep"],
    relatedHref: "/ai",
    relatedLabelRu: "Спросить AI о каталоге",
    relatedLabelEn: "Ask AI about catalog",
    accent: "teal",
  },
  {
    id: "local-ai-research-seminar",
    titleRu: "Открытый семинар лаборатории локальных ИИ-систем",
    titleEn: "Open seminar at the Local AI Systems Lab",
    summaryRu:
      "Разбор архитектуры контекстного поиска по учебным данным и защиты приватности.",
    summaryEn:
      "Deep dive into contextual retrieval over academic data and privacy-preserving inference.",
    bodyRu: [
      "В пятницу в 17:00 в УЛК пройдёт открытый исследовательский семинар о применении компактных локальных моделей для университетских сервисов.",
      "Приглашаются студенты 1–4 курсов, интересующиеся распределёнными системами и прикладным ML.",
    ],
    bodyEn: [
      "This Friday at 17:00 in the Academic Lab Building, the research lab hosts an open seminar on compact local models for campus services.",
      "Undergraduate students interested in distributed systems and applied ML are welcome to attend.",
    ],
    category: "science",
    departmentRu: "Научная лаборатория",
    departmentEn: "Research Lab",
    locationRu: "УЛК · ауд. 212л",
    locationEn: "ULC · Room 212l",
    publishedAt: "2026-12-06T12:30:00+03:00",
    readMinutes: 2,
    tagsRu: ["Наука", "Семинар", "УЛК"],
    tagsEn: ["Research", "Seminar", "ULC"],
    relatedHref: "/navigation",
    relatedLabelRu: "Маршрут до УЛК",
    relatedLabelEn: "Route to ULC",
    accent: "violet",
  },
  {
    id: "scholarship-applications",
    titleRu: "Приём портфолио на повышенную академическую стипендию",
    titleEn: "Applications open for elevated academic scholarship",
    summaryRu:
      "Загрузка достижений за осенний семестр открыта до 28 декабря.",
    summaryEn:
      "Submit your fall semester academic and research achievements by December 28.",
    bodyRu: [
      "Стипендиальная комиссия начала сбор заявок на повышенную государственную академическую стипендию по учебной, научной и общественной деятельности.",
      "Для подачи достаточно прикрепить подтверждения публикаций, олимпиад и выписку текущих оценок.",
    ],
    bodyEn: [
      "The scholarship committee is accepting portfolios for elevated academic scholarships across study, research, and campus leadership.",
      "Attach certificates of competitions or publications together with your current grade summary.",
    ],
    category: "study",
    departmentRu: "Стипендиальная комиссия",
    departmentEn: "Scholarship Board",
    locationRu: "Главный корпус · ауд. 322к",
    locationEn: "Main Building · Room 322k",
    publishedAt: "2026-12-04T10:00:00+03:00",
    readMinutes: 2,
    tagsRu: ["Стипендия", "Документы"],
    tagsEn: ["Scholarship", "Documents"],
    relatedHref: "/study",
    relatedLabelRu: "Перейти в Учёбу",
    relatedLabelEn: "Open Study",
    accent: "blue",
  },
];

export function newsTitle(article: CampusNewsArticle, lang: Language): string {
  return lang === "en" ? article.titleEn : article.titleRu;
}

export function newsSummary(article: CampusNewsArticle, lang: Language): string {
  return lang === "en" ? article.summaryEn : article.summaryRu;
}

export function newsBody(article: CampusNewsArticle, lang: Language): string[] {
  return lang === "en" ? article.bodyEn : article.bodyRu;
}

export function mergeLiveNews(liveItems: LiveNewsApiItem[]): CampusNewsArticle[] {
  const categories: NewsCategory[] = ["study", "campus", "science", "events"];
  return liveItems.map((item, idx) => {
    const category = categories[idx % categories.length];
    const meta = NEWS_CATEGORY_META[category];
    const paragraphsRu = item.bodyRu
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const paragraphsEn = item.bodyEn
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      id: item.id,
      titleRu: item.titleRu,
      titleEn: item.titleEn,
      summaryRu: paragraphsRu[0] ?? item.bodyRu,
      summaryEn: paragraphsEn[0] ?? item.bodyEn,
      bodyRu: paragraphsRu.length ? paragraphsRu : [item.bodyRu],
      bodyEn: paragraphsEn.length ? paragraphsEn : [item.bodyEn],
      category,
      departmentRu: "Портал МГТУ",
      departmentEn: "BMSTU Portal",
      locationRu: "Кампус МГТУ",
      locationEn: "BMSTU Campus",
      publishedAt: item.publishedAt,
      readMinutes: Math.max(1, Math.ceil(item.bodyRu.length / 420)),
      pinned: idx === 0,
      tagsRu: [meta.labelRu],
      tagsEn: [meta.labelEn],
      relatedHref: "/university",
      relatedLabelRu: "Раздел Университет",
      relatedLabelEn: "University hub",
      accent: meta.accent,
    };
  });
}
