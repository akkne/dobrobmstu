import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

test("campus navigation finds a room and advances an accessible route in RU and EN", async ({ page }) => {
  await page.goto("/navigation");
  await page.getByRole("button", { name: "Построение маршрута" }).click();
  await expect(page.getByRole("heading", { name: "Навигация по кампусу" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Корпус или аудитория" }).fill("212л");
  await page.getByRole("button", { name: /212л/ }).click();
  await expect(page.getByRole("heading", { name: "Учебно-лабораторный корпус" })).toBeVisible();
  await expect(page.getByLabel("Куда", { exact: true })).toHaveValue("ulc-212л");

  const stepFree = page.getByRole("switch", { name: /Без лестниц/ });
  await stepFree.click();
  await expect(stepFree).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Начать маршрут" }).click();
  const liveDirection = page.locator('[aria-live="polite"]');
  await expect(liveDirection.getByText("Начните от главного входа")).toBeVisible();
  await page.getByRole("button", { name: "Следующий шаг" }).click();
  await expect(liveDirection.getByText("Поднимитесь на 2 этаж")).toBeVisible();

  await switchLanguage(page, "en");
  await expect(page.getByRole("heading", { name: "Campus navigation" })).toBeVisible();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("ulc-212л");
  await expect(page.getByRole("switch", { name: /Step-free route/ })).toHaveAttribute("aria-checked", "true");
  await expect(liveDirection.getByText("Take the lift to floor 2")).toBeVisible();
});

test("university campus map opens the navigation service", async ({ page }) => {
  await page.goto("/university");
  await page.getByRole("button", { name: /Карта кампуса: Корпуса и ориентиры/ }).click();
  await expect(page).toHaveURL(/\/navigation$/);
  await expect(page.getByRole("heading", { name: "Навигация по кампусу" })).toBeVisible();
});

test("buildings open the published floor sheet and preserve the room number across languages", async ({ page }) => {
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

test("floor sketches select listed rooms and anonymous spaces on the real footprint", async ({ page }) => {
  await page.goto("/navigation");
  const building = page.getByRole("combobox", { name: "Корпус", exact: true });
  await building.selectOption("E1");
  await page.getByRole("combobox", { name: "Этаж", exact: true }).selectOption("2");
  const sketch = page.getByRole("group", { name: "Интерактивный эскиз" });
  await sketch.getByRole("button", { name: "Кабинет 212л", exact: true }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Аудитория 212л" })).toContainText("Этаж 2");
  await building.selectOption("B7");
  await sketch.getByRole("button", { name: "Помещение 2", exact: true }).press("Enter");
  await switchLanguage(page, "en");
  await expect(page.getByRole("status").filter({ hasText: "Space 2" })).toContainText("B7");
});
