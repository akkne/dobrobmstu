"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { addNaturalEvent, confirmPersonalPlan, generateManualPlan, generatePersonalPlan, readPersonalTask, type PersonalTask, type PlanPreview } from "@/lib/api/planner";
import { dateInZone, eventDate, localDate, newCommandKey, planningError, planningMidnight } from "@/lib/domain/personal-calendar";
import type { AssistantHandoff } from "@/lib/assistant-planning-handoff";
import { tr } from "@/lib/i18n/dictionaries";
import { addDays } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";

const field = "glass-inset rounded-[9px] px-2.5 py-2";

export function LivePersonalPlanner({
  lang,
  timeZone,
  onChange,
  initialRequest,
}: {
  lang: Language;
  timeZone?: string;
  onChange: () => void;
  initialRequest: AssistantHandoff | null;
}) {
  const [text, setText] = useState(() => initialRequest?.intent === "workload_plan" ? initialRequest.text : "");
  const [eventText, setEventText] = useState(() => initialRequest?.intent === "create_event" ? initialRequest.text : "");
  const [chosenFrom, setFrom] = useState<string>();
  const [chosenTo, setTo] = useState<string>();
  const today = timeZone ? dateInZone(new Date(), timeZone) : "";
  const from = chosenFrom ?? today;
  const to = chosenTo ?? (today ? addDays(today, 6) : "");
  const [proposal, setProposal] = useState<PlanPreview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [eventMessage, setEventMessage] = useState("");
  const [eventDay, setEventDay] = useState<string | null>(null);
  const [planMessage, setPlanMessage] = useState("");
  const [savedTasks, setSavedTasks] = useState<PersonalTask[]>([]);
  const [planDay, setPlanDay] = useState<string | null>(null);
  const [busy, setBusy] = useState<"event" | "plan" | "confirm" | null>(null);
  const eventKey = useRef("");
  const confirmKey = useRef("");
  const pending = useRef<AbortController | null>(null);
  const fallback = tr(lang, "Не удалось выполнить запрос.", "The request could not be completed.");
  useEffect(() => () => pending.current?.abort(), []);
  function resetProposal() {
    setProposal(null);
    setPlanDay(null);
    setSavedTasks([]);
    setSelected([]);
    confirmKey.current = "";
  }

  async function submitEvent() {
    if (!eventText.trim() || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy("event");
    setEventMessage("");
    setEventDay(null);
    eventKey.current ||= newCommandKey();
    try {
      const result = await addNaturalEvent(eventText, eventKey.current, lang, request.signal);
      if (request.signal.aborted) return;
      if (result.status === "needsClarification") {
        setEventMessage(result.fields.map(({ message }) => message).join(" "));
        return;
      }
      setEventMessage(tr(lang, `Событие сохранено: ${result.event.title}`, `Event saved: ${result.event.title}`));
      setEventDay(eventDate(result.event));
      onChange();
    } catch (error) {
      if (!request.signal.aborted) setEventMessage(planningError(error, fallback));
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(null);
    }
  }

  async function propose() {
    if (pending.current || !timeZone) return;
    resetProposal();
    setPlanMessage("");
    if (!from || !to || from > to) {
      setPlanMessage(tr(lang, "Проверьте даты периода.", "Check the dates in the planning period."));
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setBusy("plan");
    try {
      const start = planningMidnight(from, timeZone);
      const end = planningMidnight(addDays(to, 1), timeZone);
      const result = text.trim()
        ? await generatePersonalPlan(start, end, text, lang, request.signal)
        : { status: "draft" as const, proposal: await generateManualPlan(start, end, lang, request.signal) };
      if (request.signal.aborted) return;
      if (result.status === "needsClarification") {
        setPlanMessage(result.fields.map(({ message }) => message).join(" "));
        return;
      }
      setProposal(result.proposal);
      setSelected(result.proposal.items.map(({ itemId }) => itemId));
    } catch (error) {
      if (!request.signal.aborted) setPlanMessage(planningError(error, fallback));
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(null);
    }
  }

  async function confirm() {
    if (!proposal || !selected.length || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy("confirm");
    setPlanMessage("");
    confirmKey.current ||= newCommandKey();
    try {
      const result = await confirmPersonalPlan(proposal.id, proposal.revision, selected, confirmKey.current, lang, request.signal);
      if (request.signal.aborted) return;
      const first = proposal.items.find(({ itemId }) => selected.includes(itemId));
      resetProposal();
      if (first) setPlanDay(localDate(first.startsAt));
      setPlanMessage(tr(lang, `Сохранено блоков: ${result.blockIds.length}`, `Blocks saved: ${result.blockIds.length}`));
      onChange();
      const tasks = await Promise.allSettled((result.createdTaskIds ?? []).map(id => readPersonalTask(id, lang, request.signal)));
      if (!request.signal.aborted) setSavedTasks(tasks.flatMap(task => task.status === "fulfilled" ? [task.value] : []));
    } catch (error) {
      if (!request.signal.aborted) setPlanMessage(planningError(error, fallback));
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(null);
    }
  }

  const time = (value: string) => new Date(value).toLocaleString(lang, { timeZone, dateStyle: "short", timeStyle: "short" });

  return (
    <div className="grid gap-4 lg:grid-cols-2 items-stretch">
      <GlassPanel className="flex flex-col gap-3 h-full">
        <h2 className="text-lg font-semibold">{tr(lang, "Подобрать учебные блоки", "Find study blocks")}</h2>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void propose(); }}>
          <fieldset disabled={busy !== null || !timeZone} className="grid gap-3">
            <div className="grid sm:grid-cols-2 gap-2">
              <label className="grid gap-1">{tr(lang, "С даты", "From date")}
                <input required type="date" value={from} className={field} onChange={e => { setFrom(e.target.value); resetProposal(); }} />
              </label>
              <label className="grid gap-1">{tr(lang, "По дату включительно", "Through date")}
                <input required type="date" value={to} className={field} onChange={e => { setTo(e.target.value); resetProposal(); }} />
              </label>
            </div>
            <label className="grid gap-1">{tr(lang, "Пожелания к плану", "Planning preferences")}
              <textarea rows={4} maxLength={2000} value={text} className={field}
                placeholder={tr(lang, "До пятницы два часа на отчёт. Завтра с 16:00 до 19:00 занят.", "Two hours for the report by Friday. Busy tomorrow from 16:00 to 19:00.")}
                onChange={e => { setText(e.target.value); resetProposal(); }} />
            </label>
            <PrimaryPill type="submit">
              {busy === "plan" ? tr(lang, "Подбираю время…", "Finding time…") : proposal ? tr(lang, "Пересчитать", "Recalculate")
                : text.trim() ? tr(lang, "Спланировать с ИИ", "Plan with AI") : tr(lang, "Подобрать время", "Find time")}
            </PrimaryPill>
          </fieldset>
        </form>
        {proposal && (
          <section className="grid gap-2" aria-label={tr(lang, "Предложенные блоки", "Suggested blocks")}>
            <p className="text-sm text-ink-muted">{tr(lang, "Подтвердить до", "Confirm by")} {time(proposal.expiresAt)}</p>
            {proposal.items.map(item => (
              <label key={item.itemId} className="glass-inset rounded-lg p-2 flex items-center gap-2">
                <input type="checkbox" checked={selected.includes(item.itemId)} disabled={busy !== null}
                  onChange={e => {
                    confirmKey.current = "";
                    setSelected(e.target.checked ? [...selected, item.itemId] : selected.filter(id => id !== item.itemId));
                  }} />
                <span>{item.title}<br /><small>{time(item.startsAt)} – {time(item.endsAt)}</small></span>
              </label>
            ))}
            {proposal.unscheduled.length > 0 && <div>
              <h3 className="font-medium">{tr(lang, "Не поместилось", "Unscheduled work")}</h3>
              <ul className="list-disc pl-5">{proposal.unscheduled.map((item, i) => <li key={i}>{item.title} · {item.remainingMinutes} {tr(lang, "мин", "min")}</li>)}</ul>
            </div>}
            <ul className="text-sm text-ink-muted">
              <li>{tr(lang, "Дневной предел по настройкам", "Daily limit from preferences")} · {proposal.limits.maxStudyMinutesPerDay} {tr(lang, "мин", "min")}</li>
              <li>{tr(lang, "Перерыв", "Break")} · {proposal.limits.breakMinutes} {tr(lang, "мин", "min")}</li>
              {proposal.constraints.additionalBusyIntervals?.map(w => <li key={w.startsAt + w.endsAt}>{tr(lang, "Занято", "Busy")} {time(w.startsAt)} – {time(w.endsAt)}</li>)}
              {proposal.constraints.allowedWindows?.map(w => <li key={w.startsAt + w.endsAt}>{tr(lang, "Доступно", "Available")} {time(w.startsAt)} – {time(w.endsAt)}</li>)}
              {proposal.constraints.dailyLimits?.map(w => <li key={w.date ?? "all"}>{w.date ?? tr(lang, "Каждый день", "Every day")} · {tr(lang, "не более", "at most")} {w.minutes} {tr(lang, "мин", "min")}</li>)}
            </ul>
            <GlassPill disabled={busy !== null || !selected.length} onClick={() => void confirm()}>
              {busy === "confirm" ? tr(lang, "Сохраняю…", "Saving…") : tr(lang, "Подтвердить выбранные блоки", "Confirm selected blocks")}
            </GlassPill>
          </section>
        )}
        {planMessage && <p role="status">{planMessage}</p>}
        {savedTasks.length > 0 && <div>
          <h3 className="font-medium">{tr(lang, "Сохранённые задачи", "Saved tasks")}</h3>
          <ul className="list-disc pl-5">{savedTasks.map(task => <li key={task.id}>
            {task.title}{task.estimatedMinutes ? ` · ${task.estimatedMinutes} ${tr(lang, "мин", "min")}` : ""}
          </li>)}</ul>
        </div>}
        {planDay && <Link className="underline" href={`/calendar?date=${planDay}`}>{tr(lang, "Открыть календарь", "Open Calendar")}</Link>}
      </GlassPanel>

      <GlassPanel className="flex flex-col gap-3 h-full">
        <h2 className="text-lg font-semibold">{tr(lang, "Добавить событие с ИИ", "Add an event with AI")}</h2>
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void submitEvent(); }}>
          <label className="grid gap-1">
            {tr(lang, "Описание события", "Event description")}
            <textarea required rows={4} maxLength={2000} className={field} value={eventText} disabled={busy !== null}
              onChange={e => {
                setEventText(e.target.value);
                eventKey.current = "";
                setEventDay(null);
                setEventMessage("");
              }}
              placeholder={tr(lang, "Завтра с 18:00 до 19:30 тренировка в спортзале", "Training at the gym tomorrow from 18:00 to 19:30")} />
          </label>
          <PrimaryPill type="submit" disabled={busy !== null}>
            {busy === "event" ? tr(lang, "Обрабатываю…", "Processing…") : tr(lang, "Добавить событие", "Add event")}
          </PrimaryPill>
        </form>
        {eventMessage && <p role="status">{eventMessage}</p>}
        {eventDay && <Link className="underline" href={`/calendar?date=${eventDay}`}>{tr(lang, "Открыть календарь", "Open Calendar")}</Link>}
      </GlassPanel>
    </div>
  );
}
