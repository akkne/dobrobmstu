"use client";

import { useId } from "react";
import { studyModes, type StudentProfile, type StudentProfileDraft } from "@/lib/api/sso";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export const emptyStudentProfile: StudentProfileDraft = {
  fullName: "", group: "", studentIdNumber: "", studyMode: "",
};

export function studentProfileComplete(draft: StudentProfileDraft): boolean {
  return [draft.fullName, draft.group, draft.studentIdNumber, draft.studyMode].every((value) => value.trim());
}

export function studyModeLabel(lang: Language, mode: StudentProfile["studyMode"]): string {
  return {
    fullTime: tr(lang, "Очная", "Full-time"),
    partTime: tr(lang, "Очно-заочная", "Part-time"),
    correspondence: tr(lang, "Заочная", "Correspondence"),
  }[mode];
}

export function studentProfileLabels(lang: Language) {
  return {
    fullName: tr(lang, "ФИО", "Full name"),
    group: tr(lang, "Учебная группа", "Study group"),
    studentIdNumber: tr(lang, "Номер студенческого билета", "Student ID number"),
    studyMode: tr(lang, "Форма обучения", "Mode of study"),
  };
}

const inputClass = "glass-inset rounded-[10px] px-3 py-2.5 text-[14px] text-ink";

export function StudentProfileFields({
  lang, value, onChange, disabled, groupErrorId,
}: {
  lang: Language;
  value: StudentProfileDraft;
  onChange: (value: StudentProfileDraft) => void;
  disabled: boolean;
  groupErrorId?: string;
}) {
  const hintId = useId();
  const labels = studentProfileLabels(lang);
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3">
      <label className="grid gap-1 text-[13px] text-ink-secondary">
        {labels.fullName}
        <input name="fullName" autoComplete="name" required maxLength={100} className={inputClass}
          value={value.fullName} onChange={(event) => onChange({ ...value, fullName: event.target.value })} />
      </label>
      <label className="grid gap-1 text-[13px] text-ink-secondary">
        {labels.group}
        <input name="group" autoComplete="off" spellCheck={false} required maxLength={128}
          className={inputClass} aria-invalid={Boolean(groupErrorId)}
          aria-describedby={groupErrorId ? `${hintId} ${groupErrorId}` : hintId}
          value={value.group} onChange={(event) => onChange({ ...value, group: event.target.value })} />
      </label>
      <p id={hintId} className="-mt-2 text-[12px] text-ink-muted">
        {tr(lang, "Введите название группы как в расписании.", "Enter the group name from your timetable.")}
      </p>
      <label className="grid gap-1 text-[13px] text-ink-secondary">
        {labels.studentIdNumber}
        <input name="studentIdNumber" autoComplete="off" spellCheck={false} required maxLength={64}
          className={inputClass} value={value.studentIdNumber}
          onChange={(event) => onChange({ ...value, studentIdNumber: event.target.value })} />
      </label>
      <fieldset className="grid min-w-0 gap-1 text-[13px] text-ink-secondary">
        <legend className="mb-1">{labels.studyMode}</legend>
        {studyModes.map((mode) => (
          <label key={mode} className="glass-inset flex min-h-9 items-center gap-2 rounded-[10px] px-3 py-1.5">
            <input name="studyMode" type="radio" value={mode} required checked={value.studyMode === mode}
              onChange={() => onChange({ ...value, studyMode: mode })} className="accent-accent" />
            {studyModeLabel(lang, mode)}
          </label>
        ))}
      </fieldset>
    </fieldset>
  );
}
