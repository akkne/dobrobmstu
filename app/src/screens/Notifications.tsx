import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { z } from "zod";
import { notice, noticePreferences, segment, type Notice } from "../api/contracts";
import { dateShort } from "../dates";
import { requestPushPermission, scheduleLocalDiagnostic } from "../push";
import type { Route } from "../navigation";
import { useAction, usePortal, useResource, useSettings, type Resource } from "../state";
import { ActionState, Button, Card, Data, Entry, ErrorState, Field, Label, Page, Toggle, useConfirm } from "../ui";

export function routeForNotice(entry: Notice): Route {
  const { type } = entry;
  if (type === "deadline") return { name: "tasks" };
  if (type === "grades") return { name: "grades" };
  if (["classStart", "scheduleChange", "event", "digest"].includes(type)) return { name: "calendar" };
  return { name: "notifications" };
}

export function useNoticeFeed() {
  const { api, lang, sounds } = useSettings();
  const player = useAudioPlayer(require("../../assets/notice.wav"));
  const [pending, setPending] = useState<Notice[]>([]);
  const [state, setState] = useState<Omit<Resource<Notice[]>, "retry">>({ loading: true });
  const seen = useRef(new Set<string>());
  const initialized = useRef(false);
  const localReads = useRef(new Map<string, string>());
  const polling = useRef(false);
  const mounted = useRef(true);
  const banner = pending[0];

  const retry = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      const feed = await api.request("/notifications?limit=100", z.array(notice));
      if (!mounted.current) return;
      const fresh = initialized.current ? feed.filter((item) => !item.readAt && !seen.current.has(item.id)).reverse() : [];
      initialized.current = true;
      for (const item of feed) seen.current.add(item.id);
      if (fresh.length && AppState.currentState === "active") {
        setPending((queue) => [...queue, ...fresh]);
      }
      setState({
        loading: false,
        data: feed.map((item) => ({ ...item, readAt: item.readAt ?? localReads.current.get(item.id) ?? null })),
      });
    } catch (error) {
      if (mounted.current) setState((old) => ({ data: old.data, error, loading: false }));
    } finally { polling.current = false; }
  }, [api, lang]);

  useEffect(() => {
    mounted.current = true;
    void retry();
    const poll = setInterval(() => {
      if (AppState.currentState === "active") void retry();
    }, 20000);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void retry();
      else setPending([]);
    });
    return () => {
      mounted.current = false;
      subscription.remove();
      clearInterval(poll);
    };
  }, [retry]);

  const dismiss = useCallback((id: string) => {
    setPending((queue) => queue.filter((item) => item.id !== id));
  }, []);
  const soundEnabled = useRef(sounds);
  soundEnabled.current = sounds;
  useEffect(() => {
    if (!banner) return;
    let active = true;
    const timeout = setTimeout(() => dismiss(banner.id), 9000);
    if (soundEnabled.current) {
      void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).then(async () => {
        if (!active || AppState.currentState !== "active") return;
        await player.seekTo(0);
        if (active && AppState.currentState === "active") player.play();
      }).catch(() => undefined);
    }
    return () => { active = false; clearTimeout(timeout); };
  }, [banner, dismiss, player]);

  async function markRead(entry: Notice) {
    if (entry.readAt) return;
    await api.command(`/notifications/${segment(entry.id)}/read`, { method: "PUT" });
    const readAt = new Date().toISOString();
    localReads.current.set(entry.id, readAt);
    dismiss(entry.id);
    setState((old) => ({ ...old, data: old.data?.map((row) =>
      row.id === entry.id ? { ...row, readAt } : row) }));
  }

  function present(entry: Notice) {
    if (AppState.currentState !== "active" || entry.readAt || seen.current.has(entry.id)) return;
    seen.current.add(entry.id);
    setPending((queue) => [...queue, entry]);
    void retry();
  }

  return { resource: { ...state, retry }, banner, dismiss, markRead, present };
}

export type NoticeFeed = ReturnType<typeof useNoticeFeed>;
export function NoticeList({ feed }: { feed: NoticeFeed }) {
  const { t, lang } = useSettings();
  const { navigate } = usePortal();
  const act = useAction();
  return <Page>
    {__DEV__ && <LocalNoticeCheck />}
    <Button label={t("Настройки уведомлений", "Notification preferences")}
      onPress={() => navigate({ name: "noticeSettings" })} />
    <Card>
      <Data resource={feed.resource} empty={t("Уведомлений пока нет", "No notifications yet")}>
        {(list) => list.map((item) => <Entry key={item.id} title={item.text}
          detail={`${dateShort(item.dueAt.slice(0, 10), lang)} · ${item.dueAt.slice(11, 16)}`}
          right={item.readAt ? undefined : t("Новое", "New")}
          onPress={() => void act.run(async () => {
            await feed.markRead(item);
            navigate(routeForNotice(item));
          })} />)}
      </Data>
      <Button label={t("Обновить ленту", "Refresh feed")} onPress={feed.resource.retry} />
      <ActionState action={act} />
    </Card>
  </Page>;
}

function LocalNoticeCheck() {
  const { sounds, t } = useSettings();
  const { user } = usePortal();
  const action = useAction();
  const [scheduled, setScheduled] = useState(false);

  return <Card>
    <Button label={t("Проверить локальное уведомление", "Test a local notification")}
      disabled={action.busy} onPress={() => void action.run(async () => {
        setScheduled(false);
        await scheduleLocalDiagnostic(user.id, sounds, t("Локальная проверка звука и перехода.", "Local sound and navigation check."));
        setScheduled(true);
      })} />
    {scheduled && <Label kind="muted">{t("Тестовое уведомление появится через 8 секунд.",
      "The test notification will appear in 8 seconds.")}</Label>}
    <ActionState action={action} />
  </Card>;
}

export function NoticeBanner({ feed }: { feed: NoticeFeed }) {
  const { t } = useSettings();
  const { navigate } = usePortal();
  const action = useAction();
  const banner = feed.banner;
  if (!banner) return null;
  return <Card>
    <Entry title={banner.text} detail={t("Новое уведомление", "New notification")} onPress={() => {
      void action.run(async () => {
        await feed.markRead(banner);
        navigate(routeForNotice(banner));
      });
    }} />
    <Button label={t("Скрыть", "Dismiss")} onPress={() => feed.dismiss(banner.id)} />
    <ActionState action={action} />
  </Card>;
}

export function NoticeSettings({ pushError }: { pushError: unknown }) {
  const { t, api, lang, sounds, setSounds, pushEnabled, setPushEnabled } = useSettings();
  const push = useAction();
  const settings = useResource(() => api.request("/notifications/preferences", noticePreferences), lang);
  const action = useAction();
  return <Page>
    <Card title={t("Напоминания портала", "Portal reminders")}>
      <Data resource={settings}>{(data) => <NoticeForm key={JSON.stringify(data)} value={data} busy={action.busy}
        save={(body) => void action.run(async () => {
          await api.request("/notifications/preferences", noticePreferences, { method: "PUT", body });
          settings.retry();
        })} />}</Data>
      <ActionState action={action} />
    </Card>
    <Card title={t("На этом устройстве", "On this device")}>
      <Toggle label={t("Звук баннеров", "Banner sound")} value={sounds} onChange={setSounds} />
      <Toggle label={t("Системные push", "System push notifications")} value={pushEnabled} onChange={(on) => {
        if (!on) { setPushEnabled(false); return; }
        void push.run(async () => {
          if (await requestPushPermission()) setPushEnabled(true);
          else await Linking.openSettings();
        });
      }} />
      <ActionState action={push} />
      {pushError != null && <ErrorState error={pushError} />}
      <Button label={t("Настройки устройства", "Device settings")} onPress={() => void push.run(() => Linking.openSettings())} />
    </Card>
    <Telegram />
  </Page>;
}

function NoticeForm({ value, save, busy }: {
  value: z.infer<typeof noticePreferences>; save: (value: z.infer<typeof noticePreferences>) => void; busy: boolean;
}) {
  const { t } = useSettings();
  const [types, setTypes] = useState(value.types);
  const [minutes, setMinutes] = useState(Object.fromEntries(Object.entries(types).map(([key, rule]) => [key, String(rule.leadMinutes)])));
  const labels: Record<string, string> = {
    classStart: t("Начало занятия", "Class start"), scheduleChange: t("Изменения расписания", "Schedule changes"),
    grades: t("Оценки", "Grades"), event: t("События", "Events"),
    deadline: t("Сроки задач", "Task deadlines"), digest: t("Сводка расписания", "Schedule digest"),
  };
  const valid = Object.values(minutes).every((input) => /^\d+$/.test(input) && Number(input) <= 1440);
  return <>
    {Object.entries(types).map(([key, rule]) => <Card key={key}>
      <Toggle label={labels[key] ?? key} value={rule.enabled} onChange={(enabled) => setTypes((old) => ({
        ...old, [key]: { ...rule, enabled },
      }))} />
      <Field label={t("За сколько минут", "Minutes before")} keyboardType="number-pad" maxLength={4}
        value={minutes[key]} onChangeText={(text) => setMinutes((old) => ({ ...old, [key]: text }))} />
    </Card>)}
    <Button primary label={t("Сохранить настройки", "Save preferences")} disabled={!valid || busy}
      onPress={() => save({ revision: value.revision, types: Object.fromEntries(Object.entries(types).map(([key, rule]) =>
        [key, { enabled: rule.enabled, leadMinutes: Number(minutes[key]) }])) })} />
  </>;
}

export function Telegram() {
  const { api, lang, t } = useSettings();
  const path = "/users/me/telegram-link";
  const status = useResource(() => api.request(path, z.object({ linked: z.boolean() })), lang);
  const act = useAction();
  const confirm = useConfirm();
  return <Card title="Telegram">
    <Data resource={status}>{({ linked }) => <>
      <Label>{linked ? t("Аккаунт привязан", "Account linked") : t("Аккаунт не привязан", "Account not linked")}</Label>
      <Button label={linked ? t("Отвязать", "Unlink") : t("Подключить", "Connect")} disabled={act.busy}
        onPress={() => {
          if (linked) confirm(t("Отвязать Telegram?", "Unlink Telegram?"), () => void act.run(async () => {
            await api.command(path, { method: "DELETE" });
            status.retry();
          }));
          else void act.run(async () => {
            const response = await api.request(path, z.object({ url: z.string().url() }), { method: "POST" });
            const url = new URL(response.url);
            if (url.protocol === "https:" && url.hostname === "t.me") await Linking.openURL(url.href);
          });
        }} />
      <Button label={t("Обновить статус", "Refresh status")} onPress={status.retry} />
    </>}</Data>
    <ActionState action={act} />
  </Card>;
}
