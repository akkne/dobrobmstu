import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

test("university gives the campus map a full row above booking and faculty", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubWorkspaceSession(page);
  await page.goto("/university");
  const map = page.getByRole("button", { name: /Карта кампуса: Корпуса и ориентиры/ });
  const booking = page.getByRole("button", { name: /Бронирование аудиторий/ });
  const faculty = page.getByRole("button", { name: /Преподаватели: Преподаватели и их занятия/ });
  await expect(map).toBeVisible();
  await expect(map).toHaveText("Карта кампусаКорпуса и ориентиры");
  const mapBox = (await map.boundingBox())!;
  const bookingBox = (await booking.boundingBox())!;
  const facultyBox = (await faculty.boundingBox())!;
  expect(mapBox.y + mapBox.height).toBeLessThan(bookingBox.y);
  expect(mapBox.x).toBeCloseTo(bookingBox.x, 0);
  if (isMobile) {
    expect(mapBox.width).toBeCloseTo(bookingBox.width, 0);
    expect(bookingBox.y + bookingBox.height).toBeLessThan(facultyBox.y);
  } else {
    expect(mapBox.x + mapBox.width).toBeCloseTo(facultyBox.x + facultyBox.width, 0);
    expect(bookingBox.y).toBeCloseTo(facultyBox.y, 0);
    expect(bookingBox.width).toBeCloseTo(facultyBox.width, 0);
  }
  await map.click();
  await expect(page).toHaveURL(/\/navigation$/);
  await expect(page.getByRole("heading", { name: "Навигация по кампусу" })).toBeVisible();
  await page.goBack();
  await switchLanguage(page, "en");
  const englishMap = page.getByRole("button", { name: /Campus map: Buildings and landmarks/ });
  await expect(englishMap).toHaveText("Campus mapBuildings and landmarks");
  await englishMap.click();
  await expect(page).toHaveURL(/\/navigation$/);
  await expect(page.getByRole("heading", { name: "Campus navigation" })).toBeVisible();
});

test("buildings open the 3D floor and preserve the room number across languages", async ({ page }) => {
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
  await page.getByRole("navigation", { name: "Floors" }).getByRole("button", { name: "Floor 4", exact: true }).click();
  await page.getByRole("button", { name: "Room 429ю", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Room 429ю" })).toContainText("Floor 4");
  await page.getByRole("button", { name: "Back to campus map" }).click();
  await page.getByRole("button", { name: "Top view" }).click();
  await page.getByRole("searchbox", { name: "Room number" }).fill("212л");
  await page.getByRole("button", { name: "E1 · 212л", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Room location unverified" })).toBeVisible();
});

test("camera controls, floor shortcuts and illustrative rooms work with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubWorkspaceSession(page);
  await page.goto("/navigation");
  const map = page.getByRole("group", { name: "Карта корпусов Москвы" });
  await expect(map.getByRole("img", { name: "Метро Бауманская" })).toBeVisible();
  const pin = map.getByRole("button", { name: "B7 · Информационные технологии" });
  await expect(pin).toHaveAttribute("style", /left:/);
  const start = await pin.getAttribute("style");
  await page.getByRole("button", { name: "Повернуть вправо" }).click();
  await expect(pin).not.toHaveAttribute("style", start!);
  await page.getByRole("button", { name: "Приблизить", exact: true }).click();
  await page.getByRole("button", { name: "Весь план" }).click();
  await pin.press("Enter");
  await switchLanguage(page, "en");
  const floors = page.getByRole("navigation", { name: "Floors" });
  await floors.getByRole("button", { name: "Floor 3" }).click();
  await floors.getByRole("button", { name: "Floor 5" }).click();
  const room = page.getByRole("button", { name: "Room 502", exact: true });
  await expect(room).toHaveAttribute("style", /left:/);
  const before = await room.getAttribute("style");
  await room.press("Enter");
  await expect(room).toHaveAttribute("aria-pressed", "true");
  await expect(room).not.toHaveAttribute("style", before!);
  await expect(page.getByRole("status").filter({ hasText: "Room 502" })).toContainText("Floor 5");
});
