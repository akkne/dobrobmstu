import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { z } from "zod";
import { agendaDay, campusDateTime, personalEvent, readCalendar, type AgendaItem } from "../api/calendar";
import { event, items, query, retakes, segment } from "../api/contracts";
import { addDays, addMonths, dateShort, dayNum, formatDay, monthStart, monthTitle, portalTime, today, validDate, weekLabel, weekStart } from "../dates";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, Toggle, useConfirm, usePalette } from "../ui";
import { LessonRow, PickGroup } from "./Study";
import { asPortalTask, readWorkTasks } from "../api/workload";
import { ConnectedCalendars } from "./ConnectedCalendars";
import { TeachingCalendar } from "./TeachingCalendar";
import { useSchedule } from "../schedule";

const kinds = {
  personalEvent: ["Личное событие", "Personal event"], lesson: ["Занятие", "Class"],
  studyBlock: ["Учебный блок", "Study block"], deadline: ["Дедлайн", "Deadline"],
} as const;

export function AgendaRow({ item, refresh }: { item: AgendaItem; refresh?: () => void }) {
  const { t, lang, api } = useSettings();
  const { navigate } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const [expanded, setExpanded] = useState(false);
  const day = agendaDay(item);
  const time = item.interval?.kind === "allDay" ? t("Весь день", "All day") : campusDateTime(item.startsAt).time;
  const open = () => {
    if (item.kind === "personalEvent") navigate({ name: "event", day, id: item.sourceId });
    else if (item.kind === "deadline") void action.run(async () => {
      const match = (await readWorkTasks(api)).find(task => task.id === item.sourceId);
      navigate(match ? { name: "task", task: asPortalTask(match) } : { name: "tasks" });
    });
    else navigate({ name: "calendar", day });
  };
  return <View>
    <Entry title={item.title || t(kinds[item.kind][0], kinds[item.kind][1])} detail={[dateShort(day, lang), time, t(kinds[item.kind][0], kinds[item.kind][1]), item.room,
      item.conflict && t("Пересечение", "Conflict")].filter(Boolean).join(" · ")}
      onPress={refresh && (item.kind === "studyBlock" || item.kind === "lesson") ? () => setExpanded(!expanded) : open} />
    {expanded && <Card>
      <Label>{[time, campusDateTime(item.endsAt).time].join("–")} · МСК / MSK</Label>
      {!!item.materials?.topic && <Entry title={t("Тема занятия", "Class topic")} detail={item.materials.topic} />}
      {!!item.materials?.description && <Entry title={t("Материалы", "Materials")} detail={item.materials.description} />}
      {!!item.materials?.homework && <Entry title={t("Домашнее задание", "Homework")} detail={item.materials.homework} />}
      {!!item.taskSubject && <Label>{item.taskSubject}</Label>}
    </Card>}
    {refresh && item.kind === "studyBlock" && item.revision !== undefined && <Button variant="plain"
      label={t("Освободить время", "Remove block")} disabled={action.busy} onPress={() => confirm(
        t("Убрать этот блок из календаря?", "Remove this block from your calendar?"), () => void action.run(async () => {
          await api.command(`/planner/study-blocks/${segment(item.sourceId)}?revision=${item.revision}`, { method: "DELETE" });
          refresh();
        }))} />}
    <ActionState action={action} />
  </View>;
}

type Mode = "day" | "week" | "month" | "year";
export function Calendar({ day, mode, select }: { day: string; mode: Mode; select: (day: string, mode: Mode) => void }) {
  const { api, lang, t } = useSettings();
  const { group, navigate, user } = usePortal();
  const [picked, setPicked] = useState(day);
  useEffect(() => setPicked(day), [day]);
  const start = mode === "week" ? weekStart(day) : mode === "month" || mode === "year" ? monthStart(day) : day;
  const end = mode === "week" ? addDays(start, 7) : mode === "day" ? addDays(day, 1) : addMonths(start, 1);
  const data = useResource(() => readCalendar(api, start, end), [lang, start, end, group].join(":"), mode !== "year");
  const lessons = useSchedule(api, mode === "year" ? null : group, start, end);
  const groupEvents = useResource(() => api.request(query("/group-events", { groupId: group! }), items(event))
    .then(r => r.items.filter(item => item.day >= start && item.day < end)), [group, start, end, lang].join(":"), Boolean(group) && mode !== "year");
  const repeats = useResource(() => api.request(query("/retakes", { groupId: group ?? undefined }), retakes)
    .then(({ slots }) => slots.filter(s => s.request?.status === "approved" && s.day >= start && s.day < end)),
    [lang, group, start, end].join(":"), Boolean(group) && mode !== "year");
  const modes = { day: t("День", "Day"), week: t("Неделя", "Week"), month: t("Месяц", "Month"), year: t("Год", "Year") };
  const change = (offset: number) => select(mode === "year" || mode === "month" ? addMonths(day, offset * (mode === "year" ? 12 : 1))
    : addDays(day, offset * (mode === "week" ? 7 : 1)), mode);
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
  const first = weekStart(start);
  const eventDays = new Set([
    ...(data.data?.items.map(agendaDay) ?? []), ...(lessons.data?.map(item => campusDateTime(item.startsAt).day) ?? []),
    ...(groupEvents.data?.map(item => item.day) ?? []), ...(repeats.data?.map(item => item.day) ?? []),
  ]);
  return <Page>
    <Card>
      <Row>{(Object.keys(modes) as Mode[]).map(key => <Button key={key} label={modes[key]} selected={mode === key}
        onPress={() => select(day, key)} />)}</Row>
      <Row style={{ justifyContent: "space-between" }}>
        <Button icon={ChevronLeft} iconOnly label={t("Предыдущий период", "Previous period")} onPress={() => change(-1)} />
        <Label kind="heading">{mode === "year" ? day.slice(0, 4) : mode === "week" ? weekLabel(day, lang)
          : mode === "month" ? monthTitle(day, lang) : dateShort(day, lang)}</Label>
        <Button icon={ChevronRight} iconOnly label={t("Следующий период", "Next period")} onPress={() => change(1)} />
      </Row>
      {mode === "year" ? <Row>{Array.from({ length: 12 }, (_, i) => {
        const month = `${day.slice(0, 4)}-${String(i + 1).padStart(2, "0")}-01`;
        return <Button key={month} label={formatDay(month, lang, { month: "short" })} onPress={() => select(month, "month")} />;
      })}</Row> : mode !== "day" && <View>{Array.from({ length: Math.ceil((days + (Date.parse(start) - Date.parse(first)) / 86400000) / 7) }, (_, row) =>
        <View key={row} style={{ flexDirection: "row" }}>{Array.from({ length: 7 }, (_, col) => {
          const value = addDays(first, row * 7 + col);
          return <View key={value} style={{ flex: 1 }}>{value >= start && value < end && <DayCell day={value} selected={value === day} hasEvents={eventDays.has(value)}
            onPress={() => select(value, "day")} />}</View>;
        })}</View>)}</View>}
      <Row><Button label={t("Сегодня", "Today")} icon={CalendarDays} onPress={() => select(today(), "day")} />
        <Button primary label={t("Добавить событие", "Add event")} icon={Plus} onPress={() => navigate({ name: "event", day })} /></Row>
      <Field label={t("Перейти к дате", "Go to date")} value={picked} maxLength={10} placeholder="YYYY-MM-DD" onChangeText={setPicked}
        onSubmitEditing={() => { if (validDate(picked)) select(picked, "day"); }} />
      <Button label={t("Открыть дату", "Open date")} disabled={!validDate(picked)} onPress={() => select(picked, "day")} />
    </Card>
    {mode !== "year" && <>
      <Card title={t("Мой календарь", "My calendar")}><Data resource={data}>{(result) => {
        const entries = result.items.filter(item => item.kind !== "lesson" || item.materials || !lessons.data?.some(l => l.id === item.sourceId))
          .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
        return <>
          {Object.values(result.sources).includes("unavailable") && <Label kind="warning">{t("Часть источников календаря временно недоступна", "Some calendar sources are temporarily unavailable")}</Label>}
          {entries.length ? entries.map(item => <AgendaRow key={item.kind + item.sourceId} item={item} refresh={data.retry} />)
            : <Label kind="muted">{t("На этот период личных записей нет", "No personal entries in this period")}</Label>}
          {result.undatedTasks.length > 0 && <Entry title={t("Задачи без срока", "Undated tasks")} right={String(result.undatedTasks.length)}
            onPress={() => navigate({ name: "tasks" })} />}
        </>;
      }}</Data></Card>
      <ConnectedCalendars start={start} end={end} />
      {user.role === "teacher" && <TeachingCalendar start={start} end={end} />}
      <Card title={t("Расписание группы", "Group timetable")}><PickGroup />{group && <Data resource={lessons}>
        {list => list.map(item => <LessonRow lesson={item} key={item.id} />)}</Data>}</Card>
      {group && <Card title={t("События группы", "Group events")}><Data resource={groupEvents}>{list => list.map(item =>
        <Entry key={item.id} title={item.title} detail={`${dateShort(item.day, lang)} · ${item.start}–${item.end}`} />)}</Data></Card>}
      {group && <Card title={t("Пересдачи", "Retakes")}><Data resource={repeats}>
        {list => list.map(item => <Entry key={item.id} title={item.title} detail={`${dateShort(item.day, lang)} · ${item.start}–${item.end}`}
          onPress={() => navigate({ name: "retakes" })} />)}</Data></Card>}
    </>}
  </Page>;
}

function DayCell({ day, selected, hasEvents, onPress }: { day: string; selected: boolean; hasEvents: boolean; onPress: () => void }) {
  const { lang, t } = useSettings();
  const p = usePalette();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
    accessibilityLabel={[formatDay(day, lang, { dateStyle: "full" }), hasEvents && t("Есть события", "Has events")].filter(Boolean).join(", ")}
    style={{ alignItems: "center", justifyContent: "center", minHeight: 46, borderRadius: 12, backgroundColor: selected ? p.selected : undefined }}>
    <Label kind="muted">{formatDay(day, lang, { weekday: "short" })}</Label><Label>{dayNum(day)}</Label>
    <View style={{ width: 5, height: 5, marginTop: 2, borderRadius: 3, backgroundColor: hasEvents ? p.cta : "transparent" }} />
  </Pressable>;
}

export function EventEditor({ day, id, prompt }: { day: string; id?: string; prompt?: string }) {
  const { api, lang } = useSettings();
  const record = useResource(() => api.request(`/planner/events/${segment(id!)}`, personalEvent), `${lang}:${id}`, Boolean(id));
  return <Page>{id ? <Data resource={record}>{value => <EventFields key={value.id} day={day} record={value} />}</Data>
    : <EventFields day={day} prompt={prompt} />}</Page>;
}

function EventFields({ day, record, prompt }: { day: string; record?: z.infer<typeof personalEvent>; prompt?: string }) {
  const { api, t } = useSettings();
  const { back } = usePortal();
  const action = useAction();
  const confirm = useConfirm();
  const original = record?.interval;
  const [allDay, setAllDay] = useState(original?.kind === "allDay");
  const [start, setStart] = useState(original?.kind === "timed" ? campusDateTime(original.startsAt) : { day: original?.startDate ?? day, time: "17:00" });
  const [end, setEnd] = useState(original?.kind === "timed" ? campusDateTime(original.endsAt) : { day: original ? addDays(original.endDateExclusive, -1) : day, time: "18:00" });
  const [title, setTitle] = useState(record?.title ?? "");
  const [location, setLocation] = useState(record?.locationText ?? "");
  const [description, setDescription] = useState(record?.description ?? "");
  const [busy, setBusy] = useState(record?.busy ?? true);
  const [text, setText] = useState(prompt ?? "");
  const [natural, setNatural] = useState(prompt !== undefined);
  const [info, setInfo] = useState("");
  const [key, setKey] = useState(randomUUID);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const valid = title.trim() && validDate(start.day) && validDate(end.day) && (allDay ? start.day <= end.day
    : time.test(start.time) && time.test(end.time) && portalTime(start.day, start.time) < portalTime(end.day, end.time));
  return <Card>
    {!record && <Row><Button label={t("Вручную", "Manual")} selected={!natural} onPress={() => setNatural(false)} />
      <Button label={t("С ИИ", "With AI")} selected={natural} onPress={() => setNatural(true)} /></Row>}
    {natural ? <Field label={t("Описание события", "Event description")} multiline value={text} maxLength={2000}
      onChangeText={s => { setText(s); setKey(randomUUID()); setInfo(""); }} /> : <>
      <Field label={t("Название", "Title")} value={title} onChangeText={setTitle} maxLength={200} />
      <Toggle label={t("Весь день", "All day")} value={allDay} onChange={setAllDay} />
      <Field label={t("Дата начала", "Start date")} value={start.day} onChangeText={v => setStart({ ...start, day: v })} />
      {!allDay && <Field label={t("Начало (МСК)", "Start time (MSK)")} value={start.time} onChangeText={v => setStart({ ...start, time: v })} />}
      <Field label={t("Дата окончания", "End date")} value={end.day} onChangeText={v => setEnd({ ...end, day: v })} />
      {!allDay && <Field label={t("Конец (МСК)", "End time (MSK)")} value={end.time} onChangeText={v => setEnd({ ...end, time: v })} />}
      <Field label={t("Место", "Location")} value={location} onChangeText={setLocation} maxLength={500} />
      <Field label={t("Описание", "Description")} multiline value={description} onChangeText={setDescription} maxLength={2000} />
      <Toggle label={t("Занимает время", "Mark as busy")} value={busy} onChange={setBusy} />
    </>}
    {!!info && <Label kind="warning">{info}</Label>}<ActionState action={action} />
    <Button primary label={t("Сохранить событие", "Save event")} disabled={action.busy || (natural ? !text.trim() : !valid)}
      onPress={() => void action.run(async () => {
        if (natural) {
          const response = await api.request("/assistant/planner/events", z.discriminatedUnion("status", [
            z.object({ status: z.literal("created"), event: personalEvent }),
            z.object({ status: z.literal("needsClarification"), fields: z.array(z.object({ message: z.string() })) }),
          ]), { method: "POST", idempotencyKey: key, body: { text: text.trim() } });
          if (response.status === "needsClarification") { setInfo(response.fields.map(f => f.message).join(" ")); return; }
        } else {
          await api.request(record ? `/planner/events/${segment(record.id)}` : "/planner/events", personalEvent, {
            method: record ? "PATCH" : "POST", idempotencyKey: key, body: { title: title.trim(), busy, description: description.trim() || null, locationText: location.trim() || null,
              ...(record && { revision: record.revision }), interval: allDay
                ? { kind: "allDay", startDate: start.day, endDateExclusive: addDays(end.day, 1), timeZone: original?.kind === "allDay" ? original.timeZone : "Europe/Moscow" }
                : { kind: "timed", startsAt: portalTime(start.day, start.time), endsAt: portalTime(end.day, end.time) } },
          });
        }
        back();
      })} />
    {record && <Button variant="danger" label={t("Удалить событие", "Delete event")} disabled={action.busy}
      onPress={() => confirm(t("Удалить событие?", "Delete event?"), () => void action.run(async () => {
        await api.command(`/planner/events/${segment(record.id)}?revision=${record.revision}`, { method: "DELETE" }); back();
      }))} />}
  </Card>;
}
