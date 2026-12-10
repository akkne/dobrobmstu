import { expect, test } from "@playwright/test";

test.use({ timezoneId: "UTC" });

const user = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "teacher@example.test",
  displayName: "Преподаватель",
  role: "teacher",
};
const conferenceId = "d23fb3bd-2cac-82e4-9564-4a5955d33dd3";

test("teacher signs in to their own calendar, publishes materials and starts a conference", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
  await page.route("**/api/v1/session", route =>
    route.fulfill({ json: { user, accessToken: "test-access", refreshToken: "test-refresh" } }));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: user }));
  await page.route("**/api/v1/messenger/conversations", route =>
    route.fulfill({ json: { items: [], canStartConversation: true } }));
  await page.route("**/api/v1/portal-activity", route => route.fulfill({ status: 204 }));
  const studentCalls: string[] = [];
  await page.route("**/api/v1/{groups,me}/**", route => {
    studentCalls.push(route.request().url());
    return route.fulfill({ status: 403, json: { code: "forbidden" } });
  });
  await page.route("**/api/v1/groups", route => {
    studentCalls.push(route.request().url());
    return route.fulfill({ json: [] });
  });

  const expected = { topic: "Графы", description: "Деревья и пути", homework: "Задачи 2–5", revision: 1 };
  let saved = false;
  await page.route("**/api/v1/planner/teaching/calendar?*", route => {
    const from = new URL(route.request().url()).searchParams.get("from");
    const items = from === "2026-12-07T00:00:00.000Z" || from === "2026-12-10T00:00:00.000Z" ? [{
      id: "class-1", title: "Дискретная математика", startsAt: "2026-12-10T10:00:00Z", endsAt: "2026-12-10T11:00:00Z",
      room: "302", conferenceId, groups: [{ id: "group-a", name: "ИУ7-31Б" }],
      materials: saved ? expected : { topic: null, description: null, homework: null, revision: 0 },
    }] : [];
    return route.fulfill({ json: { items } });
  });
  await page.route("**/api/v1/planner/teaching/lessons/class-1/materials", route => {
    expect(route.request().method()).toBe("PUT");
    expect(route.request().postDataJSON()).toEqual({ ...expected, revision: 0 });
    saved = true;
    return route.fulfill({ json: expected });
  });
  let conferenceRequests = 0;
  await page.route(`**/api/v1/live-rooms/${conferenceId}`, route => {
    expect(route.request().method()).toBe("PUT");
    expect(route.request().postDataJSON()).toEqual({ title: "Дискретная математика" });
    conferenceRequests++;
    return conferenceRequests === 1
      ? route.fulfill({ status: 503, json: { code: "database_unavailable", message: "Unavailable" } })
      : route.fulfill({ status: 201, json: { id: conferenceId, state: "live" } });
  });
  await page.route(`**/live/join/${conferenceId}?*`, route => route.fulfill({ contentType: "text/html", body: "<h1>Conference</h1>" }));

  await page.goto("/auth#" + new URLSearchParams({ returnTo: "/settings" }));
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Пароль").fill("teacher-test-password");
  await page.locator("form").getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/teacher$/);
  await expect(page.getByRole("heading", { name: "Мои занятия" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Другие разделы" })).toHaveCount(0);
  await page.goto("/lead");
  await expect(page).toHaveURL(/\/teacher$/);

  const card = page.getByRole("article", { name: "Дискретная математика" });
  await expect(card.getByText("ИУ7-31Б")).toBeVisible();
  await page.getByRole("button", { name: "День", exact: true }).click();
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Следующий день" }).click();
  await expect(page.getByText("На выбранные даты занятий нет.")).toBeVisible();
  await page.getByRole("button", { name: "Сегодня", exact: true }).click();
  await card.getByText("Добавить материалы занятия").click();
  await card.getByLabel("Тема занятия").fill(expected.topic);
  await card.getByLabel("Описание занятия").fill(expected.description);
  await card.getByLabel("Домашнее задание").fill(expected.homework);
  await card.getByRole("button", { name: "Сохранить" }).click();
  await expect(card.getByRole("status")).toHaveText("Материалы сохранены");

  await page.reload();
  await card.getByText("Редактировать материалы занятия").click();
  await expect(card.getByLabel("Домашнее задание")).toHaveValue(expected.homework);
  await card.getByRole("button", { name: "Создать конференцию" }).click();
  await expect(card.getByRole("alert")).toHaveText("Не удалось создать конференцию.");
  await page.getByRole("button", { name: "Переключить язык интерфейса" }).click();
  await expect(page.getByRole("heading", { name: "My classes" })).toBeVisible();
  await expect(card.getByRole("alert")).toHaveText("Could not create the conference.");
  await expect(card.getByLabel("Homework")).toHaveValue(expected.homework);
  await expect(card.getByLabel("Class topic")).toHaveValue(expected.topic);
  await expect(card.getByLabel("Class description")).toHaveValue(expected.description);
  await card.getByRole("button", { name: "Create conference" }).click();
  await expect(page).toHaveURL(`/live/join/${conferenceId}?from=teacher&lang=en`);
  expect(conferenceRequests).toBe(2);
  expect(studentCalls).toEqual([]);
});
