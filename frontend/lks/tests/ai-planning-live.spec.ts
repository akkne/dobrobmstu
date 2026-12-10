import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ timezoneId: "UTC" });

test("real portal persists a natural event and selected study blocks", async ({ page, request }) => {
  test.skip(!process.env.LKS_AI_LIVE_URL, "Requires the isolated academic Compose stack");
  const email = `ui-${randomUUID()}@example.test`;
  const password = randomUUID();
  const signup = await request.post("/api/v1/users", { data: { email, password, displayName: "CI Portal" } });
  expect(signup.ok()).toBe(true);
  const login = await request.post("/api/v1/session", { data: { login: email, password } });
  expect(login.ok()).toBe(true);
  const session = await login.json();
  await page.addInitScript(({ access, refresh }) => window.sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access, refresh }),
  ), { access: session.accessToken, refresh: session.refreshToken });

  await page.goto("/planner");
  await page.getByLabel("Описание события").fill("Tomorrow 18:00 to 19:30 gym");
  await page.getByRole("button", { name: "Добавить событие", exact: true }).click();
  await expect(page.getByText("Событие сохранено: CI Gym")).toBeVisible();
  await page.getByRole("link", { name: "Открыть календарь" }).click();
  await expect(page.getByRole("button", { name: /CI Gym/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /CI Gym/ })).toBeVisible();

  await page.goto("/planner");
  await page.getByLabel("Пожелания к плану").fill("120 minutes selected work. Tomorrow 09:00–11:00 busy. At most 90 minutes daily.");
  await page.getByRole("button", { name: "Спланировать с ИИ", exact: true }).click();
  await expect(page.getByRole("region", { name: "Предложенные блоки" })).toBeVisible();
  for (const block of await page.getByRole("checkbox", { name: /CI draft unselected/ }).all()) await block.uncheck();
  await page.getByRole("button", { name: "Подтвердить выбранные блоки" }).click();
  await expect(page.getByText("Сохранённые задачи")).toBeVisible();
  await expect(page.getByText(/CI draft selected/)).toBeVisible();
  await expect(page.getByText(/CI draft unselected/)).toHaveCount(0);
  await page.getByRole("link", { name: "Открыть календарь" }).click();
  await expect(page.getByText("CI draft selected").first()).toBeVisible();
});
