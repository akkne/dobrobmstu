import { expect, test } from "@playwright/test";
import { stubWorkspaceSession } from "./helpers";

test("university campus map opens the navigation service", async ({ page }) => {
  await stubWorkspaceSession(page);
  await page.goto("/university");
  await page.getByRole("button", { name: /Карта кампуса: Корпуса и ориентиры/ }).click();
  await expect(page).toHaveURL(/\/navigation$/);
  await expect(page.getByRole("heading", { name: "Навигация по кампусу" })).toBeVisible();
});
