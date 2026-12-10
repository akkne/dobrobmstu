import { academicZone, type AssessmentKind, type PersonalGrade } from "@/lib/api/grades";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const labels: Record<AssessmentKind, readonly [string, string]> = {
  seminar: ["Семинар", "Seminar"],
  homework: ["Домашнее задание", "Homework"],
  midterm: ["Рубежный контроль", "Midterm assessment"],
  lab: ["Лабораторная работа", "Lab work"],
  practice: ["Практическая работа", "Practical work"],
  test: ["Контрольная работа", "Test"],
  project: ["Проект", "Project"],
  credit: ["Зачёт", "Credit assessment"],
  exam: ["Экзамен", "Exam"],
  other: ["Другая работа", "Other work"],
};

export function assessmentLabel(lang: Language, kind: AssessmentKind): string {
  return tr(lang, ...labels[kind]);
}

export function gradeValueLabel(lang: Language, grade: Pick<PersonalGrade, "assessmentKind" | "value" | "scale">): string {
  if (grade.assessmentKind) {
    const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
    return `${number.format(Number(grade.value))} / ${number.format(Number(grade.scale))}`;
  }
  return `${grade.value} · ${grade.scale}`;
}

export function academicDate(lang: Language, value: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: academicZone }).format(new Date(value));
}

export function academicTime(lang: Language, value: string): string {
  return new Intl.DateTimeFormat(lang, { timeStyle: "short", timeZone: academicZone }).format(new Date(value));
}
