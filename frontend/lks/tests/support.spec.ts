import { expect, test } from "@playwright/test";

const account = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "student@example.test",
  displayName: "Student",
  role: "student",
};

test("requests AI guidance, translates the decision UI, and applies both decisions", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
    access: "support-test-access", refresh: "support-test-refresh",
  })));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [] } }));

  const advice = {
    textRu: "Служба эксплуатации проверит проектор.",
    textEn: "Facilities will inspect the projector.",
    documentId: "facilities-classroom-equipment", documentVersion: "1",
    titleRu: "Оборудование аудитории", titleEn: "Classroom equipment",
  };
  type Item = {
    id: string; createdAt: string; decidedAt: string | null;
    service: string; description: string; location: string;
    status: string; advice: typeof advice | null;
  };
  const items: Item[] = [];
  let releaseAdvice = false;
  let failCreation = true;
  let firstKey: string | undefined;
  await page.route("**/api/v1/support/tickets", async (route) => {
    if (route.request().method() === "GET") {
      if (releaseAdvice) items.filter((item) => item.status === "awaiting_ai").forEach((item) => {
        item.status = "ai_answered";
        item.advice = advice;
      });
      return route.fulfill({ json: { items: items.filter((item) => item.status !== "withdrawn"), nextCursor: null } });
    }
    const key = route.request().headers()["idempotency-key"];
    expect(key).toMatch(/^[a-f0-9-]{36}$/);
    if (failCreation) {
      firstKey = key;
      failCreation = false;
      return route.fulfill({ status: 503, json: { code: "support_unavailable", message: "Unavailable" } });
    }
    if (!items.length) expect(key).toBe(firstKey);
    const input = route.request().postDataJSON() as Pick<Item, "location" | "description" | "service">;
    expect(input.service).toBe("facilities");
    const item: Item = {
      ...input, id: `15ae97d1-80aa-4102-92e1-4a2d0b57000${items.length + 1}`,
      status: "awaiting_ai", advice: null, createdAt: "2026-12-10T12:00:00Z", decidedAt: null,
    };
    items.unshift(item);
    return route.fulfill({ status: 202, json: item });
  });
  await page.route("**/api/v1/support/tickets/*/decision", (route) => {
    const item = items.find((ticket) => route.request().url().includes(ticket.id));
    if (!item) throw new Error("Missing ticket for decision");
    item.status = route.request().postDataJSON().decision === "keep" ? "kept" : "withdrawn";
    item.decidedAt = "2026-12-10T12:01:00Z";
    return route.fulfill({ json: item });
  });

  await page.goto("/tickets");
  await page.getByLabel("Служба университета").selectOption("facilities");
  await page.getByLabel("Местоположение / аудитория").fill("Главный корпус, 322к");
  await page.getByLabel("Что нужно сделать").fill("Не включается проектор");
  await page.getByRole("button", { name: "Предпросмотр черновика", exact: true }).click();
  await page.getByRole("button", { name: "Получить ответ AI" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Сервис обращений временно недоступен" })).toBeVisible();
  await page.getByRole("button", { name: "Переключить язык" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Support is temporarily unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "Get an AI reply" }).click();
  await expect(page.getByText("AI is preparing a reply…")).toBeVisible();

  releaseAdvice = true;
  await expect(page.getByRole("heading", { name: "AI reply" })).toBeVisible();
  await expect(page.getByText("Facilities will inspect the projector.")).toBeVisible();
  await expect(page.getByText(/Source · Classroom equipment/)).toBeVisible();
  await page.getByRole("button", { name: "Switch interface language" }).click();
  await expect(page.getByRole("heading", { name: "Ответ от AI" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Отозвать обращение" })).toBeVisible();
  await page.getByRole("button", { name: "Оставить обращение" }).click();
  await expect(page.getByText("Зарегистрировано", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Зарегистрировано", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Переключить язык" }).click();
  await page.getByLabel("University service").selectOption("facilities");
  await page.getByLabel("Building / room").fill("Room 425");
  await page.getByLabel("Issue description").fill("Second projector issue");
  await page.getByRole("button", { name: "Preview draft", exact: true }).click();
  await page.getByRole("button", { name: "Get an AI reply" }).click();
  await expect(page.getByRole("button", { name: "Keep request" })).toBeVisible();
  await page.getByRole("button", { name: "Withdraw request" }).click();
  await expect(page.getByText("Your request was withdrawn.")).toBeVisible();
  await expect(page.getByText("Second projector issue")).toHaveCount(0);
});
