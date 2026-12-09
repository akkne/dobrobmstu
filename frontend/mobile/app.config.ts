import type { ExpoConfig } from "expo/config";

const localHttp = process.env.EXPO_PUBLIC_API_URL?.startsWith("http://") && process.env.NODE_ENV !== "production";
const config: ExpoConfig = {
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
  android: { package: "ru.burmalstu.mobile" },
  plugins: [
    "expo-secure-store",
    ["expo-audio", { microphonePermission: false, recordAudioAndroid: false }],
    ["expo-camera", {
      cameraPermission: "Сканирование QR-кодов аудиторий / Scan classroom QR codes",
      recordAudioAndroid: false,
      microphonePermission: false,
    }],
    ["expo-build-properties", { android: { usesCleartextTraffic: Boolean(localHttp) } }],
  ],
};
export default config;
