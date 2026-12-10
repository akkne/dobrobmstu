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

const removedStudent = {
  userId: "29a21576-2681-42ae-b52c-9bbc6dad509d",
  displayName: "Константин ОченьДлиннаяФамилия",
  removedAt: "2026-12-10T10:02:00Z",
};

const roomId = "cd139300-35d6-4f71-9998-48ad74857e5d";

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 740 },
  { name: "mobile-375", width: 375, height: 667 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "landscape-844x390", width: 844, height: 390 },
  { name: "desktop-1280", width: 1280, height: 720 },
] as const;

test.describe("Calling Responsive Layout Verification", () => {
  test("entry, calls, room drawer/roster/chat, and notifications fit all viewports without overflow", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    const activeRoom = {
      id: roomId,
      title: "Оптика и квантовые вычисления: длинное название лекции",
      state: "live",
      host: { id: teacher.id, displayName: teacher.displayName },
    };

    const longNotification = {
      id: "00000000-0000-4000-8000-000000000099",
      dueAt: "2026-12-10T10:00:00Z",
      readAt: null,
      text: "Приглашение: https://portal.example.test/live/join/cd139300-35d6-4f71-9998-48ad74857e5d#invite=averylongunbreakabletokenwithoutanybreaks0123456789abcdef",
    };

    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/users/me")) return route.fulfill({ json: teacher });
      if (path.endsWith("/users/me/telegram-link"))
        return route.fulfill({ json: { linked: false } });
      if (path.endsWith("/notifications"))
        return route.fulfill({ json: [longNotification] });
      if (path.endsWith("/notifications/preferences")) {
        return route.fulfill({
          json: {
            revision: 0,
            types: Object.fromEntries(
              ["classStart", "scheduleChange", "grades", "event", "deadline", "digest"].map(
                (key) => [key, { enabled: true, leadMinutes: 60 }],
              ),
            ),
          },
        });
      }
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
      if (path.endsWith("/removals"))
        return route.fulfill({ json: { items: [removedStudent] } });
      if (path.endsWith("/chat/messages"))
        return route.fulfill({
          json: {
            items: [
              {
                id: "ba35d50f-a243-4c43-b2a6-000000000001",
                roomId,
                clientMessageId: "614c28a4-b85e-40be-b215-000000000001",
                seq: 1,
                author: { userId: student.userId, displayName: student.displayName },
                text: "Проверяем перенос длинного слова: superlongunbreakabletoken1234567890",
                sentAt: "2026-12-10T10:05:00Z",
              },
            ],
            hasMore: false,
          },
        });
      return route.fulfill({ status: 404, json: { code: "not_found" } });
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Entry & Calls pages (RU + EN)
      for (const route of ["/", "/calls"] as const) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflow, `Overflow on ${route} at ${vp.name}`).toBe(false);
      }

      // 2. Notifications page with unbreakable URL token
      await page.goto("/notifications");
      await expect(page.getByRole("heading", { name: "Уведомления", exact: true })).toBeVisible();
      await expect(page.getByText(/averylongunbreakabletoken/)).toBeVisible();
      const notifOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(notifOverflow, `Overflow on /notifications at ${vp.name}`).toBe(false);

      // 3. Live room: participants (with removed user restore button) + chat composer + TopBar clickability
      await page.goto(`/live/join/${roomId}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const roomOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(roomOverflow, `Room overflow at ${vp.name}`).toBe(false);

      // Open Participants & expand Removed list
      await page.getByRole("button", { name: "Участники (2)" }).click();
      const roster = page.getByRole("complementary", { name: "Участники" });
      await expect(roster).toBeVisible();
      await roster.getByRole("button", { name: "Отключённые" }).click();
      const restoreBtn = roster.getByRole("button", { name: "Скопировать ссылку для возврата" });
      await expect(restoreBtn).toBeVisible();
      const btnBox = await restoreBtn.boundingBox();
      expect(btnBox).not.toBeNull();
      expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(vp.width + 1);
      await page.getByRole("button", { name: "Назад", exact: true }).click();

      // Open Chat, verify composer fits, and switch language from TopBar while drawer is open
      await page.getByRole("button", { name: /^Чат/ }).click();
      const chatBox = page.getByRole("textbox");
      await expect(chatBox).toBeVisible();
      const chatInputBox = await chatBox.boundingBox();
      expect(chatInputBox!.width, `Chat textarea crushed at ${vp.name}`).toBeGreaterThanOrEqual(120);
      expect(chatInputBox!.y + chatInputBox!.height).toBeLessThanOrEqual(vp.height + 1);

      await page.getByRole("button", { name: "EN", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Chat", level: 2 })).toBeVisible();
      const drawerOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(drawerOverflow, `Room EN drawer overflow at ${vp.name}`).toBe(false);

      await page.getByRole("button", { name: "RU", exact: true }).click();
      await page.getByRole("button", { name: "Назад", exact: true }).click();
    }

    expect(errors).toEqual([]);
  });
});
