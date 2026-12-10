import type { ConfigContext, ExpoConfig } from "expo/config";

const localHttp = process.env.EXPO_PUBLIC_API_URL?.startsWith("http://") && process.env.NODE_ENV !== "production";
export default ({ config }: ConfigContext): ExpoConfig => {
  const projectId = process.env.EXPO_PUBLIC_EXPO_PROJECT_ID ?? config.extra?.eas?.projectId;
  return {
    ...config,
    name: "burmalstu",
    slug: "burmalstu",
    version: "0.1.0",
    scheme: "burmalstu",
    userInterfaceStyle: "automatic",
    platforms: ["ios", "android"],
    ios: {
      bundleIdentifier: "ru.burmalstu.mobile",
      supportsTablet: true,
      infoPlist: {
        NSLocalNetworkUsageDescription: "Подключение к локальному порталу burmalstu / Connect to the local burmalstu portal",
        ...(localHttp ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } } : {}),
      },
    },
    android: {
      package: "ru.burmalstu.mobile",
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
    plugins: [
      "expo-asset",
      "expo-secure-store",
      ["expo-notifications", {
        sounds: ["./assets/notice.wav"],
        defaultChannel: "portal-alerts",
        enableRemoteNotifications: Boolean(projectId),
      }],
      ["expo-audio", { microphonePermission: false, recordAudioAndroid: false }],
      ["expo-camera", {
        cameraPermission: "Сканирование QR-кодов аудиторий / Scan classroom QR codes",
        recordAudioAndroid: false,
        microphonePermission: false,
      }],
      ["expo-build-properties", { android: { usesCleartextTraffic: Boolean(localHttp) } }],
    ],
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
  };
};
