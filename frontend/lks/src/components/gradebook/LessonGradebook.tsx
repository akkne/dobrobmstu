"use client";

import { useId, useState } from "react";
import { ErrorBlock, fieldClass, headingClass, Source, useAdminSource } from "@/components/admin/shared";
import { StateBlock } from "@/components/ui/StateBlock";
import { assessmentKinds, readGradebook, type AssessmentKind, type Gradebook, type LessonGrade } from "@/lib/api/grades";
import { PortalApiError } from "@/lib/api/client";
import { academicDate, academicTime, assessmentLabel, gradeValueLabel } from "@/lib/domain/grades";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import { GradeForm } from "./GradeForm";

function StudentGrades({ student, grades, lesson, lang, canDelete, onReload }: {
  student: Gradebook["students"][number];
  grades: LessonGrade[];
  lesson: Gradebook["lesson"];
  lang: Language;
  canDelete: boolean;
  onReload: () => void;
}) {
  const title = useId();
  const [records, setRecords] = useState(() => new Map(grades.map(grade => [grade.assessmentKind, grade])));
  const [kind, setKind] = useState<AssessmentKind>(() => grades[0]?.assessmentKind ?? "seminar");
  const [busy, setBusy] = useState(false);
  return <section aria-labelledby={title} className="glass-inset grid gap-2 rounded-xl p-3">
    <h4 id={title} className="font-semibold">{student.name}</h4>
    <label className="grid gap-1 text-sm sm:max-w-xs">
      {tr(lang, "Вид работы", "Assessment type")}
      <select value={kind} disabled={busy} className={fieldClass} onChange={event => {
        const selection = assessmentKinds.find(option => option === event.target.value);
        if (selection) setKind(selection);
      }}>
        {assessmentKinds.map(option => {
          const grade = records.get(option);
          return <option key={option} value={option}>
            {assessmentLabel(lang, option)}{grade ? ` · ${gradeValueLabel(lang, grade)}` : ""}
          </option>;
        })}
      </select>
    </label>
    <GradeForm key={kind} studentId={student.studentProfileId} lesson={lesson} kind={kind} initial={records.get(kind)}
      canDelete={canDelete} lang={lang} onReload={onReload} onBusy={setBusy} onChange={grade => {
        setRecords(current => {
          const updated = new Map(current);
          if (grade) updated.set(kind, grade);
          else updated.delete(kind);
          return updated;
        });
      }} />
  </section>;
}

export function LessonGradebook({ lessonId, lang, canDelete }: { lessonId: string; lang: Language; canDelete: boolean }) {
  const heading = useId();
  const [refresh, setRefresh] = useState(0);
  const data = useAdminSource(lessonId, lang, refresh, readGradebook);
  const reload = () => setRefresh(value => value + 1);
  if (data.state === "error" && data.error instanceof PortalApiError && data.error.code === "lesson_offering_missing") {
    return <StateBlock variant="empty" message={tr(lang,
      "Для журнала свяжите пару с курсом учебного справочника.",
      "Link the class to a course in Academic Directory to use the gradebook.")} />;
  }
  if (data.state === "error") return <ErrorBlock lang={lang} error={data.error} retry={reload} />;

  return <section aria-labelledby={heading} className="grid gap-3">
    <h3 id={heading} className={headingClass}>{tr(lang, "Журнал пары", "Class gradebook")}</h3>
    <Source result={data} lang={lang} retry={reload}>{({ lesson, students, grades }) => <>
      <p className="text-sm text-ink-muted">
        {lesson.title} · <time dateTime={lesson.startsAt}>{academicDate(lang, lesson.startsAt)}, {academicTime(lang, lesson.startsAt)}</time>
        {" – "}<time dateTime={lesson.endsAt}>{academicTime(lang, lesson.endsAt)}</time>
      </p>
      {students.length === 0 && <StateBlock variant="empty" message={tr(lang, "В списке пары нет студентов.", "No students on this class roster.")} />}
      {students.map(student => <StudentGrades key={`${refresh}:${student.studentProfileId}`} student={student}
        grades={grades.filter(grade => grade.studentProfileId === student.studentProfileId)}
        lesson={lesson} canDelete={canDelete} lang={lang} onReload={reload} />)}
    </>}</Source>
  </section>;
}
