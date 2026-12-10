import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

const id = "6994654a-9b96-4fd8-a79c-860ce9ae7898";
const admin = { id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718", email: "admin@example.test", displayName: "Admin", role: "admin" };
const updatedAt = "2026-12-10T12:00:00Z";
const from = "2026-12-09T12:00:00Z";
const previousFrom = "2026-12-08T12:00:00Z";
const period = { opened: 1, closed: 0, reopened: 0, replied: 0, closedTickets: 0, reopenedAfterClose: 0, meanReplyHours: null, meanResolutionHours: null,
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

test("administrator opens a delivery drill-down and approves a booking", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
    access: "admin-test-access", refresh: "admin-test-refresh",
  })));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: admin }));
  await page.route("**/api/v1/support/staff/**", (route) => route.fulfill({ status: 503 }));
  const booking = {
    id, kind: "booking", roomId: "room-312", lessonId: null, startsAt: "2026-12-11T12:00:00Z",
    endsAt: "2026-12-11T13:00:00Z", status: "pending", revision: 1, reason: null, decidedAt: null,
  };
  await page.route("**/api/v1/admin/scheduling/overview?*", (route) => route.fulfill({ json: {
    pending: booking.status === "pending" ? 1 : 0, oldestAt: from, unknownAge: 0, updatedAt, current: [], previous: [],
  } }));
  await page.route("**/api/v1/admin/scheduling/requests?*", (route) => route.fulfill({ json: {
    items: [{ request: booking, room: "312", createdAt: from }], nextCursor: null, updatedAt,
  } }));
  await page.route(`**/api/v1/admin/scheduling/requests/${id}/occupancy`, (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route(`**/api/v1/requests/${id}`, (route) => route.fulfill({ json: booking }));
  await page.route(`**/api/v1/requests/${id}/decision`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ decision: "approve", revision: 1, reason: "" });
    booking.status = "approved";
    booking.revision++;
    return route.fulfill({ json: booking });
  });
  await page.route("**/api/v1/admin/delivery/overview?*", (route) => route.fulfill({ json: {
    updatedAt, from, previousFrom, pending: 0, oldestDueAt: null, failures: 1, telegram: [], push: [], timing: [],
  } }));
  const seen: string[] = [];
  await page.route("**/api/v1/admin/delivery/issues?*", (route) => {
    const state = new URL(route.request().url()).searchParams.get("state");
    if (state) seen.push(state);
    return route.fulfill({ json: { items: [{ noticeId: id, type: "classStart", state: "expired",
      createdAt: from, dueAt: from, expiresAt: updatedAt, deliveredAt: null, attempts: 2 }],
    nextOffset: null, updatedAt } });
  });

  await page.goto("/admin");
  await page.getByRole("button", { name: "Сбои доставки Telegram 1" }).click();
  await page.getByLabel("Причина").selectOption("expired");
  await expect.poll(() => seen).toContain("expired");
  await expect(page.getByText("Начало занятия · Истёк срок")).toBeVisible();

  await switchLanguage(page, "en");
  await page.getByRole("button", { name: "Bookings and transfers", exact: true }).click();
  await page.getByRole("button", { name: /312 · Booking/ }).click();
  await expect(page.getByText("No overlapping slots.")).toBeVisible();
  await page.getByRole("button", { name: "Approve request" }).click();
  await expect(page.getByText("Decision saved.")).toBeVisible();
});

test("administrator can promote a user from the accounts tab", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
    access: "admin-test-access", refresh: "admin-test-refresh",
  })));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: admin }));
  const member = { id, email: "member@example.test", displayName: "Member", role: "student", disabled: false };
  await page.route("**/api/v1/admin/users?limit=100", (route) => route.fulfill({ json: { items: [member], nextCursor: null } }));
  await page.route(`**/api/v1/admin/users/${id}`, (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ role: "teacher" });
    return route.fulfill({ json: { ...member, role: "teacher" } });
  });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Аккаунты", exact: true }).click();
  const role = page.getByLabel("Роль для member@example.test");
  await expect(role).toHaveValue("student");
  await role.selectOption({ label: "Преподаватель" });
  await expect(role).toHaveValue("teacher");
  await switchLanguage(page, "en");
  await expect(page.getByLabel("Role for member@example.test")).toBeVisible();
});
