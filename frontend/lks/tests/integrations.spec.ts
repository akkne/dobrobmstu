import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

const account = "973ffb6d-d265-4a05-8c28-0965ce426fe7";
const connection = "05f92f6b-9c9b-4a97-8804-62abacc25882";
const calendar = "734127bc-d7b0-4fa9-899a-9c58ba351af2";
const config = "84214b5a-3117-4124-a97d-d67d37397529";
const now = "2026-12-10T07:00:00Z";

test("manages a calendar connection and localizes the form and errors", async ({ page }) => {
  let connected = false;
  let paused = false;
  let configured = false;
  let calls = 0;
  let job = "";
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "fixture", refresh: "" })));
  await page.route("**/api/v1/groups**", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/support/tickets", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({
    json: { id: account, email: "fixture@example.invalid", displayName: "Fixture", role: "student" },
  }));
  await page.route("**/api/v1/integrations/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1/integrations", "");
    const row = () => ({ id: connection, externalAccountLabel: "fixture@icloud.example", providerKey: "apple_icloud",
      status: paused ? "paused" : "connected", lastHealthCheckAt: now, lastErrorCode: null });
    const settings = () => ({ id: config, isEnabled: true, direction: "import_only", conflictPolicy: "external_wins_with_backup",
      automaticSync: true, autoSyncIntervalMinutes: 15, revision: configured ? 1 : 0, lastSuccessAt: null, lastAttemptAt: null,
      syncPhase: "idle", initialSyncJobId: null });

    if (path === "/providers") {
      const language = request.headers()["accept-language"];
      return route.fulfill({ json: { items: [
        { providerKey: "apple_icloud", authKind: "app_specific_password",
          displayName: language === "en" ? "Apple iCloud Calendar" : "Календарь iCloud",
          isEnabled: true, supportedDirections: ["import_only", "bidirectional"] },
        { providerKey: "google_calendar", authKind: "oauth2_pkce", displayName: "Google Calendar",
          isEnabled: false, supportedDirections: ["import_only"] },
      ] } });
    }
    if (path === "/connections") return route.fulfill({ json: { items: connected ? [row()] : [] } });
    if (path.endsWith("/init")) {
      calls++;
      expect(request.headers()["idempotency-key"]).toBeTruthy();
      if (calls === 1) return route.fulfill({ status: 401, json: { code: "invalid_provider_credentials", message: "Invalid" } });
      expect(request.postDataJSON()).toEqual({ email: "fixture@icloud.example", appSpecificPassword: "abcd-efgh-ijkl-mnop" });
      connected = true;
      return route.fulfill({ status: 201, json: { flow: "direct_connected", connection: row() } });
    }
    if (path.endsWith("/pause") || path.endsWith("/resume")) {
      paused = path.endsWith("/pause");
      return route.fulfill({ json: row() });
    }
    if (path.endsWith("/calendars")) return route.fulfill({ json: { items: [{
      id: calendar, displayName: "Personal", timeZone: "Europe/Moscow", accessRole: "reader",
      isDeletedUpstream: false, capabilities: ["calendarRead"], syncConfig: configured ? settings() : null,
    }] } });
    if (path.endsWith("/sync-config")) {
      expect(request.postDataJSON()).toMatchObject({ isEnabled: true, direction: "import_only", automaticSync: true });
      configured = true;
      return route.fulfill({ json: settings() });
    }
    if (path.endsWith("/sync")) {
      job = "eaf53afb-bd2b-43f9-a315-e8686a585de6";
      return route.fulfill({ status: 202, json: { jobId: job } });
    }
    if (job && path === "/jobs/" + job) return route.fulfill({ json: {
      id: job, kind: "manual_sync", status: "succeeded", createdAt: now, completedAt: now, errorCode: null,
    } });
    if (path.endsWith("/history") || path === "/conflicts") return route.fulfill({ json: { items: [] } });
    return route.fulfill({ status: 404, json: { code: "not_found", message: "Fixture route missing" } });
  });

  await page.goto("/settings");
  await page.getByRole("link", { name: "Интеграции календарей" }).click();
  await expect(page.getByRole("heading", { name: "Интеграции календарей" })).toBeVisible();
  await expect(page.getByText("Подключение Google Calendar и iCloud временно недоступно. Для подключения требуется верификация портала со стороны Google и Apple.", { exact: true })).toBeVisible();
  await expect(page.getByText("Не настроено")).toBeVisible();
  await page.getByRole("button", { name: "Подключить · Календарь iCloud" }).click();
  await page.getByLabel("Почта Apple Account").fill("fixture@icloud.example");
  await page.getByLabel("Пароль приложения", { exact: true }).fill("abcd-efgh-ijkl-mnop");
  await page.getByRole("button", { name: "Проверить и подключить" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Проверьте адрес Apple Account" })).toBeVisible();

  await switchLanguage(page, "en");
  await expect(page.getByRole("heading", { name: "Calendar integrations" })).toBeVisible();
  await expect(page.getByText("Google Calendar and iCloud connections are temporarily unavailable. Google and Apple need to verify the portal first.", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Check your Apple Account email" })).toBeVisible();
  await expect(page.getByLabel("Apple Account email")).toHaveValue("fixture@icloud.example");
  await page.getByRole("button", { name: "Verify and connect" }).click();
  await expect(page.getByRole("heading", { name: "fixture@icloud.example" })).toBeVisible();
  await page.getByRole("button", { name: "Calendars", exact: true }).click();
  await page.getByText("Personal · Sync off", { exact: true }).click();
  await page.getByLabel("Sync this calendar").check();
  await page.getByRole("button", { name: "Save sync settings" }).click();
  await page.getByText("Personal · Import only", { exact: true }).click();
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sync · Completed" })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByRole("button", { name: "Disconnect and keep events" })).toBeVisible();
});
