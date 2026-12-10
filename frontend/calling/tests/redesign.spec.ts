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

test("room controls, permission errors and side panels stay usable in RU and EN", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Test camera permission denied", "NotAllowedError");
    };
  });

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

  await expect(page.getByRole("button", { name: "Включить микрофон" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Показать экран" })).toBeVisible();
  await page.getByRole("button", { name: "Включить камеру" }).click();
  await expect(page.getByRole("region", { name: "Камера", exact: true }).getByRole("alert"))
    .toContainText("Проверьте разрешение");

  await expect(page.getByRole("list", { name: "Слушатели на сцене" })
    .getByText(student.displayName)).toBeVisible();
  const invite = page.getByRole("button", { name: "Пригласить", exact: true });
  const participants = page.getByRole("button", { name: "Участники (2)" });
  await invite.click();
  await expect(page.getByRole("complementary", { name: "Пригласить" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  const close = page.getByRole("button", { name: "Назад", exact: true });
  await expect(close).toBeFocused();
  await close.press("Escape");
  await expect(invite).toBeFocused();
  await participants.click();
  const roster = page.getByRole("complementary", { name: "Участники" });
  await expect(roster.getByRole("list").getByText(student.displayName)).toBeVisible();
  await close.click();
  await expect(participants).toBeFocused();

  await page.getByRole("button", { name: /^Чат/ }).click();
  await expect(page.getByText(message.text)).toBeVisible();
  await page.getByRole("textbox").fill("Следующий вопрос");

  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chat", level: 2 }),
  ).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveValue("Следующий вопрос");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Turn on camera" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Camera", exact: true }).getByRole("alert"))
    .toContainText("Check camera permissions");

  // Keep the host previews available while the media server is connecting.
  await page.route("**/video/*/connections/*", (route) => {
    if (route.request().method() === "DELETE") return route.fulfill({ status: 204 });
  });
  await page.evaluate(() => {
    function preview(): Promise<MediaStream> {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d")?.fillRect(0, 0, canvas.width, canvas.height);
      return Promise.resolve(canvas.captureStream());
    }
    navigator.mediaDevices.getUserMedia = preview;
    navigator.mediaDevices.getDisplayMedia = preview;
  });
  const camera = page.getByLabel("Camera preview", { exact: true });
  const screen = page.getByLabel("Screen preview", { exact: true });
  await page.getByRole("button", { name: "Turn on camera" }).click();
  await expect(camera).toBeVisible();
  const cameraOnly = await camera.boundingBox();
  await page.getByRole("button", { name: "Share screen", exact: true }).click();
  await expect(screen).toBeVisible();
  await expect(page.getByRole("button", { name: "Tiles" })).toHaveAttribute("aria-pressed", "true");
  const expand = page.getByRole("button", { name: "Expand screen share to fill window" });
  await expand.click();
  const expanded = page.getByRole("dialog", { name: "Screen sharing" });
  await expect(expanded).toBeVisible();
  expect(await expanded.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect.poll(() => expanded.locator("video").evaluate(video => video instanceof HTMLVideoElement ? video.videoWidth : 0)).toBeGreaterThan(0);
  await expanded.getByRole("button", { name: "Collapse screen share" }).click();
  await expect(expand).toBeFocused();
  const cameraTile = await camera.boundingBox();
  const screenTile = await screen.boundingBox();
  if (!cameraTile || !screenTile) throw new Error("Missing video tiles");
  const sideBySide = cameraTile.x >= screenTile.x + screenTile.width;
  const stacked = cameraTile.y >= screenTile.y + screenTile.height;
  expect(sideBySide || stacked).toBe(true);
  await page.getByRole("button", { name: "Focus on screen" }).click();
  expect((await screen.boundingBox())?.width).toBe(cameraOnly?.width);
  expect((await camera.boundingBox())?.width).toBeLessThan((cameraOnly?.width ?? 0) / 2);
  await page.getByRole("button", { name: "RU", exact: true }).click();
  await expect(page.getByRole("button", { name: "Экран крупно" })).toHaveAttribute("aria-pressed", "true");
  const expandRu = page.getByRole("button", { name: "Развернуть демонстрацию на всё окно" });
  await expandRu.click();
  await expect(page.getByRole("button", { name: "Свернуть демонстрацию" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(expandRu).toBeFocused();
  await page.getByRole("button", { name: "Остановить показ экрана" }).click();
  await expect(expandRu).toHaveCount(0);
  await expect(page.getByLabel("Предпросмотр экрана", { exact: true })).toBeHidden();
  const cameraRu = page.getByLabel("Предпросмотр камеры", { exact: true });
  await expect(cameraRu).toBeVisible();
  expect((await cameraRu.boundingBox())?.width).toBe(cameraOnly?.width);
});
