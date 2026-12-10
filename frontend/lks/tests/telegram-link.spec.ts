import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

const linkPath = "**/api/v1/users/me/telegram-link";

for (const language of ["ru", "en"] as const) {
  test(`opens the bot from the profile in ${language} after retry`, async ({ page }) => {
    const url = `https://t.me/FixtureBot?start=${"ab".repeat(32)}`;
    const button = language === "ru" ? "Подключить Telegram" : "Connect Telegram";
    const error = language === "ru"
      ? "Подключение Telegram пока недоступно."
      : "Telegram linking is currently unavailable.";
    let posts = 0;
    await page.route(linkPath, (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { linked: false } });
      expect(route.request().method()).toBe("POST");
      expect(route.request().headers()["accept-language"]).toBe(language);
      posts++;
      return posts === 1
        ? route.fulfill({ status: 503, json: { code: "telegram_unavailable", message: error, requestId: "fixture" } })
        : route.fulfill({ status: 201, json: { url, expiresAt: "2026-12-10T12:00:00Z" } });
    });
    await page.route("https://t.me/**", (route) =>
      route.fulfill({ contentType: "text/plain", body: "Telegram" }),
    );

    await stubWorkspaceSession(page);
    await page.goto("/profile");
    if (language === "en") {
      await switchLanguage(page, "en");
    }
    await page.getByRole("button", { name: button }).click();
    await expect(page.getByRole("alert").filter({ hasText: error })).toHaveText(error);

    await page.getByRole("button", { name: button }).click();
    await expect(page).toHaveURL(url);
    expect(posts).toBe(2);
  });
}

test("sends a linked account to notification settings", async ({ page }) => {
  await page.route(linkPath, (route) => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { linked: true } });
  });
  await page.route("**/notifications?lang=ru", (route) =>
    route.fulfill({ contentType: "text/plain", body: "Notification settings" }),
  );

  await stubWorkspaceSession(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Подключить Telegram" }).click();
  await expect(page).toHaveURL("/notifications?lang=ru");
});

test("asks a signed-out user to sign in and retains the profile page", async ({ page }) => {
  await page.route(linkPath, (route) => route.fulfill({ status: 401 }));
  await page.goto("/profile");
  await expect(page).toHaveURL("/auth?mode=signin#returnTo=%2Fprofile");
});
