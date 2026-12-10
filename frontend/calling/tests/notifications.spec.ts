import { expect, test } from "@playwright/test";

test("notification preferences retain edits across languages and handle conflicts", async ({
  page,
}) => {
  const values = {
    revision: 0,
    types: Object.fromEntries(
      [
        "classStart",
        "scheduleChange",
        "grades",
        "event",
        "deadline",
        "digest",
      ].map((key) => [key, { enabled: true, leadMinutes: 60 }]),
    ),
  };
  let conflict = false;
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({
      json: {
        id: "00000000-0000-4000-8000-000000000001",
        displayName: "Student",
        role: "student",
      },
    }),
  );
  await page.route("**/api/v1/users/me/telegram-link", (route) =>
    route.fulfill({ json: { linked: true } }),
  );
  await page.route("**/api/v1/notifications", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/notifications/preferences", (route) => {
    if (route.request().method() === "PUT") {
      if (conflict)
        return route.fulfill({
          status: 409,
          json: { code: "concurrent_update" },
        });
      Object.assign(values, route.request().postDataJSON(), { revision: 1 });
    }
    return route.fulfill({ json: values });
  });
  await page.goto("/notifications");
  await expect(page.getByText(/расписание из вашего учебного профиля/)).toBeVisible();
  await page.getByRole("checkbox", { name: "Баллы и оценки" }).uncheck();
  await page.getByRole("spinbutton", { name: /Начало занятий/ }).fill("45");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByText(/your academic timetable and AI Copilot/)).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Grades and scores" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("spinbutton", { name: /Class reminders/ }),
  ).toHaveValue("45");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status")).toHaveText("Preferences saved.");
  expect(values.types.classStart.leadMinutes).toBe(45);
  expect(values.types.grades.enabled).toBe(false);
  conflict = true;
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "another tab",
  );
  await page.getByRole("button", { name: "RU", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "другой вкладке",
  );
  await page.getByRole("button", { name: "Обновить", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: /Начало занятий/ }),
  ).toHaveValue("45");
});

for (const language of ["ru", "en"] as const) {
  test(`links Telegram directly from notification settings in ${language}`, async ({ page }) => {
    const url = `https://t.me/FixtureBot?start=${"ab".repeat(32)}`;
    const button = language === "ru" ? "Подключить Telegram" : "Connect Telegram";
    let posts = 0;
    await page.route("**/api/v1/users/me", (route) =>
      route.fulfill({
        json: {
          id: "00000000-0000-4000-8000-000000000001",
          displayName: "Student",
          role: "student",
        },
      }),
    );
    await page.route("**/api/v1/users/me/telegram-link", (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { linked: false } });
      expect(route.request().method()).toBe("POST");
      expect(route.request().headers()["accept-language"]).toBe(language);
      posts++;
      return posts === 1
        ? route.fulfill({ status: 503, json: { code: "telegram_unavailable" } })
        : route.fulfill({ status: 201, json: { url, expiresAt: "2026-12-10T12:00:00Z" } });
    });
    await page.route("**/api/v1/notifications**", (route) => route.fulfill({ json: [] }));
    await page.route("https://t.me/**", (route) =>
      route.fulfill({ contentType: "text/plain", body: "Telegram" }),
    );

    await page.goto(`/notifications?lang=${language}`);
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByText(language === "ru"
      ? "Привязка Telegram пока недоступна."
      : "Telegram linking is currently unavailable.")).toBeVisible();

    await page.getByRole("button", { name: button }).click();
    await expect(page).toHaveURL(url);
    expect(posts).toBe(2);
  });
}
