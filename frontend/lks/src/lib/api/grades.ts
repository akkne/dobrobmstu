import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import { planningMidnight } from "@/lib/domain/personal-calendar";
import { addDays } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";

export const academicZone = "Europe/Moscow";
export const assessmentKinds = [
  "seminar", "homework", "midterm", "lab", "practice", "test", "project", "credit", "exam", "other",
] as const;
const assessment = z.enum(assessmentKinds);
export type AssessmentKind = z.infer<typeof assessment>;

const gradeValue = z.object({
  gradeId: z.string(),
  offeringId: z.string(),
  assessmentId: z.string(),
  assessmentKind: assessment.nullable(),
  value: z.string(),
  scale: z.string(),
  assessedAt: z.string().datetime({ offset: true }),
});

const personal = gradeValue.extend({
  subject: z.string(),
  termId: z.string(),
  lessonId: z.string().nullable(),
});
const personalGrades = z.object({ items: z.array(personal) });
export type PersonalGrade = z.infer<typeof personal>;

const lesson = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  groupIds: z.array(z.string()),
  offeringId: z.string().nullable(),
  revision: z.number().int().positive(),
});
const lessonPage = z.object({ items: z.array(lesson), nextCursor: z.string().nullable() });
export type GradebookLesson = z.infer<typeof lesson>;

const lessonGrade = gradeValue.extend({
  assessmentKind: assessment,
  studentProfileId: z.string(),
  revision: z.number().int().positive(),
});
const gradebook = z.object({
  lesson,
  students: z.array(z.object({ studentProfileId: z.string(), name: z.string() })),
  grades: z.array(lessonGrade),
});
export type LessonGrade = z.infer<typeof lessonGrade>;
export type Gradebook = z.infer<typeof gradebook>;

export async function readPersonalGrades(lang: Language, signal: AbortSignal): Promise<PersonalGrade[]> {
  const { items } = await apiJson("/api/v1/academic/me/grades", personalGrades, { lang, signal });
  return items;
}

export async function readGradebookLessons(day: string, lang: Language, signal: AbortSignal): Promise<GradebookLesson[]> {
  if (!day) return [];
  const query = new URLSearchParams({
    from: planningMidnight(day, academicZone),
    to: planningMidnight(addDays(day, 1), academicZone),
    limit: "100",
  });
  const result: GradebookLesson[] = [];
  let cursor: string | null = null;
  do {
    if (cursor) query.set("cursor", cursor);
    const page = await apiJson(`/api/v1/admin/scheduling/lessons?${query}`, lessonPage, { lang, signal });
    result.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return result;
}

const lessonPath = (lessonId: string): string => `/api/v1/academic/gradebook/lessons/${encodeURIComponent(lessonId)}`;

export function readGradebook(lessonId: string, lang: Language, signal: AbortSignal): Promise<Gradebook> {
  return apiJson(lessonPath(lessonId), gradebook, { lang, signal });
}

export function saveLessonGrade(
  lesson: GradebookLesson, studentId: string, kind: AssessmentKind,
  grade: { revision: number; points: number; maxPoints: number },
  lang: Language, signal: AbortSignal,
): Promise<LessonGrade> {
  return apiJson(`${lessonPath(lesson.id)}/students/${encodeURIComponent(studentId)}/assessments/${kind}`, lessonGrade, {
    method: "PUT", lang, signal, body: { ...grade, lessonRevision: lesson.revision },
  });
}

export function removeLessonGrade(
  lesson: GradebookLesson, grade: LessonGrade, lang: Language, signal: AbortSignal,
): Promise<void> {
  return apiVoid(`${lessonPath(lesson.id)}/grades/${encodeURIComponent(grade.gradeId)}?lessonRevision=${lesson.revision}`, {
    method: "DELETE", lang, signal, ifMatch: String(grade.revision),
  });
}
