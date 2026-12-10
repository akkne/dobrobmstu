import { useState } from "react";
import {
  studyModes, studentProfile, studentProfileEnvelope, type StudentProfile, type StudentProfileDraft,
} from "../api/contracts";
import { useAction, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Field, Label } from "../ui";

const path = "/users/me/student-profile";
export const emptyStudentProfile: StudentProfileDraft = {
  fullName: "", group: "", studentIdNumber: "", studyMode: "",
};

export function studentProfileComplete(draft: StudentProfileDraft): boolean {
  return [draft.fullName, draft.group, draft.studentIdNumber, draft.studyMode].every((value) => value.trim());
}

export function StudentProfileFields({ value, onChange, disabled }: {
  value: StudentProfileDraft;
  onChange: (draft: StudentProfileDraft) => void;
  disabled: boolean;
}) {
  const { t } = useSettings();
  const modes = {
    fullTime: t("Очная", "Full-time"),
    partTime: t("Очно-заочная", "Part-time"),
    correspondence: t("Заочная", "Correspondence"),
  };
  return <>
    <Field label={t("ФИО", "Full name")} value={value.fullName}
      onChangeText={(fullName) => onChange({ ...value, fullName })} autoComplete="name" maxLength={100} editable={!disabled} />
    <Field label={t("Учебная группа", "Study group")} value={value.group}
      onChangeText={(group) => onChange({ ...value, group })} maxLength={128} editable={!disabled} />
    <Label kind="muted">{t("Введите название группы как в расписании.", "Enter the group name from your timetable.")}</Label>
    <Field label={t("Номер студенческого билета", "Student ID number")} value={value.studentIdNumber}
      onChangeText={(studentIdNumber) => onChange({ ...value, studentIdNumber })} maxLength={64} editable={!disabled} />
    <Label kind="muted">{t("Форма обучения", "Mode of study")}</Label>
    {studyModes.map((studyMode) => (
      <Button key={studyMode} role="radio" label={modes[studyMode]} selected={value.studyMode === studyMode}
        disabled={disabled} onPress={() => onChange({ ...value, studyMode })} />
    ))}
  </>;
}

function draftFrom(profile: StudentProfile | null): StudentProfileDraft {
  return profile ? {
    fullName: profile.fullName, group: profile.groupName,
    studentIdNumber: profile.studentIdNumber, studyMode: profile.studyMode,
  } : emptyStudentProfile;
}

function StudentProfileEditor({ initial }: { initial: StudentProfile | null }) {
  const { t, api } = useSettings();
  const [draft, setDraft] = useState(() => draftFrom(initial));
  const [saved, setSaved] = useState(false);
  const action = useAction();
  return <>
    <StudentProfileFields value={draft} disabled={action.busy} onChange={(value) => {
      setDraft(value);
      setSaved(false);
    }} />
    <Button primary label={t("Сохранить учебные данные", "Save study details")}
      disabled={action.busy || !studentProfileComplete(draft)}
      onPress={() => void action.run(async () => {
        const updated = await api.request(path, studentProfile, { method: "PATCH", body: draft });
        setDraft(draftFrom(updated));
        setSaved(true);
      })} />
    <ActionState action={action} />
    {saved && <Label kind="accent">{t("Учебные данные сохранены.", "Study details saved.")}</Label>}
  </>;
}

export function StudentProfileCard({ accountId }: { accountId: string }) {
  const { t, api } = useSettings();
  const resource = useResource(() => api.request(path, studentProfileEnvelope), accountId);
  return <Card title={t("Учебные данные", "Study details")}>
    <Data resource={resource}>{(value) => <StudentProfileEditor initial={value.studentProfile} />}</Data>
  </Card>;
}
