import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

test.describe("Calendar and date navigation", () => {
  test("Calendar and MiniCalendar date navigation supports day clicks, week strip, 3-level month/year drill-down, and Today snap in RU/EN", async ({
    page,
  }) => {
    await stubWorkspaceSession(page);
    await page.clock.setFixedTime(new Date("2026-12-09T12:00:00Z"));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/calendar");

    const picker = page.getByRole("region", { name: "Выбрать дату" });
    await expect(picker).toBeVisible();

    const dec9 = picker.getByRole("button", { name: /, 9 декабря 2026/ });
    const dec10 = picker.getByRole("button", { name: /, 10 декабря 2026/ });
    await expect(dec9).toHaveAttribute("aria-pressed", "true");
    await expect(dec9).toHaveAttribute("aria-current", "date");

    // Click another day inside MiniCalendar
    await dec10.click();
    await expect(dec10).toHaveAttribute("aria-pressed", "true");
    await expect(dec9).toHaveAttribute("aria-pressed", "false");
    await expect(dec9).toHaveAttribute("aria-current", "date");
    await expect(page.locator("#schedule-date-input")).toHaveValue("2026-12-10");

    // Click quick weekday strip pill
    const weekStrip = page.getByRole("group", { name: "Быстрый выбор дня недели" });
    await weekStrip.getByRole("button", { name: /11 декабря/ }).click();
    await expect(page.locator("#schedule-date-input")).toHaveValue("2026-12-11");

    // 3-level drill-down: Days -> Months -> Years -> Month -> Days -> Today snap
    await picker.getByRole("button", { name: /Выбрать месяц/ }).click();
    await expect(picker.getByRole("grid", { name: "Выбор месяца" })).toBeVisible();

    await picker.getByRole("button", { name: /Выбрать год/ }).click();
    await expect(picker.getByRole("grid", { name: "Выбор года" })).toBeVisible();

    await picker.getByRole("button", { name: "2025", exact: true }).click();
    await expect(picker.getByRole("grid", { name: "Выбор месяца" })).toBeVisible();
    await picker.getByRole("button", { name: /мар/i }).click();
    await expect(picker.getByRole("button", { name: /Вернуться к дням|Выбрать месяц/ })).toContainText(/Март 2025/i);

    await picker.getByRole("button", { name: "Сегодня", exact: true }).click();
    await expect(dec9).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#schedule-date-input")).toHaveValue("2026-12-09");

    // Main calendar year stepping
    await page.getByRole("button", { name: "Год", exact: true }).click();
    await page.getByRole("button", { name: "Следующий период" }).click();
    await expect(page.getByRole("heading", { name: "2027", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Предыдущий период" }).click();
    await expect(page.getByRole("heading", { name: "2026", level: 1 })).toBeVisible();

    // Verify EN labels & navigation
    await switchLanguage(page, "en");
    const pickerEn = page.getByRole("region", { name: "Select date" });
    await expect(pickerEn.getByText("Date picker")).toBeVisible();
    await page.getByRole("button", { name: "Week", exact: true }).click();
    const weekStripEn = page.getByRole("group", { name: "Quick weekday selector" });
    await weekStripEn.getByRole("button", { name: /December 10/ }).click();
    await expect(page.locator("#schedule-date-input")).toHaveValue("2026-12-10");
    await pickerEn.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.locator("#schedule-date-input")).toHaveValue("2026-12-09");
  });
});
