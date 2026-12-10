import { expect, test } from "@playwright/test";

const reset = "abcd".repeat(16);
const password = "new-password-for-test";
const requestId = "df7f1be9-7696-4ae1-b17e-0232f1e7c8b7";

for (const lang of ["ru", "en"] as const) {
  const en = lang === "en";
  test(`Telegram reset checks the password and returns to sign in (${lang})`, async ({ page }) => {
    let submissions = 0;
    await page.route("**/api/v1/password/reset", async (route) => {
      expect(route.request().postDataJSON()).toEqual({ token: reset, newPassword: password });
      expect(route.request().headers()["accept-language"]).toBe(lang);
      submissions++;
      await route.fulfill({ status: 204 });
    });

    await page.goto(`/auth?mode=recovery&lang=${lang}#reset=${reset}`);
    const newPassword = page.getByLabel(en ? "New password" : "Новый пароль");
    const confirmation = page.getByLabel(en ? "Confirm password" : "Повторите пароль");
    const submit = page.getByRole("button", { name: en ? "Save new password" : "Сохранить новый пароль" });
    await expect(newPassword).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/auth\\?mode=recovery&lang=${lang}$`));
    await newPassword.fill(password);
    await confirmation.fill("a-different-password");
    await submit.click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(en ? "The passwords don’t match." : "Пароли не совпадают.");
    expect(submissions).toBe(0);
    await confirmation.fill(password);
    await submit.click();
    await expect(page.getByRole("status").filter({ hasText: en ? "Password updated." : "Пароль обновлён." })).toBeVisible();
    await expect(page.getByRole("heading", { name: en ? "Sign in to Burmalstu" : "Вход в Burmalstu" })).toBeVisible();
    expect(submissions).toBe(1);
  });

  test(`guest can retry a request without signing in (${lang})`, async ({ page }) => {
    const keys: string[] = [];
    await page.route("**/api/v1/password/telegram", (route) => route.fulfill({ json: { url: null } }));
    await page.route("**/api/v1/support/access-requests", async (route) => {
      const request = route.request();
      expect(request.postDataJSON()).toEqual({ contactEmail: "me@example.test", description: "Account access" });
      expect(request.headers()["accept-language"]).toBe(lang);
      keys.push(request.headers()["idempotency-key"]);
      if (keys.length === 1) {
        await route.fulfill({ status: 503 });
      } else {
        await route.fulfill({ status: 201, json: { id: requestId } });
      }
    });
    await page.goto(`/auth?mode=recovery&lang=${lang}`);
    await page.getByRole("button", { name: en ? "Open Telegram" : "Открыть Telegram" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      en ? "Password reset via Telegram is currently unavailable." : "Восстановление через Telegram сейчас недоступно.",
    );
    await page.getByRole("button", { name: en ? "Contact support" : "Оставить заявку в поддержку" }).click();
    await page.getByRole("textbox", { name: en ? "Contact email" : "Email для ответа" }).fill("me@example.test");
    await page.getByRole("textbox", { name: en ? "Describe the sign-in issue" : "Опишите проблему со входом" }).fill("Account access");
    const submit = page.getByRole("button", { name: en ? "Send request" : "Отправить заявку" });
    await submit.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      en ? "Support is temporarily unavailable." : "Сервис обращений временно недоступен.",
    );
    await submit.click();
    await expect(page.getByRole("status").filter({ hasText: requestId })).toContainText(
      en ? "Your request was received." : "Заявка принята.",
    );
    expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
  });
}

test("expired reset link returns to the Telegram and support options", async ({ page }) => {
  await page.route("**/api/v1/password/reset", (route) => route.fulfill({
    status: 400,
    json: { code: "invalid_token", message: "Invalid or expired token." },
  }));
  await page.goto(`/auth?mode=recovery&lang=en#reset=${reset}`);
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("This link is invalid or has expired.");
  await expect(page.getByRole("button", { name: "Open Telegram" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Contact support" })).toBeVisible();
});
