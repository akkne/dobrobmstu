import { defineConfig } from "../../frontend/node_modules/@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: "../../frontend/test-results",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL: process.env.NEWS_BROWSER_ORIGIN ?? "http://localhost:8008",
    trace: "retain-on-failure",
  },
});
