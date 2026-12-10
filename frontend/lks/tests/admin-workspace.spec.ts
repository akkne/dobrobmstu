import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

const id = "6994654a-9b96-4fd8-a79c-860ce9ae7898";
const admin = { id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718", email: "admin@example.test", displayName: "Admin", role: "admin" };
const updatedAt = "2026-12-10T12:00:00Z";
const from = "2026-12-09T12:00:00Z";
const previousFrom = "2026-12-08T12:00:00Z";
const period = { opened: 1, closed: 0, reopened: 0, replied: 0, meanReplyHours: null, meanResolutionHours: null,
  aiKept: 1, aiWithdrawn: 0, aiAnswered: 1, aiUnavailable: 0 };

test("administrator filters a queue, assigns a ticket and replies in RU and EN", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
    access: "admin-test-access", refresh: "admin-test-refresh",
  })));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: admin }));
  await page.route("**/api/v1/admin/scheduling/overview?*", (route) =>
    route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Unavailable" } }));
  const ticket = {
    id, service: "facilities", location: "Room 312", description: "Projector is offline.", contactEmail: null,
    status: "new", priority: "urgent", topic: "Проектор", building: null, assigneeId: null as string | null,
    relatedTicketId: null, revision: 3, openedAt: from, replyDueAt: from, resolutionDueAt: updatedAt,
    firstReplyAt: null as string | null, closedAt: null, reopenCount: 0,
  };
  await page.route("**/api/v1/support/staff/overview?*", (route) => route.fulfill({ json: {
    updatedAt, from, previousFrom, open: 1, unassigned: ticket.assigneeId ? 0 : 1, awaitingReply: 1,
    overdue: ticket.firstReplyAt ? 0 : 1, access: 0, waitingForAi: 0, current: period, previous: period,
    openByService: { facilities: 1 },
  } }));
  const visited: string[] = [];
  await page.route("**/api/v1/support/staff/work?*", (route) => {
    const view = new URL(route.request().url()).searchParams.get("view") ?? "";
    visited.push(view);
    return route.fulfill({ json: { items: [ticket], total: 1, nextOffset: null, updatedAt } });
  });
  const history: { revision: number; action: string; actorId: string; text?: string | null; value: null; createdAt: string }[] = [];
  await page.route(`**/api/v1/support/staff/work/${id}`, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.revision).toBe(ticket.revision);
      expect(route.request().headers()["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
      if (body.action === "assign") ticket.assigneeId = body.assigneeId;
      if (body.action === "reply") ticket.firstReplyAt = updatedAt;
      ticket.status = "in_progress";
      ticket.revision++;
      history.push({ revision: ticket.revision, action: body.action, actorId: admin.id, text: body.text ?? null, value: null, createdAt: updatedAt });
    }
    return route.fulfill({ json: { ticket, history, beforeRevision: null } });
  });

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Панель администратора" })).toBeVisible();
  await expect(page.getByText("Источник временно недоступен.")).toBeVisible();
  await page.getByRole("button", { name: "Просроченные 1" }).click();
  await expect.poll(() => visited.includes("overdue")).toBe(true);
  await page.getByRole("button", { name: /Проектор/ }).click();
  await page.getByRole("button", { name: "Взять в работу" }).click();
  await expect(page.getByText("Исполнитель изменён")).toBeVisible();

  await switchLanguage(page, "en");
  await expect(page.getByRole("heading", { name: "Support request details" })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Facilities has scheduled an inspection.");
  await page.getByRole("button", { name: "Reply to requester" }).click();
  await expect(page.getByText("Facilities has scheduled an inspection.")).toBeVisible();
  await expect(page.getByText("Change saved.")).toBeVisible();
});
