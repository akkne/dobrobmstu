import { expect, test } from "@playwright/test";
import { switchLanguage, switchTheme } from "./helpers";

test.describe("Messenger Studio, People Directory, and Date Navigation", () => {
  test("Messenger Studio allows searching people by full name, inspecting role cards, and starting direct chats in RU/EN and light/dark", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/messages");

    await expect(page.getByRole("heading", { name: "Мессенджер", level: 1 })).toBeVisible();
    await expect(page.locator("#burmalstu-chat-input")).toBeVisible();

    // Open People directory tab and inspect a Headman (Староста) card with full student info
    await page.getByRole("button", { name: "Люди", exact: true }).click();
    const directory = page.locator("aside");
    const peopleSearch = page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" });
    await expect(peopleSearch).toBeVisible();
    await peopleSearch.fill("Морозова");

    await directory.getByRole("button", { name: /Морозова Екатерина Сергеевна/ }).click();
    const profileCard = page.getByRole("article", { name: "Морозова Екатерина Сергеевна" });
    await expect(profileCard).toBeVisible();
    await expect(profileCard.getByText("Студент", { exact: true })).toBeVisible();
    await expect(profileCard.getByText("Староста", { exact: true })).toBeVisible();
    await expect(profileCard.getByText("ИУ5-12/4", { exact: true })).toBeVisible();
    await expect(profileCard.getByText("Очная форма")).toBeVisible();
    await expect(profileCard.getByText("Староста группы ИУ5-12/4", { exact: true })).toBeVisible();

    // Start direct chat from the profile card and send a message
    await profileCard.getByRole("button", { name: "Написать сообщение" }).click();
    const chatInput = page.locator("#burmalstu-chat-input");
    await expect(chatInput).toBeFocused();
    await chatInput.fill("Привет, подскажи по расписанию!");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText("Привет, подскажи по расписанию!").last()).toBeVisible();

    // Reload and verify the new direct chat and message persist in demo storage
    await page.reload();
    await expect(page.getByRole("heading", { name: "Морозова Екатерина Сергеевна", level: 2 })).toBeVisible();
    await expect(page.getByText("Привет, подскажи по расписанию!").last()).toBeVisible();

    // Filter by Students (includes both regular students and headmen) and Faculty
    await page.getByRole("button", { name: "Найти человека" }).click();
    await page.getByRole("button", { name: "Студенты", exact: true }).click();
    await expect(page.getByRole("button", { name: /Соколов Артём Дмитриевич/ })).toBeVisible();
    await expect(directory.getByRole("button", { name: /Морозова Екатерина Сергеевна/ })).toBeVisible();

    await page.getByRole("button", { name: "Преподаватели", exact: true }).click();
    await page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" }).fill("Воронов");
    await page.getByRole("button", { name: /Воронов Алексей Сергеевич/ }).click();
    const teacherCard = page.getByRole("article", { name: "Воронов Алексей Сергеевич" });
    await expect(teacherCard.getByText("Преподаватель", { exact: true })).toBeVisible();
    await expect(teacherCard.getByText("322к", { exact: true })).toBeVisible();
    await expect(teacherCard.getByText("Алгоритмизация и программирование")).toBeVisible();

    // Verify EN + Dark theme parity
    await switchLanguage(page, "en");
    await switchTheme(page, "dark");
    await expect(page.getByRole("heading", { name: "Messages", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chats", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "People", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Headmen", exact: true }).click();
    await page.getByRole("searchbox", { name: "Search users by full name" }).fill("Морозова");
    await directory.getByRole("button", { name: /Морозова Екатерина Сергеевна/ }).click();
    const cardEn = page.getByRole("article", { name: "Морозова Екатерина Сергеевна" });
    await expect(cardEn.getByText("Student", { exact: true })).toBeVisible();
    await expect(cardEn.getByText("Headman", { exact: true })).toBeVisible();
    await expect(cardEn.getByText("Full-time")).toBeVisible();
    await expect(cardEn.getByText("Group representative for ИУ5-12/4", { exact: true })).toBeVisible();
  });

  test("Messenger mobile viewport supports people search modal and zero horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/messages");

    await expect(page.locator("#burmalstu-chat-input")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    await page.getByRole("button", { name: "Найти человека" }).click();
    const peopleSearch = page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" });
    await peopleSearch.fill("Соколов");
    await page.getByRole("button", { name: /Соколов Артём Дмитриевич/ }).click();

    const modal = page.getByRole("dialog", { name: "Профиль участника" });
    await expect(modal).toBeVisible();
    await expect(modal.getByText("Студент", { exact: true })).toBeVisible();
    await expect(modal.getByText("ИУ5-12/4", { exact: true })).toBeVisible();
    await modal.getByRole("button", { name: "Написать сообщение" }).click();
    await expect(modal).toBeHidden();
    await expect(page.locator("#burmalstu-chat-input")).toBeVisible();
  });

  test("Calendar and MiniCalendar date navigation supports day clicks, week strip, 3-level month/year drill-down, and Today snap in RU/EN", async ({
    page,
  }) => {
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
