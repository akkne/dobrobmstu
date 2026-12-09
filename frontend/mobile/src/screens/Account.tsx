import { useState } from "react";
import { userSchema } from "../api/client";
import { group, items, query } from "../api/contracts";
import { titles } from "../navigation";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm } from "../ui";

export function Profile() {
  const { t, api } = useSettings();
  const { user, group, setUser, navigate, signOut } = usePortal();
  const [displayName, setName] = useState(user.displayName);
  const [success, setSuccess] = useState(false);
  const action = useAction();
  const confirm = useConfirm();
  const role = { student: t("Студент", "Student"), teacher: t("Преподаватель", "Instructor"),
    lead: t("Староста", "Group representative"), admin: "" }[user.role];
  return <Page>
    <Card title={user.displayName}>
      <Label kind="accent">{role}</Label>
      <Entry title={t("Почта SSO", "SSO email")} detail={user.email} />
      <Entry title={t("Группа", "Study group")} detail={group}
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
    <Card title={t("Аккаунт", "Account")}>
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

export function Groups() {
  const { api, lang, t } = useSettings();
  const { group: selected, refreshAcademic, back } = usePortal();
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState("");
  const action = useAction();
  const resource = useResource(() => api.request(query("/groups", { q: filter || undefined, limit: 100 }), items(group))
    .then((r) => r.items), `${lang}:${filter}`);
  return <Page><Card>
    <Field label={t("Номер группы", "Group name")} value={input} onChangeText={setInput}
      returnKeyType="search" onSubmitEditing={() => setFilter(input.trim())} maxLength={128} />
    <Button label={t("Найти", "Search")} onPress={() => {
      if (filter === input.trim()) resource.retry();
      else setFilter(input.trim());
    }} />
    <ActionState action={action} />
    <Data resource={resource}>{(list) => list.map((item) => <Entry key={item.id} title={item.name} detail={item.faculty}
      right={item.id === selected ? t("Выбрана", "Selected") : undefined}
      onPress={() => void action.run(async () => {
        if (item.id !== selected) {
          await api.command("/academic/me/group", { method: "PUT", body: { groupId: item.id } });
          refreshAcademic();
        }
        back();
      })} />)}</Data>
  </Card></Page>;
}

export function Settings() {
  const { api, lang, t, setLang, theme, setTheme } = useSettings();
  const { navigate, group, signOut } = usePortal();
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
      <Entry title={t(...titles.groups)} detail={group} onPress={() => navigate({ name: "groups" })} />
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
