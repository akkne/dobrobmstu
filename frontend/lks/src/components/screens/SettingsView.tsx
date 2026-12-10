"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { Download, KeyRound, Plug, RotateCcw, Upload } from "lucide-react";
import { DangerPill, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PortalApiError } from "@/lib/api/client";
import { changePasswordSso } from "@/lib/api/sso";
import {
  buildCalendarIcs,
  downloadBlob,
  exportTasksFile,
  parseTasksJsonImport,
} from "@/lib/domain/exchange";
import { mapApiErrorMessage, tr } from "@/lib/i18n/dictionaries";
import type { Language, Theme } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

export function SettingsView() {
  const {
    lang,
    setLang,
    theme,
    setTheme,
    authMode,
    ssoUser,
    plannerPrefs,
    savePlannerPrefs,
    tasks,
    lessons,
    events,
    retakes,
    placed,
    group,
    importTasksBatch,
    openDialog,
    announce,
  } = usePortal();

  const [planStart, setPlanStart] = useState(plannerPrefs.start);
  const [planEnd, setPlanEnd] = useState(plannerPrefs.end);
  const [planWeekends, setPlanWeekends] = useState(plannerPrefs.weekends);

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwError, setPwError] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleSavePlanner = (e: React.FormEvent) => {
    e.preventDefault();
    if (planStart >= planEnd) {
      announce(tr(lang, "Начало окна должно быть раньше конца.", "Start must precede end time."));
      return;
    }
    savePlannerPrefs({ start: planStart, end: planEnd, weekends: planWeekends });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseTasksJsonImport(text);
      importTasksBatch(parsed);
    } catch {
      announce(tr(lang, "Некорректный JSON-файл задач.", "Invalid tasks JSON file."));
    } finally {
      e.target.value = "";
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    setPwError("");
    setSavingPw(true);
    try {
      await changePasswordSso(curPw, newPw, lang);
      setCurPw("");
      setNewPw("");
      setPwMsg(
        tr(
          lang,
          "Пароль обновлён. Войдите снова с новым паролем.",
          "Password updated. Please sign in again.",
        ),
      );
    } catch (err) {
      setPwError(
        err instanceof PortalApiError
          ? mapApiErrorMessage(err.code, lang, err.message)
          : tr(lang, "Не удалось обновить пароль.", "Could not update password."),
      );
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.15] tracking-[-0.03em] text-ink">
          {tr(lang, "Настройки", "Settings")}
        </h1>
        <p className="mt-1 text-[13px] text-ink-muted">
          {tr(
            lang,
            "Оформление Liquid Glass, язык интерфейса, планировщик и данные",
            "Liquid Glass appearance, interface language, planner preferences and data",
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <GlassPanel className="grid gap-4">
          <h2 className="text-[17px] font-semibold text-ink">
            {tr(lang, "Внешний вид и язык", "Appearance & language")}
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <span className="text-[14px] text-ink">{tr(lang, "Тема", "Theme")}</span>
            <SegmentedControl<Theme>
              layoutId="settings-theme"
              ariaLabel={tr(lang, "Выбор темы", "Theme selector")}
              value={theme}
              onChange={setTheme}
              options={[
                { value: "light", label: tr(lang, "Светлая (Ice)", "Light (Ice)") },
                { value: "dark", label: tr(lang, "Тёмная (Obsidian)", "Dark (Obsidian)") },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[14px] text-ink">{tr(lang, "Язык", "Language")}</span>
            <SegmentedControl<Language>
              layoutId="settings-lang"
              ariaLabel={tr(lang, "Выбор языка", "Language selector")}
              value={lang}
              onChange={setLang}
              options={[
                { value: "ru", label: "Русский" },
                { value: "en", label: "English" },
              ]}
            />
          </div>
        </GlassPanel>

        <GlassPanel className="grid gap-3">
          <h2 className="text-[17px] font-semibold text-ink">
            {tr(lang, "Окно планирования нагрузки", "Workload planning window")}
          </h2>
          <form onSubmit={handleSavePlanner} className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Начало", "Start")}
                <input
                  type="time"
                  value={planStart}
                  onChange={(e) => setPlanStart(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink tabular-nums"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Конец", "End")}
                <input
                  type="time"
                  value={planEnd}
                  onChange={(e) => setPlanEnd(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink tabular-nums"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-[14px] text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={planWeekends}
                onChange={(e) => setPlanWeekends(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>{tr(lang, "Учитывать выходные дни", "Include weekends")}</span>
            </label>
            <div>
              <PrimaryPill type="submit">
                {tr(lang, "Сохранить окно", "Save planning window")}
              </PrimaryPill>
            </div>
          </form>
        </GlassPanel>

        <GlassPanel className="grid gap-3">
          <h2 className="text-[17px] font-semibold text-ink">
            {tr(lang, "Импорт и экспорт", "Import & export")}
          </h2>
          <div className="flex flex-wrap gap-2">
            <GlassPill
              onClick={() =>
                downloadBlob(
                  "burmalstu-calendar.ics",
                  buildCalendarIcs({
                    lessons,
                    events,
                    retakes,
                    placed,
                    group,
                    includeExtra: true,
                  }),
                  "text/calendar;charset=utf-8",
                )
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>ICS</span>
            </GlassPill>
            <GlassPill onClick={() => exportTasksFile("json", tasks)}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>JSON</span>
            </GlassPill>
            <GlassPill onClick={() => exportTasksFile("csv", tasks)}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>CSV</span>
            </GlassPill>
            <GlassPill onClick={() => exportTasksFile("md", tasks)}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Markdown</span>
            </GlassPill>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportJson(e)}
            />
            <GlassPill onClick={() => importInputRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Импорт задач (JSON)", "Import tasks (JSON)")}</span>
            </GlassPill>
            <GlassPill onClick={() => openDialog("integrations")}>
              <Plug className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Другие форматы", "More formats")}</span>
            </GlassPill>
            <Link href="/settings/integrations" className="btn-glass-pill">
              {tr(lang, "Интеграции календарей", "Calendar integrations")}
            </Link>
          </div>

          <div className="border-t border-hairline pt-3">
            <DangerPill onClick={() => openDialog("reset-demo")}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Сбросить демоданные", "Reset demo data")}</span>
            </DangerPill>
          </div>
        </GlassPanel>

        <GlassPanel className="grid gap-3">
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
            <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{tr(lang, "Безопасность", "Security")}</span>
          </h2>
          {authMode === "live" && ssoUser ? (
            <form onSubmit={handleChangePassword} className="grid gap-2.5">
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Текущий пароль", "Current password")}
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              <label className="grid gap-1 text-[13px] text-ink-secondary">
                {tr(lang, "Новый пароль", "New password")}
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="glass-inset rounded-[9px] px-2.5 py-2 text-[14px] text-ink"
                />
              </label>
              {pwError && (
                <p role="alert" className="text-[13px] text-danger font-medium">
                  {pwError}
                </p>
              )}
              {pwMsg && (
                <p role="status" className="text-[13px] text-success font-medium">
                  {pwMsg}
                </p>
              )}
              <div>
                <PrimaryPill type="submit" loading={savingPw}>
                  {tr(lang, "Сменить пароль", "Change password")}
                </PrimaryPill>
              </div>
            </form>
          ) : (
            <p className="text-[13px] text-ink-muted">
              {tr(
                lang,
                "Смена пароля доступна после входа через Burmalstu SSO.",
                "Password change is available after signing in via Burmalstu SSO.",
              )}
            </p>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
