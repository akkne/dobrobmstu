import { useState } from "react";
import { BookOpen, ChartColumn, ClipboardList, GraduationCap, RotateCcw } from "lucide-react-native";
import { View } from "react-native";
import {
  event, query, retakes, segment, type Lesson,
} from "../api/contracts";
import { campusDateTime } from "../api/calendar";
import { asPortalTask, readWorkTasks } from "../api/workload";
import { addDays, dateShort, validInterval, weekStart } from "../dates";
import { loadSchedule, useSchedule } from "../schedule";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm } from "../ui";

export function LessonRow({ lesson }: { lesson: Lesson }) {
  const { navigate } = usePortal();
  const { t, lang } = useSettings();
  const status = lesson.status === "cancelled" ? t("Отменено", "Cancelled")
    : lesson.status === "moved" ? t("Перенесено", "Moved") : null;
  return <Entry title={lesson.title} detail={[
    dateShort(campusDateTime(lesson.startsAt).day, lang), times(lesson), lesson.room, status,
  ].filter(Boolean).join(" · ")} onPress={() => navigate({ name: "lesson", lesson })} />;
}

export function times(lesson: Lesson) {
  return `${campusDateTime(lesson.startsAt).time}–${campusDateTime(lesson.endsAt).time}`;
}

export function PickGroup() {
  const { navigate } = usePortal();
  const { t } = useSettings();
  return <Button label={t("Выбрать учебную группу", "Select a study group")} onPress={() => navigate({ name: "groups" })} />;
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
        await api.request("/group-events", event, { method: "POST", body: {
          title: title.trim(), day, start, end, kind: groupEvent ? "groupEvent" : "personal", groupId: groupEvent ? user.leadGroupId : null,
        } });
        back();
      })} />
  </Card></Page>;
}

export function Study() {
  const { t } = useSettings();
  const { navigate } = usePortal();
  return <Page>
    <Card icon={ClipboardList} title={t("Мои задания", "My assignments")}>
      <Button primary label={t("Добавить задачу", "Add task")} onPress={() => navigate({ name: "task" })} />
      <Entry title={t("Все задачи", "All tasks")} onPress={() => navigate({ name: "tasks" })} />
      <Entry title={t("Распределение нагрузки", "Workload distribution")} onPress={() => navigate({ name: "workload" })} />
    </Card>
    <Card icon={GraduationCap} title={t("Учебные результаты", "Academic record")}>
      <Button icon={ChartColumn} label={t("Успеваемость", "Academic progress")} onPress={() => navigate({ name: "grades" })} />
      <Button icon={BookOpen} label={t("Учебный план", "Curriculum")} onPress={() => navigate({ name: "curriculum" })} />
      <Button icon={RotateCcw} label={t("Пересдачи", "Retakes")} onPress={() => navigate({ name: "retakes" })} />
    </Card>
    <Entry title={t("Заметки", "Notes")} onPress={() => navigate({ name: "notes" })} />
  </Page>;
}

export function Curriculum({ day, setDay }: { day: string; setDay: (day: string) => void }) {
  const { api, t, lang } = useSettings();
  const { group, navigate } = usePortal();
  const [filter, setFilter] = useState<"all" | "practice" | "deadlines">("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const start = weekStart(day);
  const lessons = useSchedule(api, group, start, addDays(start, 7));
  const tasks = useResource(() => readWorkTasks(api).then(rows => rows.map(asPortalTask)), [lang, group].join(":"));
  return <Page>
    <Card title={t("Расписание", "Schedule")}>
      <Row>
        <Button label={t("Предыдущая неделя", "Previous week")} onPress={() => setDay(addDays(day, -7))} />
        <Button label={t("Следующая неделя", "Next week")} onPress={() => setDay(addDays(day, 7))} />
      </Row>
      <Label kind="muted">{dateShort(start, lang)} – {dateShort(addDays(start, 6), lang)} · МСК / MSK</Label>
      <Field label={t("Предмет или преподаватель", "Course or instructor")} value={search} onChangeText={setSearch} />
      <Row>{([["all", "Все", "All"], ["practice", "С практикой", "With practice"], ["deadlines", "Со сроками", "With deadlines"]] as const)
        .map(([id, ru, en]) => <Button key={id} label={t(ru, en)} selected={filter === id} onPress={() => setFilter(id)} />)}</Row>
      {group ? <Data resource={lessons}>{list => {
        const needle = search.trim().toLocaleLowerCase(lang);
        const subjects = [...new Set(list.filter(item => [item.title, item.teacher, item.topic].some(text =>
          text?.toLocaleLowerCase(lang).includes(needle))).map(item => item.title))].filter(subject => filter === "all" || (filter === "practice"
          ? list.some(item => item.title === subject && item.kind !== "lecture")
          : tasks.data?.some(item => item.subject === subject && !item.done && item.dueDate)));
        return subjects.length ? subjects.map(subject => {
          const entries = list.filter(item => item.title === subject);
          const linked = tasks.data?.filter(item => item.subject === subject) ?? [];
          return <View key={subject}>
            <Entry title={subject} detail={[...new Set(entries.map(item => item.teacher).filter(Boolean))].join(", ")}
              right={t(`Занятий: ${entries.length}`, `Classes: ${entries.length}`)} onPress={() => setExpanded(expanded === subject ? null : subject)} />
            {expanded === subject && <>
              {entries.map(item => <LessonRow lesson={item} key={item.id} />)}
              {linked.map(task => <Entry key={task.id} title={task.title} detail={task.dueDate}
                onPress={() => navigate({ name: "task", task })} />)}
            </>}
          </View>;
        }) : <Label kind="muted">{t("Дисциплины не найдены", "No courses found")}</Label>;
      }}</Data> : <PickGroup />}
    </Card>
  </Page>;
}

const kindLabels = { lecture: ["Лекция", "Lecture"], seminar: ["Семинар", "Seminar"], practice: ["Практика", "Practice"] } as const;
export function LessonDetail({ lesson }: { lesson: Lesson }) {
  const { api, t, lang } = useSettings();
  const { navigate, user } = usePortal();
  const tasks = useResource(() => readWorkTasks(api).then((list) => list.map(asPortalTask)
    .filter((item) => item.subject?.trim().toLowerCase() === lesson.title.trim().toLowerCase())), lang);
  return <Page>
    <Label kind="title">{lesson.title}</Label>
    <Card>
      <Entry title={t("Дата и время", "Date and time")} detail={`${dateShort(campusDateTime(lesson.startsAt).day, lang)} · ${times(lesson)}`} />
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
    {user.role === "teacher" && <Button label={t("Запросить перенос", "Request class move")}
      onPress={() => navigate({ name: "rooms", transfer: lesson })} />}
  </Page>;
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
