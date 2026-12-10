import { expect, test, type WebSocketRoute } from "@playwright/test";

const caller = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "teacher@example.test",
  displayName: "Петров Пётр Петрович",
  role: "teacher",
};
const student = {
  id: "9d5c0b9f-7b4d-4c8d-9f48-4e6a6a3052b1",
  fullName: "Иванов Иван Иванович",
  role: "student",
  groupName: "ИУ5-12/4",
};
const threadId = "b89fb572-284e-44af-9499-2b7cc8e7c883";

test("a teacher can find a student by full name and open a confirmed conversation", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
  let events: WebSocketRoute | undefined;
  await page.route("**/api/v1/messenger/events/ticket", route => route.fulfill({ json: { ticket: "a".repeat(64) } }));
  await page.routeWebSocket("**/api/v1/messenger/events", socket => {
    events = socket;
    socket.send("changed");
  });
  let created = false;
  let submissions = 0;
  let receiptReads = 0;
  let sentMessage: { id: string; text: string; sentAt: string; authorId: string } | null = null;
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
  });
  await page.route("**/api/v1/schedule-catalog/teachers", route => route.fulfill({ status: 503 }));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: caller }));
  await page.route("**/api/v1/users/directory?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("query") === "ошибка") {
      return route.fulfill({ status: 503, json: { code: "database_unavailable", message: "Unavailable" } });
    }
    const items = params.get("query") === "Иванов Иван" || params.get("id") === student.id ? [student] : [];
    return route.fulfill({ json: { items } });
  });
  await page.route("**/api/v1/messenger/conversations", (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({ memberIds: [student.id] });
      expect(route.request().headers()["idempotency-key"]).toBe(`direct-${student.id}`);
      submissions += 1;
      return route.fulfill({ status: 202, json: { commandId: "create-command" } });
    }
    return route.fulfill({ json: {
      canStartConversation: true,
      items: created ? [{ id: threadId, memberIds: [student.id, caller.id] }] : [],
    } });
  });
  await page.route("**/api/v1/messenger/commands/create-command", (route) => {
    receiptReads += 1;
    if (receiptReads === 1) return route.fulfill({ status: 404, json: { code: "not_found", message: "Pending" } });
    created = true;
    return route.fulfill({ json: { status: "applied", resourceId: threadId } });
  });
  await page.route(`**/api/v1/messenger/conversations/${threadId}/messages?tail=true`, (route) =>
    route.fulfill({ json: { items: sentMessage ? [sentMessage] : [] } }));
  await page.route(`**/api/v1/messenger/conversations/${threadId}/messages/*`, (route) => {
    sentMessage = {
      id: "message-id", text: route.request().postDataJSON().text,
      sentAt: "2026-12-10T12:00:00Z", authorId: caller.id,
    };
    return route.fulfill({ status: 202, json: { commandId: "send-command" } });
  });
  await page.route("**/api/v1/messenger/commands/send-command", (route) =>
    route.fulfill({ json: { status: "applied", resourceId: sentMessage?.id } }));

  await page.goto("/teacher");
  await page.getByRole("link", { name: "Мессенджер" }).click();
  await page.getByRole("button", { name: "Найти человека" }).click();
  await page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" }).fill("ошибка");
  await expect(page.getByRole("alert").filter({ hasText: "Сервис данных временно недоступен" })).toBeVisible();

  await page.getByRole("button", { name: /Переключить язык интерфейса/ }).click();
  await page.getByRole("searchbox", { name: "Search users by full name" }).fill("Иванов Иван");
  await page.getByRole("button", { name: /Иванов Иван Иванович.*Student/ }).click();
  const profile = page.getByRole("article", { name: student.fullName });
  await expect(profile.getByText(student.groupName, { exact: true })).toBeVisible();
  await profile.getByRole("button", { name: "Open chat" }).click();
  await expect(page.getByRole("heading", { name: student.fullName, level: 2 })).toBeVisible();
  await expect.poll(() => receiptReads).toBe(2);

  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  await composer.fill("Здравствуйте!");
  await composer.press("Enter");
  await expect(page.getByText("Здравствуйте!", { exact: true }).first()).toBeVisible();
  await expect(composer).toHaveValue("");

  await page.reload();
  await expect(page.getByRole("heading", { name: student.fullName, level: 2 })).toBeVisible();
  const composerAfterReload = page.getByRole("textbox", { name: "Message", exact: true });
  await expect(composerAfterReload).toBeVisible();
  await page.getByRole("button", { name: "Switch interface language" }).click();
  await page.getByRole("button", { name: "Найти человека" }).click();
  await page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" }).fill("Иванов Иван");
  await page.getByRole("complementary").getByRole("button", { name: /Иванов Иван Иванович.*Студент/ }).click();
  await profile.getByRole("button", { name: "Написать в чат" }).click();
  await expect(page.getByRole("textbox", { name: "Сообщение", exact: true })).toBeFocused();
  await expect(page.getByText("Здравствуйте!", { exact: true }).first()).toBeVisible();
  await expect.poll(() => Boolean(events)).toBe(true);
  sentMessage = { id: "incoming", text: "Ответ с телефона", sentAt: "2026-12-10T12:01:00Z", authorId: student.id };
  events!.send("changed");
  await expect(page.getByText("Ответ с телефона", { exact: true }).first()).toBeVisible({ timeout: 3000 });
  expect(submissions).toBe(1);
});

test("a timetable-only profile explains chat availability in both languages", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
  const name = "Крылова Анна Петровна";
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access" }));
  });
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: caller }));
  await page.route("**/api/v1/users/directory?**", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/schedule-catalog/teachers", route => route.fulfill({ json: {
    items: [{ id: "catalog-teacher", displayName: name, department: "", officeRoomId: null, disciplines: [] }],
  } }));
  await page.route("**/api/v1/messenger/conversations", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items: [], canStartConversation: true } });
  });

  await page.goto("/messages");
  await page.getByRole("button", { name: "Найти человека" }).click();
  await page.getByRole("searchbox", { name: "Поиск пользователей по ФИО" }).fill("Крылова");
  const row = page.getByRole("button", { name: new RegExp(name) });
  await row.click();
  const profile = page.getByRole("article", { name });
  const action = profile.getByRole("button", { name: "Написать в чат" });
  await expect(action).toBeDisabled();
  await expect(action).toHaveAccessibleDescription(/Для переписки нужен аккаунт на портале/);
  if (isMobile) await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Переключить язык интерфейса" }).click();
  await row.click();
  const englishAction = profile.getByRole("button", { name: "Open chat" });
  await expect(englishAction).toBeDisabled();
  await expect(englishAction).toHaveAccessibleDescription(/Messaging requires a portal account/);
  await expect(profile.getByRole("button", { name: "Schedule" })).toBeEnabled();
});
