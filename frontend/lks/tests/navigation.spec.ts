import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

test("university campus map opens the navigation service", async ({ page }) => {
  await stubWorkspaceSession(page);
  await page.goto("/university");
  await page.getByRole("button", { name: /Карта кампуса: Корпуса и ориентиры/ }).click();
  await expect(page).toHaveURL(/\/navigation$/);
  await expect(page.getByRole("heading", { name: "Навигация по кампусу" })).toBeVisible();
});

test("buildings open the published floor sheet and preserve the room number across languages", async ({ page }) => {
  await stubWorkspaceSession(page);
  await page.goto("/navigation");
  const map = page.getByRole("group", { name: "Карта корпусов Москвы" });
  await expect(map.getByRole("button")).toHaveCount(31);
  await map.getByRole("button", { name: "A1 · Главный учебный корпус" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Кабинет 191", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Аудитория 191" })).toBeVisible();
  await switchLanguage(page, "en");
  await expect(page.getByRole("status").filter({ hasText: "Room 191" })).toBeVisible();
  await page.getByRole("combobox", { name: "Floor", exact: true }).selectOption("4");
  await page.getByRole("button", { name: "Room 429ю", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Room 429ю" })).toContainText("Floor 4");
  await page.getByRole("button", { name: "Back to campus map" }).click();
  await page.getByRole("button", { name: "Top view" }).click();
  await page.getByRole("searchbox", { name: "Room number" }).fill("212л");
  await page.getByRole("button", { name: "E1 · 212л", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Room location unverified" })).toBeVisible();
});
