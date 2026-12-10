"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { LivePersonalPlanner } from "@/components/shared/LivePersonalPlanner";
import { LivePlannerPreferences } from "@/components/shared/LivePlannerPreferences";
import { LiveWorkloadTaskForm, taskDueDay, type TaskEditorContext } from "@/components/shared/LiveWorkloadTaskForm";
import { WorkloadAnalytics } from "@/components/shared/WorkloadAnalytics";
import {
  changeWorkloadStatus, deleteWorkloadTask, readWorkload, readWorkloadPreferences, readWorkloadTasks,
  saveWorkloadPreferences, saveWorkloadTask,
  type PlanningPreferences, type WorkloadSnapshot, type WorkloadTask,
} from "@/lib/api/workload";
import { planningError } from "@/lib/domain/personal-calendar";
import type { AssistantHandoff } from "@/lib/assistant-planning-handoff";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays, dateShort } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

type WorkloadState =
  | { kind: "ready"; key: string; snapshot: WorkloadSnapshot }
  | { kind: "error"; key: string; error: string };
type RecordsState =
  | { kind: "ready"; key: string; tasks: WorkloadTask[]; preferences: PlanningPreferences }
  | { kind: "error"; key: string; error: string };

export function LiveWorkload({
  lang,
  initialRequest,
}: {
  lang: Language;
  initialRequest: AssistantHandoff | null;
}) {
  const { personalCalendarRevision, refreshPersonalCalendar } = usePortal();
  const [date, setDate] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [windowState, setWindowState] = useState<WorkloadState>();
  const [recordsState, setRecordsState] = useState<RecordsState>();
  const [editor, setEditor] = useState<TaskEditorContext>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [commandError, setCommandError] = useState("");
  const active = useRef<AbortController | null>(null);
  const recordKey = `${lang}:${loadVersion}:${personalCalendarRevision}`;
  const windowKey = `${recordKey}:${date}`;
  const loadError = tr(lang, "Не удалось загрузить данные планировщика.", "Planner data could not be loaded.");
  const retry = () => setLoadVersion(version => version + 1);

  useEffect(() => {
    const request = new AbortController();
    const refresh = () => {
      void readWorkload(date, lang, request.signal).then(snapshot => {
        if (!request.signal.aborted) setWindowState({ kind: "ready", key: windowKey, snapshot });
      }).catch(error => {
        if (!request.signal.aborted) setWindowState({ kind: "error", key: windowKey, error: planningError(error, loadError) });
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => { request.abort(); window.clearInterval(timer); };
  }, [windowKey, date, lang, loadError]);

  useEffect(() => {
    const request = new AbortController();
    void Promise.all([readWorkloadTasks(lang, request.signal), readWorkloadPreferences(lang, request.signal)])
      .then(([tasks, preferences]) => {
        if (!request.signal.aborted) setRecordsState({ kind: "ready", key: recordKey, tasks, preferences });
      }).catch(error => {
        if (!request.signal.aborted) setRecordsState({ kind: "error", key: recordKey, error: planningError(error, loadError) });
      });
    return () => request.abort();
  }, [recordKey, lang, loadError]);
  useEffect(() => () => active.current?.abort(), []);

  async function run(action: (signal: AbortSignal) => Promise<unknown>, success: string, closeEditor = false) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setPending(true);
    setCommandError("");
    setMessage("");
    try {
      await action(request.signal);
      if (request.signal.aborted) return;
      if (closeEditor) setEditor(undefined);
      setMessage(success);
      refreshPersonalCalendar();
    } catch (error) {
      if (!request.signal.aborted) {
        setCommandError(planningError(error, tr(lang, "Изменение не сохранено.", "The change could not be saved.")));
      }
    } finally {
      if (!request.signal.aborted) setPending(false);
      active.current = null;
    }
  }

  const records = recordsState?.key === recordKey ? recordsState : undefined;
  const graph = windowState?.key === windowKey ? windowState : undefined;
  const ready = graph?.kind === "ready" && records?.kind === "ready";
  const error = graph?.kind === "error" ? graph.error : records?.kind === "error" ? records.error : "";
  const snapshot = graph?.kind === "ready" ? graph.snapshot : undefined;
  const tasks = records?.kind === "ready" ? records.tasks : [];
  const preferences = recordsState?.kind === "ready" ? recordsState.preferences : undefined;

  function openEditor(task: WorkloadTask | null) {
    if (snapshot && preferences) {
      setEditor({ task, offerings: snapshot.offerings, timeZone: preferences.timeZone });
    }
  }

  return <div className="grid gap-5">
    <PageHeader title={tr(lang, "Распределение нагрузки", "Workload planning")}
      backHref="/study" backLabel={tr(lang, "Учёба", "Study")}
      actions={<PrimaryPill disabled={!ready || pending} onClick={() => openEditor(null)}>
        <Plus className="size-4" aria-hidden="true" />{tr(lang, "Добавить задачу", "Add task")}
      </PrimaryPill>} />
    {commandError && <StateBlock variant="error" message={commandError}
      retryLabel={tr(lang, "Обновить данные", "Reload data")} onRetry={() => {
        setCommandError("");
        setEditor(undefined);
        retry();
      }} />}
    {message && <p role="status">{message}</p>}
    {editor && <LiveWorkloadTaskForm
      key={editor.task?.id ?? "new"}
      {...editor} lang={lang}
      pending={pending} onCancel={() => setEditor(undefined)}
      onSave={input => void run(signal => saveWorkloadTask(input, editor.task, lang, signal),
        tr(lang, "Задача сохранена", "Task saved"), true)}
      onDelete={() => {
        const task = editor.task;
        if (task) void run(signal => deleteWorkloadTask(task, lang, signal), tr(lang, "Задача удалена", "Task deleted"), true);
      }} />}
    <GlassPanel className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2">
        {tr(lang, "Неделя", "Week")}
        <input aria-label={tr(lang, "Дата недели", "Week date")} className="glass-inset rounded-lg px-2 py-1.5" type="date"
          value={date || snapshot?.weekStartDay || ""} min="1900-01-01" max="2200-12-31" onChange={event => {
            if (event.target.validity.valid) setDate(event.target.value);
          }} />
      </label>
      <GlassPill onClick={() => setDate("")}>{tr(lang, "Текущая неделя", "Current week")}</GlassPill>
      {snapshot && <span className="text-sm text-ink-muted">
        {dateShort(snapshot.weekStartDay, lang)} – {dateShort(addDays(snapshot.weekEndExclusive, -1), lang)} · {snapshot.timeZone}
      </span>}
    </GlassPanel>
    {error ? <StateBlock variant="error" message={error} retryLabel={tr(lang, "Повторить", "Retry")} onRetry={retry} />
      : snapshot && ready ? <>
        <WorkloadAnalytics lang={lang} pending={pending}
          summary={{ ...snapshot, ...snapshot.totals, taskCategories: snapshot.taskGroups ?? snapshot.taskCategories,
            taskPendingMinutes: snapshot.totals.openTaskMinutes }}
          visibleTasks={tasks.map(task => ({
            id: task.id, title: task.title, date: taskDueDay(task), minutes: task.estimatedMinutes ?? null,
            group: snapshot.taskGroups && !snapshot.offerings.some(course => course.id === task.offeringId) ? "noSubject" : task.category,
            done: task.status === "done", canEdit: task.kind === "personalTask",
            subject: snapshot.offerings.find(course => course.id === task.offeringId)?.title,
          }))}
          editTask={id => {
            const task = tasks.find(candidate => candidate.id === id && candidate.kind === "personalTask");
            if (task) openEditor(task);
          }}
          toggleTask={(id, done) => {
            const task = tasks.find(candidate => candidate.id === id);
            if (task) void run(signal => changeWorkloadStatus(task, done, lang, signal), tr(lang, "Нагрузка пересчитана", "Workload updated"));
          }} />
        {(snapshot.totals.openTasksWithoutEstimate > 0 || snapshot.totals.openTasksWithoutDue > 0 || snapshot.totals.overdueTasks > 0) &&
          <p className="text-sm text-ink-muted">
            {tr(lang,
              `Открытые задачи · без оценки: ${snapshot.totals.openTasksWithoutEstimate}, без срока: ${snapshot.totals.openTasksWithoutDue}, просрочено: ${snapshot.totals.overdueTasks}`,
              `Open tasks · without estimate: ${snapshot.totals.openTasksWithoutEstimate}, without deadline: ${snapshot.totals.openTasksWithoutDue}, overdue: ${snapshot.totals.overdueTasks}`)}
          </p>}
      </> : <StateBlock variant="loading" message={tr(lang, "Загрузка нагрузки…", "Loading workload…")} />}
    {preferences && <LivePlannerPreferences key={preferences.revision} saved={preferences} lang={lang} pending={pending}
      onSave={value => void run(signal => saveWorkloadPreferences(value, lang, signal), tr(lang, "Настройки сохранены", "Preferences saved"))} />}
    <LivePersonalPlanner
      key={`${initialRequest?.intent ?? ""}:${initialRequest?.text ?? ""}`}
      lang={lang}
      timeZone={preferences?.timeZone}
      onChange={refreshPersonalCalendar}
      initialRequest={initialRequest}
    />
  </div>;
}
