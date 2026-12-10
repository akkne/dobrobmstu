import { Bell, CalendarDays, Clock3 } from "lucide-react-native";
import { View } from "react-native";
import { readCalendar } from "../api/calendar";
import { asPortalTask, readWorkTasks } from "../api/workload";
import { addDays, deadlineRemainingMinutes, formatDay, formatRemainingTime, today } from "../dates";
import { useSchedule } from "../schedule";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Label, Page } from "../ui";
import { AgendaRow } from "./Calendar";
import { routeForNotice, type NoticeFeed } from "./Notifications";
import { LessonRow } from "./Study";

export function Overview({ feed }: { feed: NoticeFeed }) {
  const { api, t, lang } = useSettings();
  const { group, groupName, user, navigate } = usePortal();
  const action = useAction();
  const day = today();
  const end = addDays(day, 7);
  const lessons = useSchedule(api, group, day, end);
  const calendar = useResource(() => readCalendar(api, day, end), [lang, group, day].join(":"));
  const tasks = useResource(() => readWorkTasks(api).then(list => list.map(asPortalTask).filter(x => !x.done)), [lang, group].join(":"));
  const now = new Date();
  const deadlines = tasks.data?.flatMap(task => {
    const remaining = deadlineRemainingMinutes(task.dueDate, now);
    return remaining !== null && remaining >= 0 ? [{ task, remaining }] : [];
  }).sort((a, b) => a.remaining - b.remaining).slice(0, 3);
  const important = tasks.data?.filter(item => item.priority === "high" || (deadlineRemainingMinutes(item.dueDate, now) ?? 0) < 0);
  const notices = feed.resource.data?.filter(item => !item.readAt);
  const classes = (lessons.data ?? []).filter(l => l.status !== "cancelled" && Date.parse(l.endsAt) > now.getTime());
  const personal = (calendar.data?.items ?? []).filter(i => i.kind !== "deadline" && Date.parse(i.endsAt) > now.getTime()
    && !(i.kind === "lesson" && classes.some(l => l.id === i.sourceId)));
  const agenda = [
    ...classes.map(lesson => ({ start: Date.parse(lesson.startsAt), row: <LessonRow lesson={lesson} key={lesson.id} /> })),
    ...personal.map(item => ({ start: Date.parse(item.startsAt), row: <AgendaRow item={item} key={item.kind + item.sourceId} /> })),
  ].sort((a, b) => a.start - b.start).slice(0, 3);
  return <Page>
    <View style={{ gap: 4 }}><Label kind="accent">{formatDay(day, lang, { weekday: "long", day: "numeric", month: "long" })}</Label>
      <Label kind="title">{t("Главная", "Home")}</Label><Label kind="muted">{[user.displayName, groupName].filter(Boolean).join(" · ")}</Label></View>
    <Card title={t("Ближайшие дедлайны", "Upcoming deadlines")} icon={Clock3}>
      <Data resource={{ ...tasks, data: deadlines }} empty={t("Предстоящих дедлайнов нет", "No upcoming deadlines")}>
        {list => list.map(({ task, remaining }) => <Entry key={task.id} title={task.title} detail={task.subject}
          right={formatRemainingTime(remaining, lang)} onPress={() => navigate({ name: "task", task })} />)}</Data>
      <Button variant="plain" label={t("Все задачи", "All tasks")} onPress={() => navigate({ name: "tasks" })} />
    </Card>
    <Card title={t("Важное", "Important")} icon={Bell}>
      {important?.slice(0, 2).map(task => <Entry key={task.id} title={task.title} detail={(deadlineRemainingMinutes(task.dueDate, now) ?? 0) < 0
        ? t("Срок прошёл", "Overdue") : t("Высокий приоритет", "High priority")} onPress={() => navigate({ name: "task", task })} />)}
      <Data resource={{ ...feed.resource, data: notices }} empty={important?.length ? " " : t("Новых уведомлений нет", "No unread notices")}>
        {list => list.slice(0, 2).map(item => <Entry key={item.id} title={item.text} onPress={() => void action.run(async () => {
          await feed.markRead(item); navigate(routeForNotice(item));
        })} />)}</Data><ActionState action={action} />
    </Card>
    <Card title={t("Календарь на неделю", "Week ahead")} icon={CalendarDays}>
      <Data resource={{ loading: calendar.loading || lessons.loading, error: calendar.error || lessons.error,
        retry: () => { calendar.retry(); lessons.retry(); }, data: calendar.data || lessons.data ? agenda : undefined }}
        empty={t("На ближайшую неделю событий нет", "Nothing scheduled for the next week")}>{list => list.map(item => item.row)}</Data>
      <Button variant="plain" label={t("Открыть календарь", "Open calendar")} onPress={() => navigate({ name: "calendar" })} />
    </Card>
  </Page>;
}
