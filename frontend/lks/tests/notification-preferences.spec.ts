import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

test("edits all notification types in Settings and reloads after a revision conflict", async ({ page }) => {
  await stubWorkspaceSession(page);
  const keys = ["classStart", "scheduleChange", "grades", "event", "deadline", "digest"];
  let prefs = { revision: 3, types: Object.fromEntries(keys.map(key => [key, { enabled: true, leadMinutes: 0 }])) };
  let failLoad = true;
  await page.route("**/api/v1/notifications/preferences", route => {
    if (failLoad) {
      failLoad = false;
      return route.fulfill({ status: 503 });
    }
    if (route.request().method() === "PUT") {
      const updated = route.request().postDataJSON();
      if (updated.revision !== prefs.revision) return route.fulfill({ status: 409 });
      expect(Object.keys(updated.types).sort()).toEqual([...keys].sort());
      prefs = { revision: prefs.revision + 1, types: updated.types };
    }
    return route.fulfill({ json: prefs });
  });
  await page.goto("/settings");
  await expect(page.getByRole("alert").filter({ hasText: "Не удалось загрузить настройки" })).toBeVisible();
  await page.getByRole("button", { name: "Загрузить снова" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(6);
  await page.getByRole("checkbox", { name: "Баллы и оценки" }).uncheck();
  await page.getByRole("spinbutton", { name: /Начало занятий/ }).fill("45");
  await switchLanguage(page, "en");
  await expect(page.getByRole("checkbox", { name: "Grades and scores" })).not.toBeChecked();
  const save = page.getByRole("button", { name: "Save notification preferences" });
  await save.click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: /Class reminders/ })).toHaveValue("45");
  await expect(page.getByRole("checkbox", { name: "Grades and scores" })).not.toBeChecked();
  prefs.revision++;
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Preferences changed" })).toBeVisible();
  await page.getByRole("button", { name: "Reload preferences" }).click();
  await expect(save).toBeEnabled();
});
