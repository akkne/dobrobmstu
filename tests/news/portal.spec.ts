import { expect, test } from "../../frontend/node_modules/@playwright/test";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const fixtures = resolve(root, "backend/news/tests/integration/Fixtures");
const origin = process.env.NEWS_BROWSER_ORIGIN ?? "http://localhost:8008";
const email = process.env.NEWS_TEST_ADMIN_EMAIL;
const password = process.env.NEWS_TEST_ADMIN_PASSWORD;

test("landing, archive and theme are responsive in both languages", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  expect((await page.goto("/landing"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Вся учёба. В одном месте." })).toBeVisible();
  await page.getByRole("link", { name: "Студентам", exact: true }).click();
  await expect(page).toHaveURL(/\/landing#students$/);
  await expect(page.getByRole("heading", { name: "Планируйте учебный день" })).toBeInViewport();
  await page.getByRole("button", { name: /Switch to English/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Switch color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { name: "Your university. In one place." })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("link", { name: "All news", exact: false }).first().click();
  await expect(page.getByRole("heading", { name: "All news" })).toBeVisible();
  expect(errors).toEqual([]);
  await expect(page.locator("nextjs-portal")).toHaveCount(0);
});

test("404 uses a standalone screen in both languages", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Перейти к содержимому" })).toBeFocused();

  for (const [locale, title] of [
    ["ru", "404 · Страница не найдена"],
    ["en", "404 · Page not found"],
  ]) {
    if (locale === "en") {
      await page.goto("/");
      await page.getByRole("button", { name: /Switch to English/ }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.setViewportSize({ width: 390, height: 860 });
    }

    for (const path of ["/missing-portal-route", "/news/missing-publication"]) {
      expect((await page.goto(path))?.status()).toBe(404);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("main").getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.locator("header, footer, nav")).toHaveCount(0);
      await expect(page.getByRole("link")).toHaveCount(0);
      await expect(page.getByRole("button")).toHaveCount(0);
    }
  }
});

test("real SSO admin edits, uploads, resolves a conflict, publishes and unpublishes", async ({ browser, page }) => {
  test.skip(!email || !password, "Set test credentials for an isolated SSO instance.");
  await page.goto("/admin/news");
  await expect(page.getByText("Войдите, чтобы управлять новостями.")).toBeVisible();
  await page.getByRole("link", { name: "Войти", exact: true }).click();
  await page.getByLabel("Электронная почта").fill(email!);
  await page.getByLabel("Пароль").fill(password!);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/news/);
  await page.getByRole("button", { name: "Создать новость" }).click();

  const title = "Проверка редактора " + crypto.randomUUID();
  await page.getByRole("textbox", { name: "Заголовок", exact: true }).fill(title);
  const visual = page.getByRole("textbox", { name: "Текст публикации" });
  await visual.fill("Результаты практики");
  await visual.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Полужирный" }).click();
  await page.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(page.getByLabel("Текст публикации")).toHaveValue("**Результаты практики**");
  await page.getByRole("button", { name: "Визуальный редактор" }).click();
  await expect(page.locator(".tiptap strong")).toHaveText("Результаты практики");

  const createdResponse = page.waitForResponse(response =>
    response.request().method() === "POST" && response.url().endsWith("/api/v1/admin/news"));
  await page.getByRole("button", { name: "Сохранить черновик" }).click();
  const created = await (await createdResponse).json();
  const itemUrl = "/api/v1/admin/news/" + created.id;
  const publicUrl = "/api/v1/news/" + created.id;
  const anonymous = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 860 } });
  try {
    const visitor = await anonymous.newPage();
    expect((await anonymous.request.get(publicUrl)).status()).toBe(404);
    await page.locator('input[type="file"]').setInputFiles([resolve(fixtures, "cover.png"), resolve(fixtures, "brief.pdf"), resolve(__dirname, "seek.webm")]);
    await expect(page.getByText("Загружено", { exact: true })).toHaveCount(3, { timeout: 25_000 });
    const cover = page.locator(".attachments li").filter({ hasText: "cover.png" });
    await cover.getByLabel("Alt-текст или описание").fill("Тестовая обложка");
    await cover.getByRole("button", { name: "Назначить обложкой" }).click();
    await page.getByRole("button", { name: "Сохранить порядок и описания" }).click();
    await expect(page.getByRole("button", { name: "Сохранить порядок и описания" })).toHaveCount(0);
    const video = page.locator(".attachments li").filter({ hasText: "seek.webm" });
    await video.getByRole("button", { name: "Вставить в текст" }).click();
    await page.getByRole("button", { name: "Предпросмотр", exact: true }).click();
    await expect(page.locator(".editor-preview video")).toBeVisible();

    const current = await (await page.request.get(itemUrl)).json();
    const concurrent = await page.request.patch(itemUrl, {
      headers: { Origin: origin }, data: { revision: current.revision, title: title + " · сервер" },
    });
    expect(concurrent.status()).toBe(200);
    await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
    await expect(page.getByText("Другой редактор изменил публикацию.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Перечитать", exact: true }).click();
    await expect(page.getByRole("region", { name: "Версия на сервере" })).toContainText(title + " · сервер");
    await page.getByRole("button", { name: "Продолжить с моим текстом" }).click();
    await expect(page.getByRole("textbox", { name: "Заголовок", exact: true })).toHaveValue(title);
    await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
    await expect(page.getByText("Публикация открыта читателям.")).toBeVisible();

    await visitor.goto("/");
    await expect(visitor.getByRole("heading", { name: title })).toBeVisible();
    await visitor.getByRole("heading", { name: title }).click();
    await expect(visitor.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(visitor.getByAltText("Тестовая обложка")).toBeVisible();
    await expect(visitor.getByRole("link", { name: /brief\.pdf/ })).toBeVisible();
    await expect.poll(() => visitor.locator("video").evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThan(0);
    const seekedTime = await visitor.locator("video").evaluate(async (video: HTMLVideoElement) => {
      const seeked = new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Video did not seek")), 3000);
        video.addEventListener("seeked", () => { clearTimeout(timeout); resolve(); }, { once: true });
      });
      video.currentTime = video.duration / 2;
      await seeked;
      return video.currentTime;
    });
    expect(seekedTime).toBeGreaterThan(0);
    const assetUrl = await visitor.locator("video").getAttribute("src");
    expect(assetUrl).toMatch(/^\/api\/v1\/news\//);
    const range = await anonymous.request.get(assetUrl!, { headers: { Range: "bytes=10-39" } });
    expect(range.status()).toBe(206);
    expect(range.headers()["content-range"]).toMatch(/^bytes 10-39\//);
    expect((await range.body()).length).toBe(30);

    await page.getByRole("button", { name: "Снять с публикации", exact: true }).click();
    await expect(page.getByText("Публикация снята.")).toBeVisible();
    expect((await anonymous.request.get(assetUrl!)).status()).toBe(404);
    await visitor.goto("/");
    await expect(visitor.getByRole("heading", { name: title })).toHaveCount(0);
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    expect((await page.request.get(itemUrl)).status()).toBe(401);
    await page.getByRole("button", { name: /Switch to English/ }).click();
    await page.goto("/admin/news");
    await expect(page.getByText("Sign in to manage news.")).toBeVisible();
  } finally {
    await anonymous.close();
  }
});
