import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

for (const role of ["student", "teacher"] as const) {
  test(`${role} opens calls from their home page in RU and EN`, async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await stubWorkspaceSession(page);
    if (role === "teacher") {
      await page.route("**/api/v1/users/me", route => route.fulfill({ json: {
        id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
        email: "teacher@example.test", displayName: "Преподаватель", role,
      } }));
      await page.route("**/api/v1/planner/teaching/calendar?*", route => route.fulfill({ json: { items: [] } }));
    }
    await page.route("**/calls", route => route.fulfill({ contentType: "text/html", body: "<title>Calls</title>" }));
    await page.goto(role === "student" ? "/" : "/teacher");

    for (const lang of ["ru", "en"] as const) {
      if (lang === "en") {
        if (role === "student") await switchLanguage(page, lang);
        else await page.getByRole("button", { name: "Переключить язык интерфейса" }).click();
      }
      const calls = page.getByRole("link", { name: lang === "ru" ? "Звонки" : "Calls", exact: true });
      await expect(calls).toBeVisible();
      if (role === "student") {
        await expect(calls).toHaveAccessibleDescription(lang === "ru" ? "Конференции для онлайн занятий" : "Conferences for online classes");
        const inbox = page.getByRole("region", { name: lang === "ru" ? "Входящие" : "Inbox" });
        await expect(inbox).toBeVisible();
        const card = (await calls.boundingBox())!;
        const messages = (await inbox.boundingBox())!;
        if (isMobile) {
          expect(card.y + card.height).toBeLessThan(messages.y);
        } else {
          expect(card.x + card.width).toBeLessThan(messages.x);
          expect(card.y).toBeCloseTo(messages.y, 0);
          expect(card.y + card.height).toBeCloseTo(messages.y + messages.height, 0);
        }
      }
      await calls.press("Enter");
      await expect(page).toHaveURL("/calls");
      await page.goBack();
    }
  });
}
