import { useState } from "react";
import { Image } from "react-native";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { z } from "zod";
import { ApiError, userSchema } from "../api/client";
import { GroupPicker } from "./GroupPicker";
import { booking, items, query } from "../api/contracts";
import { readConversations } from "../api/messenger";
import { readWorkTasks } from "../api/workload";
import { addDays, today, weekStart } from "../dates";
import { loadSchedule } from "../schedule";
import { Telegram } from "./Notifications";
import { titles } from "../navigation";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { StudentProfileCard } from "./StudentProfile";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm } from "../ui";

export function Profile() {
  const { t, api } = useSettings();
  const { user, groupName, setUser, navigate, signOut } = usePortal();
  const [displayName, setName] = useState(user.displayName);
  const [success, setSuccess] = useState(false);
  const action = useAction();
  const confirm = useConfirm();
  const details = useResource(() => api.request("/users/me/details", profileDetails), api.lang);
  const role = { student: t("Студент", "Student"), teacher: t("Преподаватель", "Instructor"),
    lead: t("Староста", "Group representative"), admin: t("Администратор", "Administrator") }[user.role];
  return <Page>
    <Card title={user.displayName}>
      <Label kind="accent">{role}</Label>
      <Entry title={t("Почта SSO", "SSO email")} detail={user.email} />
      <Entry title={t("Группа", "Study group")} detail={groupName || t("Группа не выбрана", "No group selected")}
        onPress={() => navigate({ name: "groups" })} />
      <Field label={t("Отображаемое имя", "Display name")} value={displayName} maxLength={100}
        onChangeText={(name) => { setName(name); setSuccess(false); }} />
      <Button primary label={t("Сохранить имя", "Save name")} disabled={action.busy || !displayName.trim() || displayName.trim() === user.displayName}
        onPress={() => void action.run(async () => {
          setUser(await api.request("/users/me", userSchema, { method: "PATCH", body: { displayName: displayName.trim() } }));
          setSuccess(true);
        })} />
      {success && <Label kind="accent">{t("Имя сохранено", "Name saved")}</Label>}
      <ActionState action={action} />
    </Card>
    {(user.role === "student" || user.role === "lead") && <StudentProfileCard key={user.id} accountId={user.id} />}
    <ProfileSummary />
    <Card title={t("Уведомления", "Notifications")}>
      <Entry title={t("Изменения расписания и напоминания", "Schedule changes and reminders")} onPress={() => navigate({ name: "noticeSettings" })} />
    </Card>
    <Telegram />
    <Card title={t("Контакты и фото", "Contacts and photo")}>
      <Data resource={details}>{(value) => <ProfileDetails key={JSON.stringify(value)}
        initial={value} refresh={details.retry} />}</Data>
    </Card>
    <Card title={t("Аккаунт", "Account")}>
      <Entry title={t(...titles.portalPages)} onPress={() => navigate({ name: "portalPages" })} />
      <Entry title={t(...titles.settings)} onPress={() => navigate({ name: "settings" })} />
      <Entry title={t(...titles.tickets)} onPress={() => navigate({ name: "tickets" })} />
      <Button label={t("Выйти", "Sign out")} disabled={action.busy}
        onPress={() => confirm(t("Выйти из аккаунта на этом устройстве?", "Sign out on this device?"), () =>
          void action.run(() => signOut()))} />
      <Button label={t("Выйти на всех устройствах", "Sign out on all devices")} disabled={action.busy}
        onPress={() => confirm(t("Завершить все сеансы?", "End all sessions?"), () => void action.run(() => signOut(true)))} />
    </Card>
  </Page>;
}

function ProfileSummary() {
  const { api, lang, t } = useSettings();
  const { user, groupName, navigate } = usePortal();
  const start = weekStart(today());
  const scope = [lang, user.id, groupName, start].join(":");
  const classes = useResource(async () => groupName
    ? (await loadSchedule(api, groupName, start, addDays(start, 7))).filter(l => l.status !== "cancelled").length : 0, scope);
  const tasks = useResource(async () => (await readWorkTasks(api)).filter(task => task.status !== "done").length, scope);
  const chats = useResource(async () => (await readConversations(api, user.id)).threads.filter(thread => thread.unread).length, scope);
  const requests = useResource(async () => {
    let count = 0;
    let cursor: string | undefined;
    const visited = new Set<string>();
    do {
      const page = await api.request(query("/requests", { cursor, limit: 100 }), items(booking));
      count += page.items.filter(item => item.status === "pending" || item.status === "approved").length;
      cursor = page.nextCursor ?? undefined;
      if (cursor && visited.has(cursor)) throw new ApiError(502, "bad_response");
      if (cursor) visited.add(cursor);
    } while (cursor);
    return count;
  }, scope);
  const metrics = [
    { title: t("Пар на неделе", "Weekly classes"), data: classes, name: "calendar" },
    { title: t("Открытые задачи", "Open tasks"), data: tasks, name: "tasks" },
    { title: t("Непрочитанные чаты", "Unread chats"), data: chats, name: "messages" },
    { title: t("Активные заявки", "Active requests"), data: requests, name: "requests" },
  ] as const;
  return <Card title={t("Моя неделя", "My week")}>{metrics.map(({ title, data, name }) =>
    <Data key={name} resource={data}>{count => <Entry title={title} right={String(count)} onPress={() => navigate({ name })} />}</Data>)}</Card>;
}

export function Groups() {
  const { t } = useSettings();
  const { group: selected, chooseGroup, back, user, navigate } = usePortal();
  const action = useAction();
  return <Page><Card>
    {!selected && (user.role === "student" || user.role === "lead") && <Entry title={t("Указать группу в личном кабинете", "Set study group in my account")}
      onPress={() => navigate({ name: "profile" })} />}
    <GroupPicker restricted value={selected ?? ""} disabled={action.busy} onChange={(id) => {
      if (!id) return;
      void action.run(async () => {
        if (id !== selected) {
          await chooseGroup(id);
        }
        back();
      });
    }} />
    <ActionState action={action} />
  </Card></Page>;
}

export function Settings() {
  const { api, lang, t, setLang, theme, setTheme } = useSettings();
  const { navigate, groupName, signOut } = usePortal();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const action = useAction();
  const confirm = useConfirm();
  return <Page>
    <Card title={t("Язык и оформление", "Language and appearance")}>
      <Row>
        <Button label="Русский" selected={lang === "ru"} onPress={() => setLang("ru")} />
        <Button label="English" selected={lang === "en"} onPress={() => setLang("en")} />
      </Row>
      <Row>
        {([["system", t("Системная", "System")], ["light", t("Светлая", "Light")],
          ["dark", t("Тёмная", "Dark")]] as const).map(([name, label]) => <Button key={name}
          label={label} selected={theme === name} onPress={() => setTheme(name)} />)}
      </Row>
    </Card>
    <Card>
      <Entry title={t(...titles.groups)} detail={groupName || t("Группа не выбрана", "No group selected")} onPress={() => navigate({ name: "groups" })} />
      {(["noticeSettings", "planner", "exchange"] as const).map((name) =>
        <Entry title={t(...titles[name])} key={name} onPress={() => navigate({ name })} />)}
    </Card>
    <Card title={t("Безопасность", "Security")}>
      <Field label={t("Текущий пароль", "Current password")} value={currentPassword} onChangeText={setCurrent}
        secureTextEntry autoComplete="current-password" maxLength={128} />
      <Field label={t("Новый пароль", "New password")} value={newPassword} onChangeText={setNew}
        secureTextEntry autoComplete="new-password" maxLength={128} />
      <ActionState action={action} />
      <Button label={t("Сменить пароль", "Change password")} disabled={action.busy || !currentPassword || newPassword.length < 12}
        onPress={() => confirm(t("Сменить пароль и завершить сеансы?", "Change password and end all sessions?"), () => void action.run(async () => {
          await api.command("/password/change", { method: "POST", body: { currentPassword, newPassword } });
          await signOut();
        }))} />
    </Card>
  </Page>;
}

const profileDetails = z.object({
  contactEmail: z.string().nullable(),
  avatar: z.string().nullable(),
});

function ProfileDetails({ initial, refresh }: { initial: z.infer<typeof profileDetails>; refresh: () => void }) {
  const { api, t } = useSettings();
  const [email, setEmail] = useState(initial.contactEmail ?? "");
  const [avatar, setAvatar] = useState(initial.avatar ?? "");
  const action = useAction();
  const valid = !email.trim() || z.string().email().safeParse(email.trim()).success;

  return <>
    {!!avatar && <Image source={{ uri: avatar }} style={{ width: 76, height: 76, borderRadius: 38 }}
      accessibilityLabel={t("Фото профиля", "Profile photo")} />}
    <Row>
      <Button label={t("Выбрать фото", "Choose photo")} disabled={action.busy} onPress={() => void action.run(async () => {
        const picked = await getDocumentAsync({ type: ["image/jpeg", "image/png", "image/webp"], copyToCacheDirectory: true });
        if (picked.canceled) return;
        const asset = picked.assets[0];
        const file = new File(asset.uri);
        try {
          if (file.size > 260000 || !asset.mimeType || !["image/jpeg", "image/png", "image/webp"].includes(asset.mimeType))
            throw new ApiError(400, "avatar_file");
          setAvatar(`data:${asset.mimeType};base64,${await file.base64()}`);
        } finally {
          if (file.exists) file.delete();
        }
      })} />
      {!!avatar && <Button label={t("Убрать фото", "Remove photo")} disabled={action.busy} onPress={() => setAvatar("")} />}
    </Row>
    <Field label={t("Контактная почта", "Contact email")} value={email} onChangeText={setEmail}
      keyboardType="email-address" autoCapitalize="none" maxLength={254} />
    <Button label={t("Сохранить", "Save")} disabled={!valid || action.busy ||
      (email.trim() === (initial.contactEmail ?? "") && avatar === (initial.avatar ?? ""))}
      onPress={() => void action.run(async () => {
        await api.request("/users/me/details", profileDetails, { method: "PATCH", body: { contactEmail: email.trim(), avatar } });
        refresh();
      })} />
    <ActionState action={action} />
  </>;
}
