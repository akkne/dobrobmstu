import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

test("campus navigation finds a room and advances an accessible route in RU and EN", async ({ page }) => {
  await page.goto("/navigation");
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
