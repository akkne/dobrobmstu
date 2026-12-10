import { Linking } from "react-native";
import { useAction, usePortal, useSettings } from "../state";
import { ActionState, Card, Entry, Label, Page } from "../ui";

const sections = [
  {
    title: ["Учёба", "Study"],
    links: [
      ["/schedule", "Расписание", "Schedule"],
      ["/calendar", "Календарь", "Calendar"],
      ["/study", "Задачи и учебные материалы", "Tasks and study materials"],
      ["/curriculum", "Учебная программа", "Curriculum"],
      ["/grades", "Успеваемость", "Grades"],
      ["/planner", "Планировщик", "Planner"],
    ],
  },
  {
    title: ["Кампус", "Campus"],
    links: [
      ["/university", "Университет", "University"],
      ["/navigation", "Карта кампуса", "Campus map"],
      ["/rooms", "Аудитории и бронирование", "Rooms and booking"],
      ["/requests", "Заявки", "Requests"],
      ["/news", "Новости", "News"],
      ["/tickets", "Обращения в службы", "Support requests"],
    ],
  },
  {
    title: ["Связь и аккаунт", "Communication and account"],
    links: [
      ["/messages", "Чаты", "Chats"],
      ["/calls", "Онлайн-лекции", "Live lectures"],
      ["/ai", "Помощник и библиотека", "Assistant and library"],
      ["/notifications", "Уведомления", "Notifications"],
      ["/search", "Поиск", "Search"],
      ["/profile", "Профиль", "Profile"],
      ["/settings", "Настройки", "Settings"],
      ["/settings/integrations", "Интеграции календарей", "Calendar integrations"],
    ],
  },
] as const;

export function portalOrigin() {
  const configured = process.env.EXPO_PUBLIC_PORTAL_URL;
  try {
    const api = process.env.EXPO_PUBLIC_API_URL;
    const url = new URL(configured || api || "");
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (url.protocol === "https:") return url.origin;
    if (__DEV__ && configured && api && url.protocol === "http:" && url.hostname === new URL(api).hostname) return url.origin;
  } catch {
    return null;
  }
  return null;
}

export function PortalPages() {
  const { t } = useSettings();
  const { user } = usePortal();
  const action = useAction();
  const origin = portalOrigin();
  const calling = process.env.EXPO_PUBLIC_CALLING_URL;
  const open = (path: string) => void action.run(async () => {
    if (!origin) return;
    if (path === "/calls" && calling && /^https:\/\//i.test(calling)) {
      await Linking.openURL(calling);
    } else {
      await Linking.openURL(new URL(path, origin).href);
    }
  });

  return <Page>
    <Label kind="muted">{t(
      "Страницы открываются в браузере. Войдите в личный кабинет, если сайт попросит.",
      "Pages open in your browser. Sign in if the portal asks.",
    )}</Label>
    {!origin ? <Card><Label>{t("Сайт пока не подключён к этой сборке.", "The website is not configured in this build.")}</Label></Card> : <>
      {(user.role === "teacher" || user.role === "lead" || user.role === "admin") && <Card title={t("Рабочий кабинет", "Workspace")}>
        {user.role === "teacher" && <Entry title={t("Кабинет преподавателя", "Instructor workspace")} onPress={() => open("/teacher")} />}
        {user.role === "lead" && <Entry title={t("Кабинет старосты", "Group representative workspace")} onPress={() => open("/lead")} />}
        {user.role === "admin" && <Entry title={t("Администрирование", "Administration")} onPress={() => open("/admin")} />}
      </Card>}
      {sections.map(({ title, links }) => <Card title={t(title[0], title[1])} key={title[1]}>
        {links.map(([path, ru, en]) => <Entry key={path} title={t(ru, en)} onPress={() => open(path)} />)}
      </Card>)}
      <ActionState action={action} />
    </>}
  </Page>;
}
