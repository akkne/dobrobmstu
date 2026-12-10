import { useState } from "react";
import { Linking, View } from "react-native";
import {
  block, event, items, meeting, query, retakes, segment, type Lesson,
} from "../api/contracts";
import { asPortalTask, readWorkTasks } from "../api/workload";
import {
  addDays, addMonths, clock, dateShort, dayNum, deadlineRemainingMinutes, formatDay, formatDuration,
  formatRemainingTime, monthStart, monthTitle,
  safeMeetingUrl, today, validInterval, weekStart,
} from "../dates";
import { loadSchedule, useSchedule } from "../schedule";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm } from "../ui";

export function LessonRow({ lesson }: { lesson: Lesson }) {
  const { navigate } = usePortal();
  const { t, lang } = useSettings();
  const status = lesson.status === "cancelled" ? t("Отменено", "Cancelled")
    : lesson.status === "moved" ? t("Перенесено", "Moved") : null;
  return <Entry title={lesson.title} detail={[
    dateShort(lesson.startsAt.slice(0, 10), lang), times(lesson), lesson.room, status,
  ].filter(Boolean).join(" · ")} onPress={() => navigate({ name: "lesson", lesson })} />;
}

export function times(lesson: Lesson) {
  return `${lesson.startsAt.slice(11, 16)}–${lesson.endsAt.slice(11, 16)}`;
}

export function PickGroup() {
  const { navigate } = usePortal();
  const { t } = useSettings();
  return <Button label={t("Выбрать учебную группу", "Select a study group")} onPress={() => navigate({ name: "groups" })} />;
}

export function Overview() {
  const { api, t } = useSettings();
  const { group, user, navigate } = usePortal();
  const day = today();
  const lessons = useSchedule(api, group, day, addDays(day, 7));
  const tasks = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask).filter((item) => !item.done)), api.lang);
  const meetings = useResource(() => api.request("/meetings", items(meeting)).then((r) => r.items), api.lang);
  return <Page>
    <View style={{ gap: 5 }}>
      <Label kind="title">{user.displayName}</Label>
      <Label kind="muted">{[group, dateShort(day, api.lang)].filter(Boolean).join(" · ")}</Label>
    </View>
    <Card title={t("Ближайшие занятия", "Upcoming classes")}>
      {group ? <Data resource={lessons} empty={t("На ближайшую неделю занятий нет", "No classes in the next week")}>
        {(list) => list.slice(0, 4).map((item) => <LessonRow key={item.id} lesson={item} />)}
      </Data> : <PickGroup />}
      <Button label={t("Открыть календарь", "Open calendar")} onPress={() => navigate({ name: "calendar" })} />
    </Card>
    {lessons.data && <Data resource={meetings}>{(records) => lessons.data!
      .filter((item) => records.some((record) => record.started && record.lessonId === item.id))
      .map((item) => <Card title={t("Онлайн-занятие началось", "An online class has started")} key={item.id}>
        <LessonRow lesson={item} />
      </Card>)}</Data>}
    <Card title={t("Учебный план", "Study plan")}>
      <Data resource={tasks}>{(list) => <>
        <Label kind="metric">{formatDuration(list.reduce((total, item) => total + item.minutes, 0), api.lang)}</Label>
        {list.slice(0, 3).map((item) => <Entry key={item.id} title={item.title}
          detail={item.dueDate ? `${dateShort(item.dueDate.slice(0, 10), api.lang)} · ${formatRemainingTime(deadlineRemainingMinutes(item.dueDate, new Date()) ?? 0, api.lang)}` : undefined}
          onPress={() => navigate({ name: "task", task: item })} />)}
      </>}</Data>
      <Row>
        <Button label={t("Задачи", "Tasks")} onPress={() => navigate({ name: "tasks" })} />
        <Button label={t("Планировщик", "Planner")} onPress={() => navigate({ name: "planner" })} />
        <Button label={t("Заметки", "Notes")} onPress={() => navigate({ name: "notes" })} />
      </Row>
    </Card>
    <Card title={t("Входящие", "Inbox")}>
      <Entry title={t("Уведомления", "Notifications")} onPress={() => navigate({ name: "notifications" })} />
      <Entry title={t("Мессенджер", "Messages")} onPress={() => navigate({ name: "messages" })} />
      <Entry title={t("Обращения", "Support tickets")} onPress={() => navigate({ name: "tickets" })} />
      {user.role === "teacher" && <Entry title={t("Мои заявки", "My requests")} onPress={() => navigate({ name: "requests" })} />}
      {user.role === "lead" && <Entry title={t("Старосте", "Group representative")} onPress={() => navigate({ name: "lead" })} />}
    </Card>
  </Page>;
}

type CalendarMode = "day" | "week" | "month" | "year";
export function Calendar({ initialDay }: { initialDay?: string }) {
  const { api, t, lang } = useSettings();
  const { group, navigate } = usePortal();
  const [day, setDay] = useState(() => initialDay ?? today());
  const [mode, setMode] = useState<CalendarMode>(initialDay ? "day" : "week");
  const start = mode === "day" ? day : mode === "week" ? weekStart(day) : monthStart(day);
  const end = mode === "day" ? addDays(start, 1) : mode === "week" ? addDays(start, 7) : addMonths(start, 1);
  const lessons = useSchedule(api, group, start, end);
  const events = useResource(() => api.request(query("/planner/events", { groupId: group ?? undefined }), items(event)).then((r) => r.items), `${group}:${lang}`);
  const blocks = useResource(() => api.request("/planner/study-blocks", items(block)).then((r) => r.items), lang);
  const repeats = useResource(() => api.request(query("/retakes", { groupId: group ?? undefined }), retakes)
    .then((r) => r.slots), `${group}:${lang}`, Boolean(group));
  const action = useAction();
  const confirm = useConfirm();
  const cells = mode === "week" ? Array.from({ length: 7 }, (_, i) => addDays(start, i))
    : Array.from({ length: Math.round((Date.parse(end) - Date.parse(start)) / 86400000) }, (_, i) => addDays(start, i));
  const range = (value: string) => value >= start && value < end;
  const labels = { day: t("День", "Day"), week: t("Неделя", "Week"), month: t("Месяц", "Month"), year: t("Год", "Year") };
  function changePeriod(offset: number) {
    setDay(mode === "year" ? addMonths(day, 12 * offset) : mode === "month" ? addMonths(day, offset)
      : addDays(day, offset * (mode === "week" ? 7 : 1)));
  }
  return <Page>
    <Card>
      <Row>{(Object.keys(labels) as CalendarMode[]).map((key) => <Button key={key}
        label={labels[key]} selected={mode === key} onPress={() => setMode(key)} />)}</Row>
      <Row style={{ justifyContent: "space-between" }}>
        <Button label={t("Назад", "Previous")} onPress={() => changePeriod(-1)} />
        <Button label={t("Сегодня", "Today")} onPress={() => setDay(today())} />
        <Button label={t("Далее", "Next")} onPress={() => changePeriod(1)} />
      </Row>
      <Label kind="heading">{mode === "year" ? day.slice(0, 4) : monthTitle(day, lang)}</Label>
      {mode === "year" ? <Row>{Array.from({ length: 12 }, (_, i) => {
        const month = `${day.slice(0, 4)}-${String(i + 1).padStart(2, "0")}-01`;
        return <Button key={month} label={formatDay(month, lang, { month: "short" })}
          onPress={() => { setDay(month); setMode("month"); }} />;
      })}</Row> : <Row>{cells.map((date) => <Button key={date} label={mode === "week"
        ? `${formatDay(date, lang, { weekday: "short" })} ${dayNum(date)}` : String(dayNum(date))}
        selected={day === date} onPress={() => { setDay(date); setMode("day"); }} />)}</Row>}
      <Button label={t("Добавить событие", "Add event")} primary onPress={() => navigate({ name: "event", day })} />
    </Card>
    {mode !== "year" && <>
      <Card title={t("Занятия", "Classes")}>{group ? <Data resource={lessons}>
        {(list) => list.map((item) => <LessonRow key={item.id} lesson={item} />)}
      </Data> : <PickGroup />}</Card>
      <Card title={t("События", "Events")}>
        <Data resource={{ ...events, data: events.data?.filter((item) => range(item.day)) }}>{(list) => list.map((item) =>
          <View key={item.id}>
            <Entry title={item.title} detail={`${dateShort(item.day, lang)} · ${item.start}–${item.end}`} />
            {!item.group && <Button label={t("Удалить", "Delete")} disabled={action.busy}
              onPress={() => confirm(t("Удалить событие?", "Delete event?"), () => void action.run(async () => {
                await api.command(`/planner/events/${segment(item.id)}`, { method: "DELETE" });
                events.retry();
              }))} />}
          </View>)}</Data>
        <ActionState action={action} />
      </Card>
      <Card title={t("Учебные окна", "Study blocks")}>
        <Data resource={{ ...blocks, data: blocks.data?.filter((item) => range(item.day)) }}>{(list) =>
          list.map((item) => <Entry key={item.id} title={item.taskTitle}
            detail={`${dateShort(item.day, lang)} · ${clock(item.startMinute)}–${clock(item.endMinute)}`} />)}</Data>
      </Card>
      {group && <Card title={t("Пересдачи", "Retakes")}>
        <Data resource={{ ...repeats, data: repeats.data?.filter((item) => range(item.day) && item.request?.status === "approved") }}>
          {(list) => list.map((item) => <Entry key={item.id} title={item.title}
            detail={`${dateShort(item.day, lang)} · ${item.start}–${item.end} · ${item.room}`}
            onPress={() => navigate({ name: "retakes" })} />)}</Data>
      </Card>}
    </>}
  </Page>;
}

export function EventForm({ initial, groupEvent }: { initial: string; groupEvent?: boolean }) {
  const { api, t } = useSettings();
  const { user, back } = usePortal();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(initial);
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("18:00");
  const action = useAction();
  return <Page><Card>
    <Field label={t("Название", "Title")} value={title} onChangeText={setTitle} maxLength={100} />
    <Field label={t("Дата (ГГГГ-ММ-ДД)", "Date (YYYY-MM-DD)")} value={day} onChangeText={setDay} maxLength={10} />
    <Field label={t("Начало (ЧЧ:ММ)", "Start (HH:MM)")} value={start} onChangeText={setStart} maxLength={5} />
    <Field label={t("Конец (ЧЧ:ММ)", "End (HH:MM)")} value={end} onChangeText={setEnd} maxLength={5} />
    <ActionState action={action} />
    <Button primary label={t("Сохранить", "Save")} disabled={!title.trim() || !validInterval({ day, start, end }) || action.busy}
      onPress={() => void action.run(async () => {
        await api.request("/planner/events", event, { method: "POST", body: {
          title: title.trim(), day, start, end, kind: groupEvent ? "groupEvent" : "personal", groupId: groupEvent ? user.leadGroupId : null,
        } });
        back();
      })} />
  </Card></Page>;
}

export function Study() {
  const { api, t, lang } = useSettings();
  const { group, navigate } = usePortal();
  const [day, setDay] = useState(today);
  const [subjects, setSubjects] = useState(false);
  const start = weekStart(day);
  const lessons = useSchedule(api, group, start, addDays(start, 7));
  return <Page>
    <Row>
      <Button label={t("Задачи", "Tasks")} onPress={() => navigate({ name: "tasks" })} />
      <Button label={t("Заметки", "Notes")} onPress={() => navigate({ name: "notes" })} />
      <Button label={t("Пересдачи", "Retakes")} onPress={() => navigate({ name: "retakes" })} />
    </Row>
    <Card title={t("Расписание", "Schedule")}>
      <Row>
        <Button label={t("Предыдущая неделя", "Previous week")} onPress={() => setDay(addDays(day, -7))} />
        <Button label={t("Следующая неделя", "Next week")} onPress={() => setDay(addDays(day, 7))} />
      </Row>
      <Label kind="muted">{dateShort(start, lang)} – {dateShort(addDays(start, 6), lang)} · МСК / MSK</Label>
      <Row>
        <Button label={t("Занятия", "Classes")} selected={!subjects} onPress={() => setSubjects(false)} />
        <Button label={t("По предметам", "By subject")} selected={subjects} onPress={() => setSubjects(true)} />
      </Row>
      {group ? <Data resource={lessons}>{(list) => subjects
        ? [...new Set(list.map((item) => item.title))].map((title) => <View key={title} style={{ gap: 5 }}>
          <Label kind="heading">{title}</Label>
          {list.filter((item) => item.title === title).map((item) => <LessonRow key={item.id} lesson={item} />)}
        </View>)
        : list.map((item) => <LessonRow key={item.id} lesson={item} />)}</Data> : <PickGroup />}
    </Card>
  </Page>;
}

const kindLabels = { lecture: ["Лекция", "Lecture"], seminar: ["Семинар", "Seminar"], practice: ["Практика", "Practice"] } as const;
export function LessonDetail({ lesson }: { lesson: Lesson }) {
  const { api, t, lang } = useSettings();
  const { navigate, user } = usePortal();
  const meetings = useResource(() => api.request("/meetings", items(meeting)).then((r) => r.items), lang, !lesson.room);
  const tasks = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask)
    .filter((item) => item.subject?.trim().toLowerCase() === lesson.title.trim().toLowerCase())), lang);
  const confirm = useConfirm();
  const action = useAction();
  return <Page>
    <Label kind="title">{lesson.title}</Label>
    <Card>
      <Entry title={t("Дата и время", "Date and time")} detail={`${dateShort(lesson.startsAt.slice(0, 10), lang)} · ${times(lesson)}`} />
      <Entry title={t("Вид занятия", "Class type")} detail={t(kindLabels[lesson.kind][0], kindLabels[lesson.kind][1])} />
      <Entry title={t("Группа", "Group")} detail={lesson.groupId} />
      {!!lesson.teacher && <Entry title={t("Преподаватель", "Instructor")} detail={lesson.teacher} />}
      {!!lesson.room && <Entry title={t("Аудитория", "Room")} detail={lesson.room}
        onPress={lesson.roomId ? () => navigate({ name: "room", id: lesson.roomId! }) : undefined} />}
      {!!lesson.topic && <Entry title={t("Тема занятия", "Class topic")} detail={lesson.topic} />}
      {lesson.status !== "scheduled" && <Entry title={lesson.status === "moved" ? t("Перенесено", "Moved") : t("Отменено", "Cancelled")}
        detail={lesson.previousTime} />}
    </Card>
    <Card title={t("Задачи по предмету", "Subject tasks")}><Data resource={tasks}>
      {(list) => list.map((item) => <Entry key={item.id} title={item.title} detail={item.dueDate}
        onPress={() => navigate({ name: "task", task: item })} />)}</Data></Card>
    {!lesson.room && <Card title={t("Онлайн-занятие", "Online class")}>
      <Data resource={{ ...meetings, data: meetings.data && { record: meetings.data.find((item) => item.lessonId === lesson.id) } }}>
        {({ record }) => <>
          {record?.started && safeMeetingUrl(record.url)
            ? <Button primary label={t("Войти в конференцию", "Join conference")}
              onPress={() => void action.run(() => Linking.openURL(record.url))} />
            : <Label kind="muted">{t("Конференция не началась", "The conference has not started")}</Label>}
          {user.role === "teacher" && <MeetingForm key={record?.url || lesson.id} initial={record?.url ?? ""}
            save={(url) => void action.run(async () => {
              await api.request(`/meetings/${segment(lesson.id)}`, meeting, { method: "PUT", body: { url } });
              meetings.retry();
            })} disabled={action.busy} />}
          {user.role === "teacher" && record && safeMeetingUrl(record.url) && <Button disabled={action.busy}
            label={record.started ? t("Завершить встречу", "End meeting") : t("Запустить встречу", "Start meeting")}
            onPress={() => confirm(t("Изменить состояние встречи?", "Change the meeting state?"), () => void action.run(async () => {
              await api.request(`/meetings/${segment(lesson.id)}/state`, meeting, { method: "POST", body: { started: !record.started } });
              meetings.retry();
            }))} />}
        </>}
      </Data>
      <ActionState action={action} />
    </Card>}
    {user.role === "teacher" && <Button label={t("Запросить перенос", "Request class move")}
      onPress={() => navigate({ name: "rooms", transfer: lesson })} />}
  </Page>;
}

function MeetingForm({ initial, save, disabled }: { initial: string; save: (url: string) => void; disabled: boolean }) {
  const { t } = useSettings();
  const [url, setUrl] = useState(initial);
  return <>
    <Field label={t("HTTPS-ссылка встречи", "HTTPS meeting link")} value={url} onChangeText={setUrl}
      autoCapitalize="none" keyboardType="url" maxLength={500} />
    <Button label={t("Сохранить ссылку", "Save link")} disabled={disabled || !safeMeetingUrl(url.trim())}
      onPress={() => save(url.trim())} />
  </>;
}

export function Retakes() {
  const { api, t, lang } = useSettings();
  const { user, group, navigate } = usePortal();
  const resource = useResource(() => api.request(query("/retakes", { groupId: group ?? undefined }), retakes)
    .then((r) => r.slots), `${group}:${lang}`, Boolean(group));
  const action = useAction();
  const confirm = useConfirm();
  return <Page>{group ? <Data resource={resource}>{(list) => list.map((slot) => {
    const status = slot.request?.status;
    const label = status === "approved" ? t("Согласовано", "Approved") : status === "rejected"
      ? t("Отклонено", "Rejected") : status === "pending" ? t("На рассмотрении", "Pending") : "";
    return <Card key={slot.id} title={slot.title}>
      <Label>{[dateShort(slot.day, lang), `${slot.start}–${slot.end}`, slot.room, label].filter(Boolean).join(" · ")}</Label>
      {status === "approved" && <Button label={t("В календаре", "View in calendar")}
        onPress={() => navigate({ name: "calendar", day: slot.day })} />}
      {user.role !== "teacher" && (!status || status === "rejected") && <Button label={t("Подать заявку", "Request retake")}
        disabled={action.busy} onPress={() => confirm(t("Запросить пересдачу?", "Request this retake?"), () => void action.run(async () => {
          await api.command("/retakes/requests", { method: "POST", body: { slotId: slot.id, groupId: group } });
          resource.retry();
        }))} />}
      {user.role === "teacher" && slot.request && status === "pending" && <Row>
        {(["approve", "reject"] as const).map((decision) => <Button key={decision} disabled={action.busy}
          label={decision === "approve" ? t("Согласовать", "Approve") : t("Отклонить", "Reject")}
          onPress={() => confirm(t("Подтвердить решение?", "Confirm this decision?"), () => void action.run(async () => {
            await api.command(`/retakes/requests/${segment(slot.request!.id)}/decision`, { method: "POST", body: { decision } });
            resource.retry();
          }))} />)}
      </Row>}
    </Card>;
  })}</Data> : <PickGroup />}<ActionState action={action} /></Page>;
}

export async function resolveLesson(api: Parameters<typeof loadSchedule>[0], group: string, id: string, start: string) {
  const day = start.slice(0, 10);
  return (await loadSchedule(api, group, day, addDays(day, 1))).find((record) => record.id === id);
}
