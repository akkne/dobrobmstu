import { expect, test } from "@playwright/test";

const teacher = {
  id: "cc01b835-f5e2-418f-84bc-ef41f36ae101",
  displayName: "Анна Миронова",
  role: "teacher",
};

const student = {
  userId: "19a21576-2681-42ae-b52c-9bbc6dad509c",
  displayName: "Лев Петров",
  role: "listener",
  presence: "online",
  audio: "connected",
};

const roomId = "cd139300-35d6-4f71-9998-48ad74857e5d";

test("theme toggle persists across reload and Telemost call panels fit desktop and mobile without overflow", async ({
  page,
}) => {
  const activeRoom = {
    id: roomId,
    title: "Введение в оптику",
    state: "live",
    host: { id: teacher.id, displayName: teacher.displayName },
  };
  const message = {
    id: "ba35d50f-a243-4c43-b2a6-000000000001",
    roomId,
    clientMessageId: "614c28a4-b85e-40be-b215-000000000001",
    seq: 1,
    author: { userId: student.userId, displayName: student.displayName },
    text: "Почему луч отклоняется?",
    sentAt: "2026-12-10T10:05:00Z",
  };

  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/users/me")) return route.fulfill({ json: teacher });
    if (path.endsWith("/live-rooms"))
      return route.fulfill({ json: { items: [activeRoom], nextCursor: null } });
    if (path.endsWith(roomId)) return route.fulfill({ json: activeRoom });
    if (path.endsWith("/presence"))
      return route.fulfill({ json: { expiresAt: "2099-01-01T10:00:00Z" } });
    if (path.endsWith("/participants"))
      return route.fulfill({
        json: {
          count: 2,
          items: [
            {
              userId: teacher.id,
              displayName: teacher.displayName,
              role: "host",
              presence: "online",
              audio: "connected",
            },
            student,
          ],
        },
      });
    if (path.endsWith("/chat/messages"))
      return route.fulfill({ json: { items: [message], hasMore: false } });
    return route.fulfill({ status: 404, json: { code: "not_found" } });
  });

  await page.goto("/");
  const themeBtn = page.getByRole("button", {
    name: "Переключить тему оформления",
  });
  await expect(themeBtn).toHaveAttribute("aria-pressed", "false");
  await themeBtn.click();
  await expect(themeBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(themeBtn).toHaveAttribute("aria-pressed", "true");

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "Вернуться в лекцию" }).click();
  await expect(
    page.getByRole("heading", { name: "Введение в оптику", level: 1 }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Участники (2)" }).click();
  await expect(page.getByRole("list").getByText(student.displayName)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  const navInert = await page
    .locator("nav")
    .evaluate((el) => el.hasAttribute("inert"));
  if (navInert) {
    await page.getByRole("button", { name: "Назад", exact: true }).click();
  }
  await page.getByRole("button", { name: /^Чат/ }).click();
  await expect(page.getByText(message.text)).toBeVisible();

  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chat", level: 2 }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
