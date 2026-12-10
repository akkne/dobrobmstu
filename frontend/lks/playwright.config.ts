import { defineConfig, devices } from "@playwright/test";

const liveURL = process.env.LKS_AI_LIVE_URL;
const baseURL = liveURL ?? "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./tests",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: liveURL ? undefined : {
    command: "npm run start -- --hostname 127.0.0.1 --port 4174",
    url: baseURL,
  },
});
