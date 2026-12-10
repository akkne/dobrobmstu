import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import { ApiError, type Gateway } from "./api/client";
import { notice, segment, type Notice } from "./api/contracts";
import { useSettings } from "./state";

const projectId = process.env.EXPO_PUBLIC_EXPO_PROJECT_ID ?? Constants.expoConfig?.extra?.eas?.projectId;
const installationKey = "burmalstu.mobile.installation";
const permissionSchema = z.object({ granted: z.boolean() });
const diagnosticPayload = z.object({ localDiagnostic: z.literal(true), recipientId: z.string().uuid(), sampleId: z.string().uuid() });
const payload = z.object({ noticeId: z.string().uuid(), recipientId: z.string().uuid() });
let operations: Promise<unknown> = Promise.resolve();
let installation: Promise<string> | undefined;
let cancelling = false;

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const diagnostic = __DEV__ && diagnosticPayload.safeParse(notification.request.content.data).success;
    return {
      shouldShowBanner: diagnostic, shouldShowList: diagnostic,
      shouldPlaySound: diagnostic && Boolean(notification.request.content.sound), shouldSetBadge: false,
    };
  },
});

function serialize<T>(run: () => Promise<T>) {
  const operation = operations.then(run);
  operations = operation.catch(() => undefined);
  return operation;
}

function installationId() {
  installation ??= SecureStore.getItemAsync(installationKey).then(async (saved) => {
    if (saved && z.string().uuid().safeParse(saved).success) return saved;
    const id = randomUUID();
    await SecureStore.setItemAsync(installationKey, id);
    return id;
  }).catch((failure) => {
    installation = undefined;
    throw failure;
  });
  return installation;
}

async function ensureChannels() {
  if (Platform.OS !== "android") return;
  await Promise.all([
    Notifications.setNotificationChannelAsync("portal-alerts", {
      name: "burmalstu", importance: Notifications.AndroidImportance.HIGH, sound: "notice.wav",
    }),
    Notifications.setNotificationChannelAsync("portal-silent", {
      name: "burmalstu · Silent", importance: Notifications.AndroidImportance.DEFAULT, sound: null,
    }),
  ]);
}

async function requestNotificationPermission() {
  await ensureChannels();
  const status = await Notifications.requestPermissionsAsync();
  return permissionSchema.parse(status).granted ||
    status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

export async function requestPushPermission() {
  if (!projectId) throw new ApiError(0, "push_configuration");
  return requestNotificationPermission();
}

export async function scheduleLocalDiagnostic(userId: string, sound: boolean, text: string) {
  if (!__DEV__) return;
  if (!await requestNotificationPermission()) throw new ApiError(0, "push_permission");
  await Notifications.cancelScheduledNotificationAsync("burmalstu-local-check");
  await Notifications.scheduleNotificationAsync({
    identifier: "burmalstu-local-check",
    content: {
      title: "burmalstu", body: text, sound: sound ? "notice.wav" : false,
      data: { localDiagnostic: true, recipientId: userId, sampleId: randomUUID() },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 8,
      channelId: sound ? "portal-alerts" : "portal-silent",
    },
  });
}

export async function unlinkPush(api: Gateway, all: boolean) {
  cancelling = true;
  try {
    await serialize(async () => {
      const id = await SecureStore.getItemAsync(installationKey);
      if (id || all) await api.command(all ? "/notifications/devices" : `/notifications/devices/${id}`, { method: "DELETE" });
    });
  } finally {
    await Promise.allSettled([
      Notifications.cancelScheduledNotificationAsync("burmalstu-local-check"),
      Notifications.dismissAllNotificationsAsync(),
      Notifications.clearLastNotificationResponseAsync(),
    ]);
  }
}

export function resumePushUpdates() {
  cancelling = false;
}

export function usePush(userId: string, onReceived: (entry: Notice) => void,
  onResponse: (entry: Notice) => void, onDiagnosticResponse: () => void) {
  const { api, lang, sounds, pushEnabled } = useSettings();
  const [error, setError] = useState<unknown>();
  const callbacks = useRef({ onReceived, onResponse, onDiagnosticResponse });
  callbacks.current = { onReceived, onResponse, onDiagnosticResponse };

  useEffect(() => {
    let active = true;
    const refresh = (devicePushToken?: Notifications.DevicePushToken) => void serialize(async () => {
      if (!active || cancelling) return;
      const saved = await SecureStore.getItemAsync(installationKey);
      if (!pushEnabled) {
        if (saved) await api.command(`/notifications/devices/${segment(saved)}`, { method: "DELETE" });
        return;
      }
      if (!projectId) throw new ApiError(0, "push_configuration");
      await ensureChannels();
      const status = await Notifications.getPermissionsAsync();
      const authorized = status.granted || status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
      if (!authorized) {
        if (saved) await api.command(`/notifications/devices/${segment(saved)}`, { method: "DELETE" });
        throw new ApiError(0, "push_permission");
      }
      const token = await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken });
      if (!active || cancelling) return;
      const id = await installationId();
      await api.command(`/notifications/devices/${segment(id)}`, { method: "PUT", body: {
        platform: Platform.OS, token: token.data, language: lang, sound: sounds,
      } });
    }).then(() => { if (active) setError(undefined); }).catch((failure) => {
      if (active) setError(failure);
    });

    refresh();
    const tokens = pushEnabled && projectId ? Notifications.addPushTokenListener(refresh) : null;
    const app = AppState.addEventListener("change", (status) => { if (status === "active") refresh(); });
    return () => { active = false; tokens?.remove(); app.remove(); };
  }, [api, lang, sounds, pushEnabled, userId]);

  useEffect(() => {
    let active = true;
    const responses = new Set<string>();
    const handle = async (notification: Notifications.Notification, pressed: boolean) => {
      if (__DEV__) {
        const sample = diagnosticPayload.safeParse(notification.request.content.data);
        if (sample.success) {
          if (pressed && sample.data.recipientId === userId && !responses.has(sample.data.sampleId)) {
            responses.add(sample.data.sampleId);
            callbacks.current.onDiagnosticResponse();
          }
          return;
        }
      }
      const info = payload.safeParse(notification.request.content.data);
      if (!info.success || info.data.recipientId !== userId) return;
      const id = info.data.noticeId;
      if (pressed && responses.has(id)) return;
      if (pressed) responses.add(id);
      try {
        const entry = await api.request(`/notifications/${segment(id)}`, notice);
        if (!active) return;
        if (pressed) callbacks.current.onResponse(entry);
        else callbacks.current.onReceived(entry);
      } catch {
        if (pressed && active) setError(new ApiError(0, "push_notice_unavailable"));
      }
    };
    const seen = Notifications.addNotificationReceivedListener((entry) => void handle(entry, false));
    const tapped = Notifications.addNotificationResponseReceivedListener((entry) => {
      void handle(entry.notification, true).finally(() => Notifications.clearLastNotificationResponseAsync());
    });
    void Notifications.getLastNotificationResponseAsync().then((entry) => {
      if (active && entry) return handle(entry.notification, true).then(() => Notifications.clearLastNotificationResponseAsync());
    }).catch(() => undefined);
    return () => { active = false; seen.remove(); tapped.remove(); };
  }, [api, userId]);

  return error;
}
