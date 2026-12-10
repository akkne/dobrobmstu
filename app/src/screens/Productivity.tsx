import { useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { z } from "zod";
import { block, event, groupPost, items, note, preferences, proposal, query, segment, task, type Note, type Task } from "../api/contracts";
import { clock, dateShort, formatDuration, localClock, today, validDate } from "../dates";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, Toggle, useConfirm } from "../ui";

export function Tasks() {
  const { api, t, lang } = useSettings();
  const { navigate } = usePortal();
  const [done, setDone] = useState(false);
  const resource = useResource(() => api.request("/planner/tasks", items(task)).then((r) => r.items), lang);
  const workload = resource.data?.filter((item) => !item.done);
  return <Page>
    <Card title={t("Распределение нагрузки", "Workload")}>
      {workload && <><Label kind="metric">{formatDuration(workload.reduce((total, item) => total + item.minutes, 0), lang)}</Label>
        <Label kind="muted">{t("Осталось по задачам", "Remaining on tasks")}</Label></>}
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
          detail={[item.subject, item.dueDate, formatDuration(item.minutes, lang)].filter(Boolean).join(" · ")}
          onPress={() => navigate({ name: "task", task: item })} />)}
      </Data>
    </Card>
  </Page>;
}

export function TaskForm({ record, groupTask }: { record?: Task; groupTask?: boolean }) {
  const { api, t, lang } = useSettings();
  const { user, back } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const path = record ? `/planner/tasks/${segment(record.id)}` : "/planner/tasks";
  const [title, setTitle] = useState(record?.title ?? "");
  const [description, setDescription] = useState(record?.description ?? "");
  const [dueDate, setDue] = useState(record?.dueDate?.slice(0, 10) ?? today());
  const [minutes, setMinutes] = useState(String(record?.minutes ?? 30));
  const [subject, setSubject] = useState(record?.subject ?? "");
  const [priority, setPriority] = useState<Task["priority"]>(record?.priority ?? "normal");
  const [category, setCategory] = useState<Task["category"]>(record?.category ?? "homework");
  const [done, setDone] = useState(record?.done ?? false);
  const [reminder, setReminder] = useState(record?.reminderEnabled ?? false);
  const [offset, setOffset] = useState(String(record?.reminderOffsetMinutes ?? 60));
  const [saved, setSaved] = useState<Task>();
  const [savedStamp, setSavedStamp] = useState("");
  const stamp = JSON.stringify({ title, description, dueDate, minutes, subject, priority, category, done });
  const duration = Number(minutes);
  const delay = Number(offset);
  const valid = title.trim() && (!dueDate || validDate(dueDate)) && /^\d+$/.test(minutes) &&
    duration >= 5 && duration <= 480 && (!reminder || /^\d+$/.test(offset) && delay <= 10080);
  const save = () => action.run(async () => {
    const current = saved ?? record;
    const fields = {
      title: title.trim(), description: description.trim(), dueDate: dueDate || null, minutes: duration,
      subject: subject.trim(), priority, category,
    };
    const result = saved && savedStamp === stamp ? saved
      : await api.request(current ? `/planner/tasks/${segment(current.id)}` : path, task, current ? {
        method: "PATCH", body: { ...fields, done, clearDue: !dueDate, revision: current.revision },
      } : {
        method: "POST", body: { ...fields, ...(groupTask ? { ownerGroup: user.leadGroupId } : {}) },
      });
    setSaved(result);
    setSavedStamp(stamp);
    if (reminder !== Boolean(result.reminderEnabled) || (reminder && delay !== result.reminderOffsetMinutes)) {
      await api.request(`/planner/tasks/${segment(result.id)}/reminder`, task, {
        method: "PUT", body: { enabled: reminder, offsetMinutes: reminder ? delay : null },
      });
    }
    back();
  });

  return <Page><Card title={groupTask ? t("Задача группы", "Group task") : undefined}>
    <Field label={t("Название", "Title")} value={title} onChangeText={setTitle} maxLength={100} />
    <Field label={t("Предмет", "Subject")} value={subject} onChangeText={setSubject} maxLength={150} />
    <Field label={t("Описание", "Description")} value={description} onChangeText={setDescription} multiline maxLength={160} />
    <Field label={t("Срок (ГГГГ-ММ-ДД)", "Due date (YYYY-MM-DD)")} value={dueDate} onChangeText={setDue} maxLength={10} />
    <Field label={t("Длительность, мин", "Duration, min")} value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={3} />
    <Label kind="muted">{t("Приоритет", "Priority")}</Label>
    <Row>{([["low", "Низкий", "Low"], ["normal", "Средний", "Normal"], ["high", "Высокий", "High"]] as const)
      .map(([key, ru, en]) => <Button key={key} label={t(ru, en)} selected={key === priority} onPress={() => setPriority(key)} />)}</Row>
    <Label kind="muted">{t("Категория", "Category")}</Label>
    <Row>{([["homework", "Домашняя работа", "Homework"], ["prep", "Подготовка", "Preparation"], ["other", "Другое", "Other"]] as const)
      .map(([key, ru, en]) => <Button key={key} label={t(ru, en)} selected={key === category} onPress={() => setCategory(key)} />)}</Row>
    {!!record && <Toggle label={t("Выполнено", "Completed")} value={done} onChange={setDone} />}
    <Toggle label={t("Напоминание", "Reminder")} value={reminder} onChange={setReminder} />
    {reminder && <Field label={t("За сколько минут", "Minutes before")} value={offset} onChangeText={setOffset}
      keyboardType="number-pad" maxLength={5} />}
    <ActionState action={action} />
    <Button primary label={t("Сохранить", "Save")} disabled={!valid || action.busy} onPress={() => void save()} />
    {record && <Button label={t("Удалить", "Delete")} disabled={action.busy} onPress={() =>
      confirm(t("Удалить задачу?", "Delete this task?"), () => void action.run(async () => {
        await api.command(path, { method: "DELETE" });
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
  const { group } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const [preview, setPreview] = useState<z.infer<typeof proposal>>();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState("");
  const prefs = useResource(() => api.request("/planner/preferences", preferences), lang);
  const blocks = useResource(() => api.request("/planner/study-blocks", items(block)).then((r) => r.items), lang);
  return <Page>
    <Card title={t("Окно планирования нагрузки", "Planning window")}>
      <Data resource={prefs}>{(data) => <PlannerPreferences key={JSON.stringify(data)} value={data}
        busy={action.busy} save={(body) => void action.run(async () => {
          await api.request("/planner/preferences", preferences, { method: "PUT", body });
          setPreview(undefined);
          prefs.retry();
        })} />}</Data>
      <Button primary label={t("Рассчитать план", "Calculate a plan")} disabled={action.busy} onPress={() =>
        void action.run(async () => {
          const result = await api.request("/planner/proposals", proposal, { method: "POST", body: { groupId: group } });
          setPreview(result);
          setSelected(result.items.map((item) => item.itemId));
          setConfirmId(randomUUID());
        })} />
    </Card>
    {preview && <Card title={t("Предложенные окна", "Suggested blocks")}>
      {!preview.items.length && <Label kind="muted">{t("Свободные окна не найдены.", "No available blocks found.")}</Label>}
      {preview.items.map((item) => <Toggle key={item.itemId} value={selected.includes(item.itemId)}
        label={`${item.taskTitle} · ${dateShort(item.day, lang)} · ${clock(item.startMinute)}–${clock(item.endMinute)}`}
        onChange={(on) => {
          setSelected((previous) => on ? [...previous, item.itemId] : previous.filter((id) => id !== item.itemId));
          setConfirmId(randomUUID());
        }} />)}
      {preview.unscheduled.map((item) => <Entry key={item.taskId} title={item.taskTitle} detail={
        `${t("Без окна", "Unscheduled")} · ${formatDuration(item.minutes, lang)}`} />)}
      <Row>
        <Button primary label={t("Добавить в календарь", "Add to calendar")} disabled={action.busy || !selected.length}
          onPress={() => void action.run(async () => {
            await api.request(`/planner/proposals/${segment(preview.id)}/confirm`, items(block), {
              method: "POST", idempotencyKey: confirmId, body: { revision: preview.revision, itemIds: selected },
            });
            setPreview(undefined);
            blocks.retry();
          })} />
        <Button label={t("Закрыть предложение", "Dismiss proposal")} disabled={action.busy} onPress={() => setPreview(undefined)} />
      </Row>
    </Card>}
    <Card title={t("Окна в календаре", "Calendar blocks")}>
      <Data resource={blocks}>{(list) => <>
        {list.map((item) => <Entry key={item.id} title={item.taskTitle}
          detail={`${dateShort(item.day, lang)} · ${clock(item.startMinute)}–${clock(item.endMinute)}`}
          onPress={() => confirm(t("Удалить учебное окно?", "Remove this study block?"), () =>
            void action.run(async () => {
              await api.command(`/planner/study-blocks/${segment(item.id)}`, { method: "DELETE" });
              blocks.retry();
            }))} />)}
        <Button label={t("Убрать предложенные окна", "Remove suggested blocks")} disabled={action.busy} onPress={() =>
          confirm(t("Убрать предложенные окна из календаря?", "Remove suggested blocks from the calendar?"), () =>
            void action.run(async () => {
              await api.command("/planner/study-blocks/proposal-all", { method: "DELETE" });
              blocks.retry();
            }))} />
      </>}</Data>
    </Card>
    <ActionState action={action} />
  </Page>;
}

function PlannerPreferences({ value, save, busy }: {
  value: z.infer<typeof preferences>; save: (value: z.infer<typeof preferences>) => void; busy: boolean;
}) {
  const { t } = useSettings();
  const [startTime, setStart] = useState(value.startTime);
  const [endTime, setEnd] = useState(value.endTime);
  const [weekends, setWeekends] = useState(value.weekends);
  return <>
    <Field label={t("Начало (ЧЧ:ММ)", "Start (HH:MM)")} value={startTime} onChangeText={setStart} maxLength={5} />
    <Field label={t("Конец (ЧЧ:ММ)", "End (HH:MM)")} value={endTime} onChangeText={setEnd} maxLength={5} />
    <Toggle label={t("Учитывать выходные", "Include weekends")} value={weekends} onChange={setWeekends} />
    <Button label={t("Сохранить окно", "Save window")} disabled={busy || !localClock(startTime) || !localClock(endTime) || startTime >= endTime}
      onPress={() => save({ ...value, startTime, endTime, weekends })} />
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
  const tasks = useResource(() => api.request("/planner/tasks", items(task)).then((r) => r.items.filter((item) => item.ownerGroup === group)), key, Boolean(group));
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
