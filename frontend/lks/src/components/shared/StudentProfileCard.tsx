"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from "react";
import {
  emptyStudentProfile, StudentProfileFields, studentProfileComplete, studentProfileLabels, studyModeLabel,
} from "@/components/shared/StudentProfileFields";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { StateBlock } from "@/components/ui/StateBlock";
import { PortalApiError } from "@/lib/api/client";
import { fetchStudentProfile, updateStudentProfile, type StudentProfile, type StudentProfileDraft } from "@/lib/api/sso";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

type ProfileState =
  | { status: "loading" }
  | { status: "error"; code: string }
  | { status: "ready"; profile: StudentProfile | null };

function toDraft(profile: StudentProfile | null): StudentProfileDraft {
  if (!profile) return emptyStudentProfile;
  return {
    fullName: profile.fullName,
    group: profile.groupId,
    studentIdNumber: profile.studentIdNumber,
    studyMode: profile.studyMode,
  };
}

function errorCode(error: unknown): string {
  return error instanceof PortalApiError ? error.code : "upstream_unavailable";
}

export function StudentProfileCard({ lang, onSaved }: { lang: Language; onSaved: () => void }) {
  const titleId = useId();
  const errorId = useId();
  const [state, setState] = useState<ProfileState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<StudentProfileDraft | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingSave = useRef<AbortController | null>(null);
  const readProfile = useEffectEvent((signal: AbortSignal) => fetchStudentProfile(lang, signal));

  useEffect(() => {
    const controller = new AbortController();
    void readProfile(controller.signal).then((profile) => {
      if (!controller.signal.aborted) setState({ status: "ready", profile });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ status: "error", code: errorCode(error) });
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => () => pendingSave.current?.abort(), []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || pendingSave.current) return;
    if (!studentProfileComplete(draft)) {
      setSaveError("invalid_input");
      return;
    }
    const controller = new AbortController();
    pendingSave.current = controller;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateStudentProfile(draft, lang, controller.signal);
      if (controller.signal.aborted) return;
      setState({ status: "ready", profile: updated });
      setDraft(null);
      setSaved(true);
      onSaved();
    } catch (error) {
      if (!controller.signal.aborted) setSaveError(errorCode(error));
    } finally {
      pendingSave.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  const profile = state.status === "ready" ? state.profile : null;
  const labels = studentProfileLabels(lang);
  const details = profile && [
    [labels.fullName, profile.fullName],
    [labels.group, profile.groupName],
    [labels.studentIdNumber, profile.studentIdNumber],
    [labels.studyMode, studyModeLabel(lang, profile.studyMode)],
  ];
  return (
    <InteractiveCard rim tilt={false} accent="blue" className="grid gap-3">
      <section aria-labelledby={titleId} className="grid gap-3">
        <h2 id={titleId} className="text-[17px] font-semibold text-ink">
          {tr(lang, "Учебные данные", "Study details")}
        </h2>
        {state.status === "loading" && (
          <StateBlock variant="loading" message={tr(lang, "Загрузка учебных данных", "Loading study details")} />
        )}
        {state.status === "error" && (
          <StateBlock variant="error" message={mapApiErrorMessage(state.code, lang)}
            retryLabel={tr(lang, "Повторить", "Retry")}
            onRetry={() => { setState({ status: "loading" }); setRetry(retry + 1); }} />
        )}
        {draft ? (
          <form onSubmit={save} noValidate aria-busy={saving} className="grid gap-3">
            <StudentProfileFields lang={lang} value={draft} disabled={saving}
              groupErrorId={saveError === "study_group_not_found" ? errorId : undefined}
              onChange={(value) => { setDraft(value); setSaveError(null); }} />
            {saveError && (
              <p id={errorId} role="alert" className="text-[13px] text-danger">
                {mapApiErrorMessage(saveError, lang)}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <PrimaryPill type="submit" loading={saving}>
                {saving ? tr(lang, "Сохранение…", "Saving…") : tr(lang, "Сохранить", "Save")}
              </PrimaryPill>
              <GlassPill disabled={saving} onClick={() => setDraft(null)}>
                {tr(lang, "Отмена", "Cancel")}
              </GlassPill>
            </div>
          </form>
        ) : state.status === "ready" && (
          <>
            {details && (
              <dl className="grid gap-2 text-[13px]">
                {details.map(([label, value]) => (
                  <div key={label} className="grid gap-0.5 sm:grid-cols-2 sm:gap-3">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="break-words font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {saved && <p role="status" className="text-[13px] text-success">{tr(lang, "Учебные данные сохранены.", "Study details saved.")}</p>}
            <GlassPill className="justify-self-start" onClick={() => {
              setDraft(toDraft(profile));
              setSaved(false);
              setSaveError(null);
            }}>
              {profile
                ? tr(lang, "Изменить учебные данные", "Edit study details")
                : tr(lang, "Заполнить учебные данные", "Add study details")}
            </GlassPill>
          </>
        )}
      </section>
    </InteractiveCard>
  );
}
