import { expect, test } from "@playwright/test";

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

test("a teacher can find a student by full name and open a confirmed conversation", async ({ page }) => {
  let created = false;
  let submissions = 0;
  let receiptReads = 0;
  let sentMessage: { id: string; text: string; sentAt: string; authorId: string } | null = null;
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
  });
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
  await page.getByRole("button", { name: "Новый диалог" }).click();
  let dialog = page.getByRole("dialog", { name: "Новый диалог" });
  await dialog.getByLabel("Поиск по ФИО").fill("ошибка");
  await expect(dialog.getByRole("alert")).toHaveText("Сервис данных временно недоступен.");
  await dialog.getByLabel("Поиск по ФИО").fill("Иванов Иван");
  await expect(dialog.getByRole("button", { name: /Иванов Иван Иванович.*Студент.*ИУ5-12\/4/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Закрыть" }).click();

  await page.getByRole("button", { name: /Переключить язык интерфейса/ }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  dialog = page.getByRole("dialog", { name: "New conversation" });
  await dialog.getByLabel("Search by full name").fill("Иванов Иван");
  await dialog.getByRole("button", { name: /Иванов Иван Иванович.*Student.*ИУ5-12\/4/ }).click();
  await expect(page.getByRole("heading", { name: student.fullName })).toBeVisible();
  expect(receiptReads).toBe(2);

  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  await composer.fill("Здравствуйте!");
  await composer.press("Enter");
  await expect(page.getByText("Здравствуйте!", { exact: true }).first()).toBeVisible();
  await expect(composer).toHaveValue("");

  await page.reload();
  await expect(page.getByRole("heading", { name: student.fullName })).toBeVisible();
  await page.getByRole("button", { name: "New conversation" }).click();
  await dialog.getByLabel("Search by full name").fill("Иванов Иван");
  await dialog.getByRole("button", { name: /Иванов Иван Иванович.*Student/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(submissions).toBe(1);
});
