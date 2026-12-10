"use client";

import { useState } from "react";
import { tr } from "@/lib/i18n/dictionaries";
import type { GroupOption, Language } from "@/lib/schemas/portal";

const unknown = "?";
const fieldClass = "grid min-w-0 gap-1 text-[13px] text-ink-secondary";
const selectClass = "glass-inset min-h-[38px] w-full rounded-[10px] px-3 py-2 text-[14px] text-ink";

export function GroupPicker({ lang, groups, value, onChange, groupLabel, disabled, required, errorId }: {
  lang: Language;
  groups: GroupOption[];
  value: string;
  onChange: (id: string) => void;
  groupLabel: string;
  disabled?: boolean;
  required?: boolean;
  errorId?: string;
}) {
  const [branch, setBranch] = useState<{ faculty: string; department: string } | null>(null);
  const selected = groups.find((g) => g.id === value);
  const faculty = branch?.faculty ?? (selected ? selected.faculty ?? unknown : "");
  const department = branch?.department ?? (selected ? selected.department ?? unknown : "");
  const inFaculty = groups.filter((g) => (g.faculty ?? unknown) === faculty);
  const choices = inFaculty.filter((g) => (g.department ?? unknown) === department);
  const placeholder = tr(lang, "Выберите…", "Select…");
  const branches = (values: (string | null | undefined)[]) =>
    [...new Set(values.map((v) => v ?? unknown))].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }))
      .map((key) => <option key={key} value={key}>{key === unknown ? tr(lang, "Не указано", "Unspecified") : key}</option>);
  return <>
    <label className={fieldClass}>{tr(lang, "Факультет", "Faculty")}
      <select className={selectClass} value={faculty} required={required} disabled={disabled || !groups.length}
        onChange={(e) => { setBranch({ faculty: e.target.value, department: "" }); onChange(""); }}>
        <option value="" disabled>{placeholder}</option>
        {branches(groups.map((g) => g.faculty))}
      </select>
    </label>
    <label className={fieldClass}>{tr(lang, "Кафедра", "Department")}
      <select className={selectClass} value={department} required={required} disabled={disabled || !faculty || !inFaculty.length}
        onChange={(e) => { setBranch({ faculty, department: e.target.value }); onChange(""); }}>
        <option value="" disabled>{placeholder}</option>
        {branches(inFaculty.map((g) => g.department))}
      </select>
    </label>
    <label className={fieldClass}>{groupLabel}
      <select className={selectClass} value={branch ? "" : selected?.id ?? ""} required={required}
        aria-invalid={Boolean(errorId)} aria-describedby={errorId} disabled={disabled || !department || !choices.length}
        onChange={(e) => { setBranch(null); onChange(e.target.value); }}>
        <option value="" disabled>{placeholder}</option>
        {choices.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  </>;
}
