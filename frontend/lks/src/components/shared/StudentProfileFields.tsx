"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { GroupPicker } from "./GroupPicker";
import { fetchStudyGroups } from "@/lib/api/portal";
import { studyModes, type StudentProfile, type StudentProfileDraft } from "@/lib/api/sso";
import { tr } from "@/lib/i18n/dictionaries";
import type { GroupOption, Language } from "@/lib/schemas/portal";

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
  const [catalog, setCatalog] = useState<GroupOption[] | "loading" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const load = useEffectEvent((signal: AbortSignal) => fetchStudyGroups(lang, signal));
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(({ groups }) => {
      if (!controller.signal.aborted) setCatalog(groups);
    }).catch(() => { if (!controller.signal.aborted) setCatalog("error"); });
    return () => controller.abort();
  }, [retry]);
  const labels = studentProfileLabels(lang);
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3">
      <label className="grid gap-1 text-[13px] text-ink-secondary">
        {labels.fullName}
        <input name="fullName" autoComplete="name" required maxLength={100} className={inputClass}
          value={value.fullName} onChange={(event) => onChange({ ...value, fullName: event.target.value })} />
      </label>
      <GroupPicker lang={lang} groups={Array.isArray(catalog) ? catalog : []} value={value.group} required
        groupLabel={labels.group} errorId={groupErrorId} onChange={(group) => onChange({ ...value, group })} />
      {catalog === "loading" && <p role="status">{tr(lang, "Загрузка групп…", "Loading groups…")}</p>}
      {catalog === "error" && <div role="alert">
        {tr(lang, "Справочник групп недоступен.", "The study group catalog is unavailable.")}{" "}
        <button type="button" onClick={() => { setCatalog("loading"); setRetry(retry + 1); }}>
          {tr(lang, "Повторить", "Retry")}
        </button>
      </div>}
      {Array.isArray(catalog) && !catalog.length && <p role="status">{tr(lang, "Нет доступных групп", "No groups available")}</p>}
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
