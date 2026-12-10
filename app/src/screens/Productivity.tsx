import { useEffect, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { z } from "zod";
import { event, groupPost, items, note, query, segment, type Note, type Task } from "../api/contracts";
import { asPortalTask, createGroupAssignment, readWorkTasks, readWorkload, removeWorkTask, saveWorkTask, setWorkTaskStatus, timeZone } from "../api/workload";
import {
  addDays, dateShort, deadlineRemainingMinutes, formatDuration, formatRemainingTime, today, validDate, weekLabel, weekStart,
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
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const action = useAction();
  const ordered = resource.data?.filter(item => item.done === done).sort((a, b) =>
    (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || Number(b.priority === "high") - Number(a.priority === "high"));
  return <Page>
    <Row>
      <Button primary label={t("Добавить задачу", "Add task")} onPress={() => navigate({ name: "task" })} />
      <Button label={t("Добавить с ИИ", "Add with AI")} onPress={() => navigate({ name: "planner", compose: true })} />
    </Row>
    <Card>
      <Row>
        <Button label={t("Предстоит", "Upcoming")} selected={!done} onPress={() => setDone(false)} />
        <Button label={t("Готово", "Completed")} selected={done} onPress={() => setDone(true)} />
      </Row>
      <Data resource={{ ...resource, data: ordered }} empty={done ? t("Выполненных задач пока нет", "No completed tasks yet") : t("Нет открытых задач", "No open tasks")}>
        {tasks => tasks.map(item => <View key={item.id}>
          <Entry title={item.title} right={item.priority === "high" ? t("Высокий приоритет", "High priority") : undefined}
            detail={[item.subject, item.dueDate ? dateShort(item.dueDate.slice(0, 10), lang) : t("Без срока", "No deadline"),
              item.dueDate && !item.done ? formatRemainingTime(deadlineRemainingMinutes(item.dueDate, now) ?? 0, lang) : undefined,
              item.minutes ? formatDuration(item.minutes, lang) : undefined, item.status === "inProgress" && t("В работе", "In progress")].filter(Boolean).join(" · ")}
            onPress={() => navigate({ name: "task", task: item })} />
          <Button variant="plain" label={done ? t("Вернуть в работу", "Reopen") : t("Отметить выполненной", "Mark complete")}
            disabled={action.busy || resource.loading} onPress={() => void action.run(async () => {
              await setWorkTaskStatus(api, item, done ? "todo" : "done"); resource.retry();
            })} />
        </View>)}
      </Data>
      <ActionState action={action} />
    </Card>
  </Page>;
}

export function WorkloadView({ week, setWeek }: { week: string; setWeek: (week: string) => void }) {
  const { api, lang, t } = useSettings();
  const { navigate } = usePortal();
  const summary = useResource(() => readWorkload(api, week), `${lang}:${week}`);
  const p = usePalette();
  const priorityLabels = { low: t("Низкий", "Low"), normal: t("Средний", "Normal"), high: t("Высокий", "High") };
  const labels = { homework: t("Домашняя работа", "Homework"), prep: t("Подготовка", "Preparation"), other: t("Другое", "Other") };
  const mix: Record<string, string> = { ...labels, classes: t("Занятия", "Classes"), tasks: t("Задачи", "Tasks"), personal: t("Личное", "Personal"),
    lecture: t("Лекции", "Lectures"), practice: t("Практика", "Practice"), seminar: t("Семинары", "Seminars"), online: t("Онлайн", "Online"),
    task: t("Задачи", "Tasks"), unknown: t("Другие занятия", "Other classes") };
  const meter = (amount: number) => <View style={{ height: 7, borderRadius: 4, overflow: "hidden", backgroundColor: p.inset }}>
    <View style={{ width: `${Math.min(100, amount)}%`, height: "100%", backgroundColor: p.cta }} /></View>;
  return <Page><Card title={weekLabel(week, lang)}>
    <Row><Button label={t("Предыдущая неделя", "Previous week")} onPress={() => setWeek(addDays(week, -7))} />
      <Button label={t("Следующая неделя", "Next week")} onPress={() => setWeek(addDays(week, 7))} /></Row>
    <Row><Button primary label={t("Добавить задание", "Add assignment")} onPress={() => navigate({ name: "task", day: week === weekStart(today()) ? today() : week })} />
      <Button label={t("Добавить с ИИ", "Add with AI")} onPress={() => navigate({ name: "planner", week, compose: true })} /></Row>
  </Card><Data resource={summary}>{snapshot => <>
    <Card title={t("Прогресс задач", "Task progress")}><Label kind="metric">{snapshot.totals.completedTasks} / {snapshot.totals.totalTasks}</Label>
      {meter(snapshot.totals.completionPct)}</Card>
    <Card title={t("По типам заданий", "By assignment type")}>{snapshot.taskCategories.map(entry => <View key={entry.category}>
      <Entry title={labels[entry.category]} right={String(entry.count)} detail={formatDuration(entry.pendingMinutes, lang)} />{meter(entry.sharePct)}</View>)}</Card>
    <Card title={t("Структура недели", "Weekly breakdown")}><Label kind="metric">{formatDuration(snapshot.totals.weeklyTotalMinutes, lang)}</Label>
      {snapshot.activityMix.map(entry => <Entry key={entry.id} title={mix[entry.id] ?? t("Другое", "Other")} right={formatDuration(entry.minutes, lang)} />)}</Card>
    <Card title={t("Приоритеты", "Priorities")}>{snapshot.priorities.map(entry => <Entry key={entry.priority} title={priorityLabels[entry.priority]}
      detail={formatDuration(entry.pendingMinutes, lang)} right={String(entry.count)} />)}</Card>
  </>}</Data></Page>;
}

export function TaskForm({ record, groupTask, day }: { record?: Task; groupTask?: boolean; day?: string }) {
  const { api, t, lang } = useSettings();
  const { user, back } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const [title, setTitle] = useState(record?.title ?? "");
  const [description, setDescription] = useState(record?.description ?? "");
  const [dueDate, setDue] = useState(record ? record.dueDate?.slice(0, 10) ?? "" : day ?? today());
  const [minutes, setMinutes] = useState(record ? String(record.minutes || "") : "30");
  const [subject, setSubject] = useState(record?.subject ?? "");
  const [priority, setPriority] = useState<Task["priority"]>(record?.priority ?? "normal");
  const [category, setCategory] = useState<Task["category"]>(record?.category ?? "homework");
  const [status, setStatus] = useState<NonNullable<Task["status"]>>(record?.status ?? (record?.done ? "done" : "todo"));
  const duration = Number(minutes);
  const valid = title.trim() && (!dueDate || validDate(dueDate)) && (!minutes || (/^\d+$/.test(minutes) && duration >= 1 && duration <= 10080));
  const save = () => action.run(async () => {
    if (record?.kind === "groupAssignment") {
      await setWorkTaskStatus(api, record, status);
      back();
      return;
    }
    const body = {
      title: title.trim(), description: description.trim() || null, category, subjectLabel: subject.trim() || null,
      offeringId: record?.offeringId ?? null, due: record && dueDate === (record.dueDate?.slice(0, 10) ?? "") ? record.due ?? null : dueDate ? { kind: "date" as const, date: dueDate, timeZone: timeZone() } : null,
      estimatedMinutes: minutes ? duration : null, priority, status,
    };
    if (groupTask) {
      if (!user.leadGroupId) throw new Error(t("Для старосты не назначена группа.", "No group is assigned to this representative."));
      await createGroupAssignment(api, user.leadGroupId, body);
      back();
      return;
    }
    await saveWorkTask(api, body, record ?? null);
    back();
  });

  return <Page><Card title={groupTask ? t("Задача группы", "Group task") : undefined}>
    {record?.kind === "groupAssignment" ? <Entry title={record.title} detail={record.description || record.subject} /> : <>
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
    {!!record && <Row>{([["todo", "Предстоит", "To do"], ["inProgress", "В работе", "In progress"], ["done", "Выполнено", "Completed"]] as const)
      .map(([value, ru, en]) => <Button key={value} label={t(ru, en)} selected={status === value} onPress={() => setStatus(value)} />)}</Row>}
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

export function Planner({ initialText = "", week, compose }: { initialText?: string; week?: string; compose?: boolean }) {
  const { api, t, lang } = useSettings();
  const action = useAction();
  const [from, setFrom] = useState(week ?? today());
  const [to, setTo] = useState(addDays(week ?? today(), 6));
  const [wishes, setWishes] = useState(initialText);
  const [preview, setPreview] = useState<PlanPreview>();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState("");
  const [message, setMessage] = useState("");
  const prefs = useResource(() => readPreferences(api), lang);
  function editDraft(set: (value: string) => void, value: string) {
    set(value);
    setPreview(undefined);
    setMessage("");
  }
  const calculate = async (value: Preferences) => {
    setPreview(undefined);
    setMessage("");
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
    {!compose && <Card title={t("Удобное время для учёбы", "Preferred study time")}>
      <Data resource={prefs}>{(data) => <PlannerPreferences key={JSON.stringify(data)} value={data} weekdays={weekdays}
        busy={action.busy} save={(body) => void action.run(async () => {
          await savePreferences(api, body);
          prefs.retry();
        })} />}</Data>
    </Card>}
    <Card title={compose ? t("Добавить задание с ИИ", "Add an assignment with AI") : t("Подобрать учебные блоки", "Find study blocks")}>
      <Field label={t("С даты", "From date")} value={from} editable={!action.busy} onChangeText={v => editDraft(setFrom, v)} maxLength={10} />
      <Field label={t("По дату включительно", "Through date")} value={to} editable={!action.busy} onChangeText={v => editDraft(setTo, v)} maxLength={10} />
      <Field label={compose ? t("Опишите задание, срок и длительность", "Describe the assignment, deadline and duration") : t("Пожелания к плану", "Planning preferences")} value={wishes} editable={!action.busy} onChangeText={v => editDraft(setWishes, v)} multiline maxLength={2000}
        placeholder={t("Например: до пятницы два часа на отчёт", "For example: two hours for the report by Friday")} />
      <Button primary label={wishes.trim() ? t("Спланировать с ИИ", "Plan with AI") : t("Подобрать время", "Find time")}
        disabled={action.busy || !prefs.data || (compose && !wishes.trim())} onPress={() => void action.run(async () => { if (prefs.data) await calculate(prefs.data); })} />
      {compose && <Data resource={prefs}>{() => null}</Data>}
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
            setMessage(t(`Задач создано: ${result.createdTaskIds?.length ?? 0} · блоков: ${result.blockIds.length}`, `Tasks created: ${result.createdTaskIds?.length ?? 0} · blocks: ${result.blockIds.length}`));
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
  const events = useResource(() => api.request(query("/group-events", { groupId: group! }), items(event))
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
            await api.command(`/group-events/${segment(item.id)}`, { method: "DELETE" });
            events.retry();
          }))} />
      </View>)}</Data>
      <Button label={t("Добавить событие группы", "Add group event")} onPress={() => navigate({ name: "event", day: today(), groupEvent: true })} />
    </Card>
  </> : <Card><Label>{t("Для старосты не назначена группа.", "No group is assigned to this representative.")}</Label></Card>}</Page>;
}
