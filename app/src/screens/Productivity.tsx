import { useEffect, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { z } from "zod";
import { event, groupPost, items, note, query, segment, type Note, type Task } from "../api/contracts";
import { asPortalTask, createGroupAssignment, readWorkTasks, readWorkload, removeWorkTask, saveWorkTask, setWorkTaskDone, timeZone, type Workload } from "../api/workload";
import {
  addDays, dateShort, deadlineRemainingMinutes, formatDuration, formatRemainingTime, today, validDate,
} from "../dates";
import { readPreferences, savePreferences, type Preferences } from "../api/workload";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, Toggle, useConfirm, usePalette } from "../ui";

export function Tasks() {
  const { api, t, lang } = useSettings();
  const { navigate } = usePortal();
  const [done, setDone] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const resource = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask)), lang);
  const summary = useResource(() => readWorkload(api, today()), `${lang}:${today()}`);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return <Page>
    <Card title={t("Распределение нагрузки", "Workload")}>
      <Data resource={summary}>{(snapshot) => <WorkloadSummary snapshot={snapshot} now={now} />}</Data>
      <Row>
        <Button primary label={t("Добавить задачу", "Add task")} onPress={() => navigate({ name: "task" })} />
        <Button label={t("Планировщик", "Planner")} onPress={() => navigate({ name: "planner" })} />
      </Row>
    </Card>
    <Card>
      <Row>
        <Button label={t("Предстоит", "Upcoming")} selected={!done} onPress={() => setDone(false)} />
        <Button label={t("Готово", "Completed")} selected={done} onPress={() => setDone(true)} />
      </Row>
      <Data resource={{ ...resource, data: resource.data?.filter((item) => item.done === done) }}>
        {(tasks) => tasks.map((item) => <Entry key={item.id} title={item.title}
          detail={[item.subject, item.dueDate ? dateShort(item.dueDate.slice(0, 10), lang) : undefined,
            item.dueDate ? formatRemainingTime(deadlineRemainingMinutes(item.dueDate, now) ?? 0, lang) : undefined,
            formatDuration(item.minutes, lang)].filter(Boolean).join(" · ")}
          onPress={() => navigate({ name: "task", task: item })} />)}
      </Data>
    </Card>
  </Page>;
}

function WorkloadSummary({ snapshot, now }: { snapshot: Workload; now: Date }) {
  const { t, lang } = useSettings();
  const p = usePalette();
  const { totals } = snapshot;
  const categories = [
    { key: "homework", label: t("Домашняя работа", "Homework"), color: p.accent },
    { key: "prep", label: t("Подготовка", "Preparation"), color: p.cta },
    { key: "other", label: t("Другое", "Other"), color: p.warning },
  ].map((item) => ({ ...item, value: snapshot.taskCategories.find((category) => category.category === item.key) }));
  const maxChart = Math.max(1, ...snapshot.dailySeries.map((item) => Math.max(item.totalMin, item.capacityMinutes)));
  const intensity: Record<Workload["totals"]["intensity"], [string, string]> = {
    light: ["Низкая", "Light"], balanced: ["Сбалансированная", "Balanced"],
    elevated: ["Повышенная", "Elevated"], high: ["Высокая", "High"],
  };
  return <View style={{ gap: 10 }}>
    <View>
      <Label kind="metric">{formatDuration(totals.weeklyTotalMinutes, lang)}</Label>
      <Label kind="muted">{t("Общая нагрузка на неделю", "Total weekly workload")}</Label>
    </View>
    <Row style={{ justifyContent: "space-between" }}>
      <Label kind="muted">{t("Занятия", "Classes")} · {formatDuration(totals.classMinutes, lang)}</Label>
      <Label kind="muted">{t("Задачи", "Tasks")} · {formatDuration(totals.weeklyTaskMinutes, lang)}</Label>
    </Row>
    <Row style={{ justifyContent: "space-between" }}>
      <Label kind="muted">{t("Осталось", "Remaining")} · {formatDuration(totals.openTaskMinutes, lang)}</Label>
      <Label kind={totals.overdueTasks ? "danger" : "accent"}>{t("Интенсивность", "Intensity")} · {t(...intensity[totals.intensity])}</Label>
    </Row>
    <Label kind="muted">{t("Нагрузка по дням", "Daily workload")}</Label>
    <View style={{ flexDirection: "row", gap: 7, alignItems: "flex-end", height: 100 }}>
      {snapshot.dailySeries.map((item) => <View key={item.day} style={{ flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center", gap: 3 }}>
        <Label kind="muted">{item.totalMin ? Math.round(item.totalMin / 60) : ""}</Label>
        <View accessibilityLabel={`${item.day} · ${item.totalMin} min`} style={{ width: "100%", height: 68, borderRadius: 8, justifyContent: "flex-end", backgroundColor: p.inset }}>
          <View style={{ height: Math.max(item.totalMin ? 6 : 0, item.totalMin / maxChart * 68), borderRadius: 8,
            backgroundColor: item.intensity === "high" ? p.danger : item.intensity === "elevated" ? p.warning : p.cta }} />
        </View>
        <Label kind="muted">{dateShort(item.day, lang).split(" ")[0]}</Label>
      </View>)}
    </View>
    <Label kind="muted">{t("Нагрузка по типам задач", "Workload by task type")}</Label>
    <View accessibilityLabel={t("Распределение времени по типам задач", "Time distribution by task type")}
      style={{ height: 12, borderRadius: 999, overflow: "hidden", flexDirection: "row", backgroundColor: p.inset }}>
      {categories.filter((item) => (item.value?.pendingMinutes ?? 0) > 0).map((item) => <View key={item.key}
        style={{ width: `${totals.openTaskMinutes ? (item.value?.pendingMinutes ?? 0) / totals.openTaskMinutes * 100 : 0}%`, backgroundColor: item.color }} />)}
    </View>
    {categories.map((item) => <View key={item.key} style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.color }} />
      <Label kind="muted">{item.label}</Label><View style={{ flex: 1 }} />
      <Label kind="muted">{formatDuration(item.value?.pendingMinutes ?? 0, lang)}</Label>
    </View>)}
    {snapshot.deadlineLoads.length > 0 && <>
      <Label kind="muted">{t("Сроки сдачи", "Deadlines")}</Label>
      {snapshot.deadlineLoads.map((item) => {
        const remaining = deadlineRemainingMinutes(item.nearestDueAt, now) ?? item.remainingMinutes;
        const urgent = item.urgency === "overdue" || item.urgency === "today";
        return <View key={item.day} style={{ gap: 4 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Label>{dateShort(item.day, lang)} · {t(`задач: ${item.count}`, `tasks: ${item.count}`)}</Label>
            <Label kind="muted">{formatDuration(item.minutes, lang)}</Label>
          </Row>
          <View style={{ height: 6, borderRadius: 999, overflow: "hidden", backgroundColor: p.inset }}>
            <View style={{ width: `${Math.min(100, item.urgencyPct)}%`, height: "100%", backgroundColor: urgent ? p.danger : item.urgency === "soon" ? p.warning : p.cta }} />
          </View>
          <Row style={{ justifyContent: "space-between" }}>
            <Label kind={urgent ? "danger" : item.urgency === "soon" ? "warning" : "muted"}>{formatRemainingTime(remaining, lang)}</Label>
            <Label kind="muted">{t(`высокий приоритет: ${item.highPriorityCount}`, `high priority: ${item.highPriorityCount}`)}</Label>
          </Row>
        </View>;
      })}
    </>}
    {!totals.openTaskMinutes && <Label kind="muted">{t("Нет открытых задач", "No open tasks")}</Label>}
  </View>;
}

export function TaskForm({ record, groupTask }: { record?: Task; groupTask?: boolean }) {
  const { api, t, lang } = useSettings();
  const { user, back } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const [title, setTitle] = useState(record?.title ?? "");
  const [description, setDescription] = useState(record?.description ?? "");
  const [dueDate, setDue] = useState(record?.dueDate?.slice(0, 10) ?? today());
  const [minutes, setMinutes] = useState(String(record?.minutes ?? 30));
  const [subject, setSubject] = useState(record?.subject ?? "");
  const [priority, setPriority] = useState<Task["priority"]>(record?.priority ?? "normal");
  const [category, setCategory] = useState<Task["category"]>(record?.category ?? "homework");
  const [done, setDone] = useState(record?.done ?? false);
  const duration = Number(minutes);
  const valid = title.trim() && (!dueDate || validDate(dueDate)) && /^\d+$/.test(minutes) &&
    duration >= 1 && duration <= 10080;
  const save = () => action.run(async () => {
    if (record?.kind === "groupAssignment") {
      await setWorkTaskDone(api, record, done);
      back();
      return;
    }
    const body = {
      title: title.trim(), description: description.trim(), category, subjectLabel: subject.trim() || null,
      offeringId: null, due: dueDate ? { kind: "date" as const, date: dueDate, timeZone: timeZone() } : null,
      estimatedMinutes: duration, priority,
    };
    if (groupTask) {
      if (!user.leadGroupId) throw new Error(t("Для старосты не назначена группа.", "No group is assigned to this representative."));
      await createGroupAssignment(api, user.leadGroupId, body);
      back();
      return;
    }
    const updated = await saveWorkTask(api, body, record ?? null);
    if (record && done !== record.done) await setWorkTaskDone(api, { ...record, revision: updated.revision }, done);
    back();
  });

  return <Page><Card title={groupTask ? t("Задача группы", "Group task") : undefined}>
    {record?.kind === "groupAssignment" ? <Label kind="muted">{t("Общее задание группы", "Group assignment")}</Label> : <>
    <Field label={t("Название", "Title")} value={title} onChangeText={setTitle} maxLength={100} />
    <Field label={t("Предмет", "Subject")} value={subject} onChangeText={setSubject} maxLength={150} />
    <Field label={t("Описание", "Description")} value={description} onChangeText={setDescription} multiline maxLength={8000} />
    <Field label={t("Срок (ГГГГ-ММ-ДД)", "Due date (YYYY-MM-DD)")} value={dueDate} onChangeText={setDue} maxLength={10} />
    <Field label={t("Длительность, мин", "Duration, min")} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={5} />
    <Label kind="muted">{t("Приоритет", "Priority")}</Label>
    <Row>{([["low", "Низкий", "Low"], ["normal", "Средний", "Normal"], ["high", "Высокий", "High"]] as const)
      .map(([key, ru, en]) => <Button key={key} label={t(ru, en)} selected={key === priority} onPress={() => setPriority(key)} />)}</Row>
    <Label kind="muted">{t("Категория", "Category")}</Label>
    <Row>{([["homework", "Домашняя работа", "Homework"], ["prep", "Подготовка", "Preparation"], ["other", "Другое", "Other"]] as const)
      .map(([key, ru, en]) => <Button key={key} label={t(ru, en)} selected={key === category} onPress={() => setCategory(key)} />)}</Row>
    </>}
    {!!record && <Toggle label={t("Выполнено", "Completed")} value={done} onChange={setDone} />}
    <ActionState action={action} />
    <Button primary label={t("Сохранить", "Save")} disabled={(record?.kind !== "groupAssignment" && !valid) || action.busy} onPress={() => void save()} />
    {record && record.kind !== "groupAssignment" && <Button label={t("Удалить", "Delete")} disabled={action.busy} onPress={() =>
      confirm(t("Удалить задачу?", "Delete this task?"), () => void action.run(async () => {
        await removeWorkTask(api, record);
        back();
      }))} />}
    {record?.dueDate && <Label kind="muted">{dateShort(record.dueDate.slice(0, 10), lang)}</Label>}
  </Card></Page>;
}

export function Notes() {
  const { api, t, lang } = useSettings();
  const { navigate } = usePortal();
  const [search, setSearch] = useState("");
  const resource = useResource(() => api.request("/notes", items(note)).then((r) => r.items), lang);
  const list = resource.data?.filter((item) =>
    [item.title, item.subtitle, item.text].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a, b) => Number(b.saved) - Number(a.saved));
  return <Page><Card>
    <Button primary label={t("Новая заметка", "New note")} onPress={() => navigate({ name: "note" })} />
    <Field label={t("Поиск заметок", "Search notes")} value={search} onChangeText={setSearch} />
    <Data resource={{ ...resource, data: list }}>{(records) => records.map((item) =>
      <Entry key={item.id} title={item.title} detail={[item.subtitle, item.date].filter(Boolean).join(" · ")}
        right={item.saved ? t("Закладка", "Saved") : undefined} onPress={() => navigate({ name: "note", note: item })} />)}
    </Data>
  </Card></Page>;
}

export function NoteForm({ record }: { record?: Note }) {
  const { api, t } = useSettings();
  const { back } = usePortal();
  const [title, setTitle] = useState(record?.title ?? "");
  const [subtitle, setSubtitle] = useState(record?.subtitle ?? "");
  const [text, setText] = useState(record?.text ?? "");
  const [saved, setSaved] = useState(Boolean(record?.saved));
  const action = useAction();
  const confirm = useConfirm();
  const path = record ? `/notes/${segment(record.id)}` : "/notes";
  return <Page><Card>
    <Field label={t("Название", "Title")} value={title} onChangeText={setTitle} maxLength={100} />
    <Field label={t("Подзаголовок", "Subtitle")} value={subtitle} onChangeText={setSubtitle} maxLength={140} />
    <Field label={t("Текст", "Text")} value={text} onChangeText={setText} multiline maxLength={1000} />
    {record && <Toggle label={t("В закладках", "Bookmarked")} value={saved} onChange={setSaved} />}
    <ActionState action={action} />
    <Button primary label={t("Сохранить", "Save")} disabled={!title.trim() || !text.trim() || action.busy}
      onPress={() => void action.run(async () => {
        await api.request(path, note, { method: record ? "PATCH" : "POST", body: {
          title: title.trim(), subtitle: subtitle.trim(), text: text.trim(), ...(record ? { saved } : {}),
        } });
        back();
      })} />
    {record && <Button label={t("Удалить", "Delete")} disabled={action.busy} onPress={() =>
      confirm(t("Удалить заметку?", "Delete this note?"), () => void action.run(async () => {
        await api.command(path, { method: "DELETE" });
        back();
      }))} />}
  </Card></Page>;
}

export function Planner() {
  const { api, t, lang } = useSettings();
  const action = useAction();
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(addDays(today(), 6));
  const [wishes, setWishes] = useState("");
  const [preview, setPreview] = useState<PlanPreview>();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState("");
  const [message, setMessage] = useState("");
  const prefs = useResource(() => readPreferences(api), lang);
  const calculate = async (value: Preferences) => {
    if (!validDate(from) || !validDate(to) || from > to) throw new Error(t("Проверьте даты периода.", "Check the planning dates."));
    const start = planningMidnight(from, value.timeZone);
    const end = planningMidnight(addDays(to, 1), value.timeZone);
    const result = wishes.trim()
      ? await api.request("/assistant/planner/proposals", aiPlanResult, { method: "POST", body: { from: start, to: end, text: wishes.trim() } })
      : { status: "draft" as const, proposal: await api.request("/planner/proposals", proposalResult, { method: "POST", body: { from: start, to: end } }) };
    if (result.status === "needsClarification") {
      setMessage(result.fields.map((item) => item.message).join(" "));
      return;
    }
    setPreview(result.proposal);
    setSelected(result.proposal.items.map((item) => item.itemId));
    setConfirmId(randomUUID());
    setMessage("");
  };
  const weekdays = [
    [1, "Понедельник", "Monday"], [2, "Вторник", "Tuesday"], [3, "Среда", "Wednesday"],
    [4, "Четверг", "Thursday"], [5, "Пятница", "Friday"], [6, "Суббота", "Saturday"], [7, "Воскресенье", "Sunday"],
  ] as const;
  return <Page>
    <Card title={t("Удобное время для учёбы", "Preferred study time")}>
      <Data resource={prefs}>{(data) => <PlannerPreferences key={JSON.stringify(data)} value={data} weekdays={weekdays}
        busy={action.busy} save={(body) => void action.run(async () => {
          await savePreferences(api, body);
          prefs.retry();
        })} />}</Data>
    </Card>
    <Card title={t("Подобрать учебные блоки", "Find study blocks")}>
      <Field label={t("С даты", "From date")} value={from} onChangeText={setFrom} maxLength={10} />
      <Field label={t("По дату включительно", "Through date")} value={to} onChangeText={setTo} maxLength={10} />
      <Field label={t("Пожелания к плану", "Planning preferences")} value={wishes} onChangeText={setWishes} multiline maxLength={2000}
        placeholder={t("Например: до пятницы два часа на отчёт", "For example: two hours for the report by Friday")} />
      <Button primary label={wishes.trim() ? t("Спланировать с ИИ", "Plan with AI") : t("Подобрать время", "Find time")}
        disabled={action.busy || !prefs.data} onPress={() => void action.run(async () => { if (prefs.data) await calculate(prefs.data); })} />
      {!!message && <Label kind="warning">{message}</Label>}
    </Card>
    {preview && <Card title={t("Предложенные окна", "Suggested blocks")}>
      {!preview.items.length && <Label kind="muted">{t("Свободные окна не найдены.", "No available blocks found.")}</Label>}
      {preview.items.map((item) => <Toggle key={item.itemId} value={selected.includes(item.itemId)}
        label={`${item.title} · ${new Date(item.startsAt).toLocaleString(lang, { timeZone: preview.limits.timeZone, dateStyle: "short", timeStyle: "short" })}–${new Date(item.endsAt).toLocaleTimeString(lang, { timeZone: preview.limits.timeZone, hour: "2-digit", minute: "2-digit" })}`}
        onChange={(on) => {
          setSelected((previous) => on ? [...previous, item.itemId] : previous.filter((id) => id !== item.itemId));
          setConfirmId(randomUUID());
        }} />)}
      {preview.unscheduled.map((item, index) => <Entry key={`${item.title}:${index}`} title={item.title} detail={
        `${t("Без окна", "Unscheduled")} · ${formatDuration(item.remainingMinutes, lang)}`} />)}
      <Row>
        <Button primary label={t("Подтвердить выбранные блоки", "Confirm selected blocks")} disabled={action.busy || !selected.length}
          onPress={() => void action.run(async () => {
            const result = await api.request(`/planner/proposals/${segment(preview.id)}/confirm`, confirmation, {
              method: "POST", idempotencyKey: confirmId, body: { revision: preview.revision, itemIds: selected },
            });
            setPreview(undefined);
            setMessage(t(`Сохранено блоков: ${result.blockIds.length}`, `Blocks saved: ${result.blockIds.length}`));
          })} />
        <Button label={t("Закрыть предложение", "Dismiss proposal")} disabled={action.busy} onPress={() => setPreview(undefined)} />
      </Row>
    </Card>}
    <ActionState action={action} />
  </Page>;
}

const planItem = z.object({ itemId: z.string().uuid(), title: z.string(), startsAt: z.string(), endsAt: z.string() });
const proposalSchema = z.object({
  id: z.string().uuid(), revision: z.number().int(), expiresAt: z.string(), items: z.array(planItem),
  limits: z.object({ timeZone: z.string(), maxStudyMinutesPerDay: z.number(), breakMinutes: z.number() }),
  unscheduled: z.array(z.object({ title: z.string(), remainingMinutes: z.number().int() })),
  constraints: z.object({ additionalBusyIntervals: z.array(z.object({ startsAt: z.string(), endsAt: z.string() })).optional(),
    allowedWindows: z.array(z.object({ startsAt: z.string(), endsAt: z.string() })).optional(),
    dailyLimits: z.array(z.object({ date: z.string().nullable(), minutes: z.number() })).optional() }),
});
type PlanPreview = z.infer<typeof proposalSchema>;
const proposalResult = proposalSchema.extend({ status: z.literal("draft") });
const aiPlanResult = z.discriminatedUnion("status", [
  z.object({ status: z.literal("needsClarification"), fields: z.array(z.object({ field: z.string(), message: z.string() })) }),
  z.object({ status: z.literal("draft"), proposal: proposalSchema }),
]);
const confirmation = z.object({ blockIds: z.array(z.string()), createdTaskIds: z.array(z.string()).optional() });

function planningMidnight(day: string, zone: string) {
  const utcDay = Date.parse(`${day}T00:00:00Z`);
  const formatter = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short" });
  let low = Math.floor(utcDay / 60_000) - 2160;
  let high = low + 4320;
  while (low < high) {
    const minute = Math.floor((low + high) / 2);
    if (formatter.format(minute * 60_000) < day) low = minute + 1;
    else high = minute;
  }
  return new Date(low * 60_000).toISOString();
}

function PlannerPreferences({ value, save, busy, weekdays }: {
  value: Preferences; save: (value: Preferences) => void; busy: boolean;
  weekdays: ReadonlyArray<readonly [number, string, string]>;
}) {
  const { t } = useSettings();
  const [data, setData] = useState(value);
  const updateDay = (day: number, enabled: boolean) => setData((current) => ({ ...current, weeklyWindows: enabled
    ? [...current.weeklyWindows, { dayOfWeek: day, start: "17:00", end: "19:00" }]
    : current.weeklyWindows.filter((window) => window.dayOfWeek !== day) }));
  const updateWindow = (index: number, patch: Partial<Preferences["weeklyWindows"][number]>) => setData((current) => ({
    ...current, weeklyWindows: current.weeklyWindows.map((window, i) => i === index ? { ...window, ...patch } : window),
  }));
  const valid = data.timeZone.trim() && data.maxStudyMinutesPerDay >= data.minBlockMinutes &&
    data.preferredBlockMinutes >= data.minBlockMinutes && data.weeklyWindows.every((window) => window.start < window.end);
  return <>
    <Field label={t("Часовой пояс (IANA)", "Time zone (IANA)")} value={data.timeZone} onChangeText={(timeZone) => setData({ ...data, timeZone })} maxLength={100} />
    <Field label={t("Дневной лимит, мин", "Daily limit, min")} value={String(data.maxStudyMinutesPerDay)} keyboardType="number-pad" maxLength={4}
      onChangeText={(text) => setData({ ...data, maxStudyMinutesPerDay: Number(text) || 0 })} />
    <Field label={t("Длительность блока, мин", "Block length, min")} value={String(data.preferredBlockMinutes)} keyboardType="number-pad" maxLength={4}
      onChangeText={(text) => setData({ ...data, preferredBlockMinutes: Number(text) || 0 })} />
    <Field label={t("Минимальный блок, мин", "Minimum block, min")} value={String(data.minBlockMinutes)} keyboardType="number-pad" maxLength={4}
      onChangeText={(text) => setData({ ...data, minBlockMinutes: Number(text) || 0 })} />
    <Field label={t("Перерыв, мин", "Break, min")} value={String(data.breakMinutes)} keyboardType="number-pad" maxLength={3}
      onChangeText={(text) => setData({ ...data, breakMinutes: Number(text) || 0 })} />
    {weekdays.map(([day, ru, en]) => {
      const windows = data.weeklyWindows.map((window, index) => ({ ...window, index })).filter((window) => window.dayOfWeek === day);
      return <View key={day} style={{ gap: 7 }}>
        <Toggle label={t(ru, en)} value={windows.length > 0} onChange={(enabled) => updateDay(day, enabled)} />
        {windows.map((window) => <Row key={window.index}>
          <Field label={t("Начало", "Start")} value={window.start} onChangeText={(start) => updateWindow(window.index, { start })} maxLength={5} />
          <Field label={t("Конец", "End")} value={window.end} onChangeText={(end) => updateWindow(window.index, { end })} maxLength={5} />
          <Button label={t("Убрать", "Remove")} onPress={() => setData((current) => ({ ...current,
            weeklyWindows: current.weeklyWindows.filter((_, i) => i !== window.index) }))} />
        </Row>)}
        {windows.length > 0 && <Button label={t("Добавить окно", "Add window")} disabled={data.weeklyWindows.length >= 56}
          onPress={() => setData((current) => ({ ...current, weeklyWindows: [...current.weeklyWindows, { dayOfWeek: day, start: "17:00", end: "18:00" }] }))} />}
      </View>;
    })}
    <Button label={t("Сохранить настройки", "Save preferences")} disabled={busy || !valid}
      onPress={() => save({ ...data, timeZone: data.timeZone.trim() })} />
  </>;
}

export function Lead() {
  const { user, navigate } = usePortal();
  const group = user.leadGroupId;
  const { api, t, lang } = useSettings();
  const [title, setTitle] = useState("");
  const action = useAction();
  const confirm = useConfirm();
  const key = `${group}:${lang}`;
  const posts = useResource(() => api.request(query("/group-posts", { groupId: group! }), items(groupPost)).then((r) => r.items), key, Boolean(group));
  const tasks = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask).filter((item) => item.ownerGroup === group)), key, Boolean(group));
  const events = useResource(() => api.request(query("/planner/events", { groupId: group! }), items(event))
    .then((r) => r.items.filter((item) => item.kind === "groupEvent" && item.group === group)), key, Boolean(group));
  return <Page>{group ? <>
    <Card title={group}>
      <Field label={t("Объявление для группы", "Group announcement")} value={title} onChangeText={setTitle} maxLength={240} />
      <Button primary label={t("Опубликовать", "Publish")} disabled={!title.trim() || action.busy}
        onPress={() => confirm(t("Опубликовать объявление?", "Publish the announcement?"), () => void action.run(async () => {
          await api.request("/group-posts", groupPost, { method: "POST", body: { groupId: group, title: title.trim() } });
          setTitle("");
          posts.retry();
        }))} />
      <ActionState action={action} />
      <Data resource={posts}>{(list) => list.map((item) => <Entry key={item.id} title={item.title} detail={item.createdAt.slice(0, 10)} />)}</Data>
    </Card>
    <Card title={t("Задачи группы", "Group tasks")}>
      <Data resource={tasks}>{(list) => list.map((item) => <Entry key={item.id} title={item.title} detail={item.dueDate}
        onPress={() => navigate({ name: "task", task: item, groupTask: true })} />)}</Data>
      <Button label={t("Добавить задачу группы", "Add group task")} onPress={() => navigate({ name: "task", groupTask: true })} />
    </Card>
    <Card title={t("События группы", "Group events")}>
      <Data resource={events}>{(list) => list.map((item) => <View key={item.id}>
        <Entry title={item.title} detail={`${item.day} · ${item.start}–${item.end}`} />
        <Button label={t("Удалить", "Delete")} disabled={action.busy} onPress={() =>
          confirm(t("Удалить событие группы?", "Delete the group event?"), () => void action.run(async () => {
            await api.command(`/planner/events/${segment(item.id)}`, { method: "DELETE" });
            events.retry();
          }))} />
      </View>)}</Data>
      <Button label={t("Добавить событие группы", "Add group event")} onPress={() => navigate({ name: "event", day: today(), groupEvent: true })} />
    </Card>
  </> : <Card><Label>{t("Для старосты не назначена группа.", "No group is assigned to this representative.")}</Label></Card>}</Page>;
}
