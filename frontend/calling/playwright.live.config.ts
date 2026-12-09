import { defineConfig } from "@playwright/test";

const baseURL = process.env.LIVE_TEST_ORIGIN ?? "https://localhost:8443";

export default defineConfig({
  testDir: "./tests-live",
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
});
