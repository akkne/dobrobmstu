import { expect, test } from "@playwright/test";
import { switchLanguage, switchTheme } from "./helpers";

const ALL_STATIC_ROUTES = [
  "/",
  "/calendar",
  "/study",
  "/curriculum",
  "/grades",
  "/ai",
  "/messages",
  "/university",
  "/news",
  "/planner",
  "/lead",
  "/room/637k",
  "/rooms",
  "/navigation",
  "/requests",
  "/tickets",
  "/search",
  "/profile",
  "/settings",
  "/auth",
  "/admin",
] as const;

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 740 },
  { name: "mobile-375", width: 375, height: 667 },
  { name: "tablet-640", width: 640, height: 800 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

test.describe("LKS Responsive Layout Verification", () => {
  test("all 21 routes fit viewports 360..1440 without horizontal overflow in RU and EN", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await switchLanguage(page, "ru");

      for (const route of ALL_STATIC_ROUTES) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        const overflowRu = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflowRu, `RU horizontal overflow on ${route} at ${vp.name}`).toBe(false);
      }
    }

    // Spot-check all routes in EN and Dark theme on narrowest mobile (360) and tablet (640)
    for (const vp of [VIEWPORTS[0], VIEWPORTS[2], VIEWPORTS[3]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await switchLanguage(page, "en");
      await switchTheme(page, "dark");

      for (const route of ALL_STATIC_ROUTES) {
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        const overflowEn = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflowEn, `EN dark horizontal overflow on ${route} at ${vp.name}`).toBe(false);
      }
    }

    expect(errors).toEqual([]);
  });

  test("FloatingDock and TopHeader stay inside viewport across 360, 640, 768, 1440", async ({
    page,
  }) => {
    for (const lang of ["ru", "en"] as const) {
      await page.goto("/");
      await switchLanguage(page, lang);

      for (const vp of [
        { width: 360, height: 740 },
        { width: 640, height: 800 },
        { width: 768, height: 1024 },
        { width: 1440, height: 900 },
      ]) {
        await page.setViewportSize(vp);

        const nav = page.getByRole("navigation", { name: /Основная навигация|Main navigation/ });
        await expect(nav).toBeVisible();
        const navBox = await nav.boundingBox();
        expect(navBox).not.toBeNull();
        expect(navBox!.x, `Dock left clipped in ${lang} at ${vp.width}`).toBeGreaterThanOrEqual(0);
        expect(
          navBox!.x + navBox!.width,
          `Dock right overflows in ${lang} at ${vp.width}`,
        ).toBeLessThanOrEqual(vp.width + 1);

        // Verify all 6 dock links sit inside the nav box without clipping outside
        const links = nav.getByRole("link");
        await expect(links).toHaveCount(6);
        for (let i = 0; i < 6; i++) {
          const box = await links.nth(i).boundingBox();
          expect(box).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(navBox!.x - 1);
          expect(box!.x + box!.width).toBeLessThanOrEqual(navBox!.x + navBox!.width + 1);
        }

        // TopHeader must stay compact (single-row height <= 64px) and not overflow
        const header = page.locator("header").first();
        const headerBox = await header.boundingBox();
        expect(headerBox).not.toBeNull();
        expect(headerBox!.height, `TopHeader wrapped too tall in ${lang} at ${vp.width}`).toBeLessThanOrEqual(64);
        expect(headerBox!.width).toBeLessThanOrEqual(vp.width + 1);
      }
    }

    // Mobile account menu includes Group switcher on <640px
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();
    const accountDialog = page.getByRole("dialog", { name: /^(Аккаунт|Account)$/i });
    await expect(accountDialog).toBeVisible();
    await accountDialog.getByRole("button", { name: /^(Группа:|Group:)/i }).click();
    await expect(page.getByRole("dialog", { name: /^(Группа|Group)$/i })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("MessagesView supports mobile drill-down and composer at 375x667", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/messages");

    const input = page.locator("#burmalstu-chat-input");
    await expect(input).toBeVisible();

    const backBtn = page.getByRole("button", { name: /К списку диалогов|Back to conversations/ });
    await expect(backBtn).toBeVisible();
    await backBtn.click();

    const chatSearch = page.getByRole("searchbox", { name: /Поиск по чатам и людям|Search chats and people/ });
    await expect(chatSearch).toBeVisible();
    await expect(input).toBeHidden();

    await page.locator("aside button").first().click();
    await expect(input).toBeVisible();
    await input.fill("Проверка адаптивности");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText("Проверка адаптивности").last()).toBeVisible();
  });

  test("CalendarView week mode adapts across 375, 640, 768, 1024 without overflow", async ({
    page,
  }) => {
    for (const vp of [
      { width: 375, height: 667 },
      { width: 640, height: 800 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto("/calendar");
      await page.getByRole("button", { name: /Неделя|Week/, exact: true }).click();
      await expect(page.getByRole("button", { name: /Неделя|Week/, exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      if (vp.width < 768) {
        await expect(page.getByText(/Суббота|Saturday/)).toBeVisible();
      } else {
        await expect(page.getByRole("button", { name: "12 декабря", exact: true })).toBeVisible();
      }

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Calendar week horizontal overflow at ${vp.width}`).toBe(false);
    }
  });

  test("key modals fit within 360x740 without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });

    // Add task modal on /study
    await page.goto("/study");
    await page.getByRole("button", { name: /Добавить задачу|Add task/ }).click();
    let dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    let dialogBox = await dialog.boundingBox();
    expect(dialogBox!.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.keyboard.press("Escape");

    // Search modal
    await page.getByRole("button", { name: /Поиск по порталу|Search portal/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    dialogBox = await dialog.boundingBox();
    expect(dialogBox!.width).toBeLessThanOrEqual(360);
    await page.keyboard.press("Escape");

    // QR codes widget on /university
    await page.goto("/university");
    await page.getByRole("button", { name: /QR-коды|QR codes/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    dialogBox = await dialog.boundingBox();
    expect(dialogBox!.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.keyboard.press("Escape");

    // Classroom reservation modal (teacher role)
    await page.evaluate(() => {
      const key = "burmalstu.offline.v1";
      const current = JSON.parse(window.localStorage.getItem(key) ?? "{}");
      window.localStorage.setItem(key, JSON.stringify({ ...current, role: "teacher" }));
    });
    await page.goto("/university");
    await page.getByRole("button", { name: /Бронирование аудиторий|Classroom reservation/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    dialogBox = await dialog.boundingBox();
    expect(dialogBox!.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
});
