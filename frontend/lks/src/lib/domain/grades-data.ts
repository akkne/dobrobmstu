import type { CardAccent } from "@/components/ui/InteractiveCard";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export type SemesterId = "fall-2026" | "spring-2026";
export type ControlType = "exam" | "graded_credit" | "credit";
export type AssessmentStatus = "graded" | "in_progress" | "upcoming" | "attention";

export interface GradeAssessment {
  id: string;
  titleRu: string;
  titleEn: string;
  earned: number;
  max: number;
  date: string;
  status: AssessmentStatus;
}

export interface SubjectGrade {
  id: string;
  semester: SemesterId;
  subjectRu: string;
  subjectEn: string;
  teacherRu: string;
  teacherEn: string;
  controlType: ControlType;
  credits: number;
  score: number;
  maxScore: number;
  grade5: 5 | 4 | 3 | 2 | "pass" | "pending";
  accent: CardAccent;
  updatedAt: string;
  hasRetake?: boolean;
  assessments: GradeAssessment[];
}

export interface LiveGradeApiItem {
  gradeId: string;
  offeringId: string;
  subject: string;
  assessmentId: string;
  value: string;
  scale: string;
  assessedAt: string;
}

export const DEMO_SUBJECT_GRADES: SubjectGrade[] = [
  {
    id: "calculus",
    semester: "fall-2026",
    subjectRu: "Математический анализ",
    subjectEn: "Mathematical Analysis",
    teacherRu: "Ирина Волкова",
    teacherEn: "Irina Volkova",
    controlType: "exam",
    credits: 5,
    score: 88,
    maxScore: 100,
    grade5: 5,
    accent: "blue",
    updatedAt: "2026-12-08",
    hasRetake: true,
    assessments: [
      {
        id: "calc-rk1",
        titleRu: "Модуль 1 · Пределы и непрерывность (РК-1)",
        titleEn: "Module 1 · Limits & Continuity (Quiz 1)",
        earned: 27,
        max: 30,
        date: "2026-10-18",
        status: "graded",
      },
      {
        id: "calc-dz",
        titleRu: "Домашние задания и типовые расчёты",
        titleEn: "Homework & problem sets",
        earned: 23,
        max: 25,
        date: "2026-11-24",
        status: "graded",
      },
      {
        id: "calc-rk2",
        titleRu: "Модуль 2 · Дифференциальное исчисление (РК-2)",
        titleEn: "Module 2 · Differential Calculus (Quiz 2)",
        earned: 24,
        max: 25,
        date: "2026-12-08",
        status: "graded",
      },
      {
        id: "calc-exam",
        titleRu: "Посещаемость и активность на семинарах",
        titleEn: "Seminar attendance & activity",
        earned: 14,
        max: 20,
        date: "2026-12-09",
        status: "in_progress",
      },
    ],
  },
  {
    id: "programming",
    semester: "fall-2026",
    subjectRu: "Алгоритмизация и программирование",
    subjectEn: "Algorithms & Programming",
    teacherRu: "Алексей Воронов",
    teacherEn: "Alexey Voronov",
    controlType: "exam",
    credits: 5,
    score: 92,
    maxScore: 100,
    grade5: 5,
    accent: "emerald",
    updatedAt: "2026-12-09",
    assessments: [
      {
        id: "prog-labs",
        titleRu: "Лабораторный практикум (ЛР 1–5)",
        titleEn: "Programming labs (Labs 1–5)",
        earned: 48,
        max: 50,
        date: "2026-12-06",
        status: "graded",
      },
      {
        id: "prog-rk1",
        titleRu: "Рубежный контроль · Структуры данных",
        titleEn: "Midterm · Data structures",
        earned: 28,
        max: 30,
        date: "2026-11-12",
        status: "graded",
      },
      {
        id: "prog-project",
        titleRu: "Итоговая защита модуля сортировок",
        titleEn: "Sorting algorithms defense",
        earned: 16,
        max: 20,
        date: "2026-12-12",
        status: "in_progress",
      },
    ],
  },
  {
    id: "informatics",
    semester: "fall-2026",
    subjectRu: "Теоретическая информатика",
    subjectEn: "Theoretical Computer Science",
    teacherRu: "Борис Горячкин",
    teacherEn: "Boris Goryachkin",
    controlType: "exam",
    credits: 4,
    score: 76,
    maxScore: 100,
    grade5: 4,
    accent: "violet",
    updatedAt: "2026-12-05",
    hasRetake: true,
    assessments: [
      {
        id: "inf-rk1",
        titleRu: "Кодирование и теория информации (РК-1)",
        titleEn: "Coding & Information Theory (Quiz 1)",
        earned: 26,
        max: 35,
        date: "2026-10-28",
        status: "graded",
      },
      {
        id: "inf-labs",
        titleRu: "Практикум · Конечные автоматы",
        titleEn: "Lab · Finite State Machines",
        earned: 32,
        max: 40,
        date: "2026-12-05",
        status: "graded",
      },
      {
        id: "inf-rk2",
        titleRu: "Машины Тьюринга и сложность (РК-2)",
        titleEn: "Turing Machines & Complexity (Quiz 2)",
        earned: 18,
        max: 25,
        date: "2026-12-15",
        status: "upcoming",
      },
    ],
  },
  {
    id: "analytic-geometry",
    semester: "fall-2026",
    subjectRu: "Аналитическая геометрия",
    subjectEn: "Analytic Geometry",
    teacherRu: "Дмитрий Соколов",
    teacherEn: "Dmitry Sokolov",
    controlType: "graded_credit",
    credits: 4,
    score: 81,
    maxScore: 100,
    grade5: 4,
    accent: "teal",
    updatedAt: "2026-12-03",
    assessments: [
      {
        id: "ag-rk1",
        titleRu: "Векторная алгебра и матрицы (РК-1)",
        titleEn: "Vector Algebra & Matrices (Quiz 1)",
        earned: 34,
        max: 40,
        date: "2026-10-21",
        status: "graded",
      },
      {
        id: "ag-dz",
        titleRu: "Типовой расчёт · Кривые второго порядка",
        titleEn: "Problem Set · Quadratic Curves",
        earned: 27,
        max: 30,
        date: "2026-11-26",
        status: "graded",
      },
      {
        id: "ag-rk2",
        titleRu: "Линейные операторы (РК-2)",
        titleEn: "Linear Operators (Quiz 2)",
        earned: 20,
        max: 30,
        date: "2026-12-03",
        status: "graded",
      },
    ],
  },
  {
    id: "descriptive-geometry",
    semester: "fall-2026",
    subjectRu: "Начертательная геометрия",
    subjectEn: "Descriptive Geometry",
    teacherRu: "Елена Кузнецова",
    teacherEn: "Elena Kuznetsova",
    controlType: "graded_credit",
    credits: 3,
    score: 56,
    maxScore: 100,
    grade5: "pending",
    accent: "amber",
    updatedAt: "2026-12-07",
    hasRetake: true,
    assessments: [
      {
        id: "dg-ep1",
        titleRu: "Эпюр № 1 · Пересечение плоскостей",
        titleEn: "Drawing 1 · Plane Intersections",
        earned: 26,
        max: 35,
        date: "2026-10-30",
        status: "graded",
      },
      {
        id: "dg-ep2",
        titleRu: "Эпюр № 2 · Поверхности вращения",
        titleEn: "Drawing 2 · Surfaces of Revolution",
        earned: 18,
        max: 35,
        date: "2026-11-29",
        status: "attention",
      },
      {
        id: "dg-rk2",
        titleRu: "Защита эпюра № 3 и итоговый зачёт",
        titleEn: "Drawing 3 Defense & Final Credit",
        earned: 12,
        max: 30,
        date: "2026-12-14",
        status: "upcoming",
      },
    ],
  },
  {
    id: "history",
    semester: "fall-2026",
    subjectRu: "История России",
    subjectEn: "History of Russia",
    teacherRu: "Ольга Морозова",
    teacherEn: "Olga Morozova",
    controlType: "credit",
    credits: 2,
    score: 84,
    maxScore: 100,
    grade5: "pass",
    accent: "violet",
    updatedAt: "2026-12-02",
    assessments: [
      {
        id: "hist-sem",
        titleRu: "Выступления на семинарах и эссе",
        titleEn: "Seminar presentations & essay",
        earned: 44,
        max: 50,
        date: "2026-11-18",
        status: "graded",
      },
      {
        id: "hist-test",
        titleRu: "Итоговое тестирование по курсу",
        titleEn: "Course final test",
        earned: 40,
        max: 50,
        date: "2026-12-02",
        status: "graded",
      },
    ],
  },
  {
    id: "sport",
    semester: "fall-2026",
    subjectRu: "Физическая культура и спорт",
    subjectEn: "Physical Education & Sport",
    teacherRu: "Кафедра ФВ",
    teacherEn: "PE Department",
    controlType: "credit",
    credits: 2,
    score: 90,
    maxScore: 100,
    grade5: "pass",
    accent: "emerald",
    updatedAt: "2026-12-09",
    assessments: [
      {
        id: "pe-att",
        titleRu: "Посещение практических занятий",
        titleEn: "Practice attendance",
        earned: 55,
        max: 60,
        date: "2026-12-09",
        status: "graded",
      },
      {
        id: "pe-norm",
        titleRu: "Сдача контрольных нормативов",
        titleEn: "Fitness benchmarks",
        earned: 35,
        max: 40,
        date: "2026-12-04",
        status: "graded",
      },
    ],
  },
  {
    id: "intro-spec",
    semester: "spring-2026",
    subjectRu: "Введение в специальность",
    subjectEn: "Introduction to Software Engineering",
    teacherRu: "Сергей Орлов",
    teacherEn: "Sergey Orlov",
    controlType: "graded_credit",
    credits: 3,
    score: 95,
    maxScore: 100,
    grade5: 5,
    accent: "blue",
    updatedAt: "2026-06-15",
    assessments: [
      {
        id: "intro-prj",
        titleRu: "Командный инженерный проект",
        titleEn: "Team engineering project",
        earned: 57,
        max: 60,
        date: "2026-06-10",
        status: "graded",
      },
      {
        id: "intro-def",
        titleRu: "Публичная защита презентации",
        titleEn: "Public presentation defense",
        earned: 38,
        max: 40,
        date: "2026-06-15",
        status: "graded",
      },
    ],
  },
  {
    id: "english",
    semester: "spring-2026",
    subjectRu: "Иностранный язык",
    subjectEn: "Foreign Language",
    teacherRu: "Наталья Лебедева",
    teacherEn: "Natalia Lebedeva",
    controlType: "credit",
    credits: 3,
    score: 86,
    maxScore: 100,
    grade5: "pass",
    accent: "teal",
    updatedAt: "2026-06-11",
    assessments: [
      {
        id: "eng-speak",
        titleRu: "Устная коммуникация и коллоквиум",
        titleEn: "Speaking & colloquium",
        earned: 44,
        max: 50,
        date: "2026-06-04",
        status: "graded",
      },
      {
        id: "eng-lex",
        titleRu: "Технический перевод и грамматика",
        titleEn: "Technical translation & grammar",
        earned: 42,
        max: 50,
        date: "2026-06-11",
        status: "graded",
      },
    ],
  },
  {
    id: "linear-algebra",
    semester: "spring-2026",
    subjectRu: "Линейная алгебра",
    subjectEn: "Linear Algebra",
    teacherRu: "Ирина Волкова",
    teacherEn: "Irina Volkova",
    controlType: "exam",
    credits: 4,
    score: 89,
    maxScore: 100,
    grade5: 5,
    accent: "violet",
    updatedAt: "2026-06-20",
    assessments: [
      {
        id: "la-rk",
        titleRu: "Рубежные контроли 1–2",
        titleEn: "Midterm quizzes 1–2",
        earned: 53,
        max: 60,
        date: "2026-05-24",
        status: "graded",
      },
      {
        id: "la-exam",
        titleRu: "Итоговый экзамен",
        titleEn: "Final exam",
        earned: 36,
        max: 40,
        date: "2026-06-20",
        status: "graded",
      },
    ],
  },
];

export function computeGradesSummary(subjects: SubjectGrade[]) {
  const numericGrades = subjects
    .map((s) => (typeof s.grade5 === "number" ? s.grade5 : null))
    .filter((v): v is 5 | 4 | 3 | 2 => v !== null);
  const gpa = numericGrades.length
    ? Number((numericGrades.reduce((sum, n) => sum + n, 0) / numericGrades.length).toFixed(2))
    : 0;
  const avgScore = subjects.length
    ? Math.round(subjects.reduce((sum, s) => sum + s.score, 0) / subjects.length)
    : 0;
  const passedCount = subjects.filter(
    (s) => s.score >= 60 || s.grade5 === "pass" || (typeof s.grade5 === "number" && s.grade5 >= 3),
  ).length;
  const totalCredits = subjects.reduce((sum, s) => sum + s.credits, 0);
  const earnedCredits = subjects
    .filter((s) => s.score >= 60 || s.grade5 === "pass" || (typeof s.grade5 === "number" && s.grade5 >= 3))
    .reduce((sum, s) => sum + s.credits, 0);
  const attentionCount = subjects.filter(
    (s) => s.score < 60 || s.grade5 === "pending" || s.assessments.some((a) => a.status === "attention"),
  ).length;

  return {
    gpa,
    avgScore,
    passedCount,
    totalCount: subjects.length,
    earnedCredits,
    totalCredits,
    attentionCount,
  };
}

export function subjectTitle(subject: SubjectGrade, lang: Language): string {
  return lang === "en" ? subject.subjectEn : subject.subjectRu;
}

export function subjectTeacher(subject: SubjectGrade, lang: Language): string {
  return lang === "en" ? subject.teacherEn : subject.teacherRu;
}

export function controlTypeLabel(type: ControlType, lang: Language): string {
  switch (type) {
    case "exam":
      return tr(lang, "Экзамен", "Exam");
    case "graded_credit":
      return tr(lang, "Дифф. зачёт", "Graded credit");
    case "credit":
      return tr(lang, "Зачёт", "Credit");
  }
}

export function gradeBadgeInfo(
  subject: SubjectGrade,
  lang: Language,
): { label: string; tone: "success" | "accent" | "warning" | "danger" } {
  if (subject.grade5 === 5) {
    return { label: tr(lang, "5 · Отлично", "5 · Excellent"), tone: "success" };
  }
  if (subject.grade5 === 4) {
    return { label: tr(lang, "4 · Хорошо", "4 · Good"), tone: "accent" };
  }
  if (subject.grade5 === 3) {
    return { label: tr(lang, "3 · Удовл.", "3 · Satisfactory"), tone: "warning" };
  }
  if (subject.grade5 === 2) {
    return { label: tr(lang, "2 · Неуд.", "2 · Fail"), tone: "danger" };
  }
  if (subject.grade5 === "pass") {
    return { label: tr(lang, "Зачтено", "Passed"), tone: "success" };
  }
  return { label: tr(lang, "В процессе", "In progress"), tone: "warning" };
}

export function mergeLiveGrades(liveItems: LiveGradeApiItem[]): SubjectGrade[] {
  const bySubject = new Map<string, LiveGradeApiItem[]>();
  for (const item of liveItems) {
    const list = bySubject.get(item.subject) ?? [];
    list.push(item);
    bySubject.set(item.subject, list);
  }
  const accents: CardAccent[] = ["blue", "emerald", "violet", "teal", "amber"];
  let idx = 0;

  return Array.from(bySubject, ([subject, entries]) => {
    const accent = accents[idx % accents.length];
    idx += 1;
    const numericVals = entries
      .map((e) => Number.parseFloat(e.value))
      .filter((n) => Number.isFinite(n));
    const avg = numericVals.length
      ? Math.min(100, Math.round(numericVals.reduce((s, n) => s + n, 0) / numericVals.length))
      : 80;
    const grade5: SubjectGrade["grade5"] = avg >= 85 ? 5 : avg >= 71 ? 4 : avg >= 60 ? 3 : "pending";
    const latest = entries[entries.length - 1];

    return {
      id: entries[0]?.offeringId ?? `live-grade-${idx}`,
      semester: "fall-2026",
      subjectRu: subject,
      subjectEn: subject,
      teacherRu: "МГТУ им. Н.Э. Баумана",
      teacherEn: "BMSTU",
      controlType: "exam",
      credits: 4,
      score: avg,
      maxScore: 100,
      grade5,
      accent,
      updatedAt: latest?.assessedAt.slice(0, 10) ?? "2026-12-09",
      assessments: entries.map((e) => {
        const parsed = Number.parseFloat(e.value);
        const earned = Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : 80;
        return {
          id: e.gradeId,
          titleRu: `${e.scale}: ${e.value}`,
          titleEn: `${e.scale}: ${e.value}`,
          earned,
          max: 100,
          date: e.assessedAt.slice(0, 10),
          status: "graded" as const,
        };
      }),
    };
  });
}
