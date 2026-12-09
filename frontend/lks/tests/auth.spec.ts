import { expect, test } from "@playwright/test";

const account = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "student@example.test",
  displayName: "Student",
  role: "student",
};
const session = { user: account, accessToken: "test-access", refreshToken: "test-refresh" };

test("registration resumes after email verification and returns to the portal page", async ({ page, baseURL }) => {
  const destination = "/profile?from=schedule&date=2026-12-10#details";
  let registered = false;
  let verified = false;

  await page.route("**/api/v1/users", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      email: account.email,
      displayName: account.displayName,
      password: "my-test-password",
    });
    registered = true;
    return route.fulfill({ status: 201, json: { ...account, emailVerified: false } });
  });
  await page.route("**/api/v1/session", (route) => {
    expect(registered).toBe(true);
    return verified
      ? route.fulfill({ json: session })
      : route.fulfill({ status: 403, json: { code: "email_unconfirmed", message: "Verify email" } });
  });
  await page.route("**/api/v1/email/confirm", (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: "verification-code" });
    verified = true;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));

  await page.goto(destination);
  await page.getByRole("button", { name: "Зарегистрироваться", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Регистрация в Потоке" })).toBeVisible();
  await page.getByLabel("Имя и фамилия").fill(account.displayName);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill("my-test-password");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();

  await expect(page.getByRole("heading", { name: "Подтвердите email" })).toBeVisible();
  await page.reload();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill("my-test-password");
  await page.getByLabel("Код подтверждения").fill("verification-code");
  await page.getByRole("button", { name: "Подтвердить и войти" }).click();
  await expect(page).toHaveURL(baseURL + destination);
  await expect(page.getByRole("button", { name: "Выйти", exact: true })).toBeVisible();
});

test("sign-in uses the portal home for a return address outside connected services", async ({ page, baseURL }) => {
  await page.route("**/api/v1/session", (route) => route.fulfill({ json: session }));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));
  const state = new URLSearchParams({ returnTo: "https://example.test/other-service" });
  await page.goto(`/auth?lang=en#${state}`);

  await expect(page.getByRole("heading", { name: "Sign in to Potok" })).toBeVisible();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill("my-test-password");
  await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(baseURL + "/");
});
