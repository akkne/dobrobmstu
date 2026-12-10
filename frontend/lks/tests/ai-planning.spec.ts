import { expect, test } from "@playwright/test";

const event = {
  id: "ce2823b7-ebeb-4455-a974-66ce041862fc",
  title: "Тренировка",
  revision: 1,
  busy: true,
  interval: { kind: "timed", startsAt: "2026-12-10T18:00:00+03:00", endsAt: "2026-12-10T19:30:00+03:00" },
};

test.use({ timezoneId: "UTC" });

test("calendar shows the saved AI event after navigation and reload", async ({ page }) => {
  let saved = false;
  const keys: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-09T12:00:00Z"));
  await page.addInitScript(() => window.sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access: "access", refresh: "refresh" }),
  ));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: {
    id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718", email: "student@example.test", displayName: "Student", role: "student",
  } }));
  await page.route("**/api/v1/groups", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/assistant/planner/events", route => {
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort("failed");
    saved = true;
    return route.fulfill({ json: { status: "created", event } });
  });
  await page.route("**/api/v1/me/calendar?*", route => route.fulfill({ json: {
    sources: { planner: "available", scheduling: "available", directory: "available" },
    items: saved ? [{ kind: "personalEvent", sourceId: event.id, title: event.title,
      startsAt: event.interval.startsAt, endsAt: event.interval.endsAt, interval: event.interval,
    }] : [],
  } }));

  await page.goto("/planner");
  await page.getByLabel("Описание события").fill("Завтра с 18:00 до 19:30 тренировка");
  await page.getByRole("button", { name: "Добавить событие", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Network request failed|сервис/i })).toBeVisible();
  await page.getByRole("button", { name: "Добавить событие", exact: true }).click();
  await expect(page.getByText("Событие сохранено: Тренировка")).toBeVisible();
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await page.getByRole("link", { name: "Открыть календарь" }).click();
  await expect(page.getByRole("button", { name: /Тренировка/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Тренировка/ })).toBeVisible();
});
