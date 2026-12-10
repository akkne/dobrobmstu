import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

const api = "/api/v1";
const password = "auth-e2e-" + randomUUID();
const headersFor = (accessToken: string) => ({ Authorization: "Bearer " + accessToken });

async function login(request: APIRequestContext, email: string, password: string) {
  const response = await request.post(api + "/session", { data: { login: email, password } });
  expect(response.status()).toBe(200);
  return (await response.json()).accessToken as string;
}

test("unified SSO returns both sign-in and registration to the same invitation", async ({
  page, browser, request, baseURL,
}) => {
  const adminEmail = process.env.LIVE_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.LIVE_TEST_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) throw new Error("Set LIVE_TEST_ADMIN_EMAIL and LIVE_TEST_ADMIN_PASSWORD.");

  const admin = headersFor(await login(request, adminEmail, adminPassword));
  const createdIds: string[] = [];
  const operator = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  const adminPage = await operator.newPage();
  const signup = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  const registerPage = await signup.newPage();
  const teacherEmail = `host-${randomUUID()}@example.test`;
  const listenerEmail = `listener-${randomUUID()}@example.test`;
  const room = api + "/live-rooms/" + randomUUID();
  let host: ReturnType<typeof headersFor> | undefined;
  let started = false;

  try {
    for (const [email, displayName] of [[teacherEmail, "Host E2E"], [listenerEmail, "Returning E2E"]]) {
      const result = await request.post(api + "/users", { data: { email, password, displayName } });
      expect(result.status()).toBe(201);
      const profile = await result.json();
      expect(profile.role).toBe("student");
      createdIds.push(profile.id);
    }

    const studentToken = await login(request, teacherEmail, password);
    expect((await request.put(room, { headers: headersFor(studentToken), data: { title: "SSO E2E" } })).status()).toBe(403);
    await adminPage.goto("/admin");
    await adminPage.getByRole("button", { name: "Войти через SSO" }).click();
    await adminPage.getByLabel("Email", { exact: true }).fill(adminEmail);
    await adminPage.getByLabel("Пароль", { exact: true }).fill(adminPassword);
    await adminPage.locator("form").getByRole("button", { name: "Войти", exact: true }).click();
    await expect(adminPage).toHaveURL(baseURL + "/admin");
    await adminPage.getByRole("button", { name: "Аккаунты", exact: true }).click();
    const role = adminPage.getByLabel(`Роль для ${teacherEmail}`);
    await expect(role).toBeVisible();
    const changed = adminPage.waitForResponse((response) =>
      response.request().method() === "PATCH" &&
      new URL(response.url()).pathname === api + "/admin/users/" + createdIds[0],
    );
    await role.selectOption({ label: "Преподаватель" });
    const updated = await changed;
    expect(updated.status()).toBe(200);
    expect((await updated.json()).role).toBe("teacher");
    expect((await request.get(api + "/users/me", { headers: headersFor(studentToken) })).status()).toBe(401);

    host = headersFor(await login(request, teacherEmail, password));
    const me = await request.get(api + "/users/me", { headers: host });
    expect((await me.json()).role).toBe("teacher");
    const opened = await request.put(room, { headers: host, data: { title: "SSO E2E" } });
    started = opened.status() === 201;
    expect(opened.status()).toBe(201);

    const invitation = await request.get(room + "/invitation", { headers: host });
    expect(invitation.status()).toBe(200);
    const url = new URL((await invitation.json()).url);
    url.search = "?source=calendar&slot=a%2Bb&slot=2";
    const destination = url.pathname + url.search + url.hash;
    for (const tab of [page, registerPage]) {
      await tab.addInitScript(() => {
        if (location.pathname.startsWith("/live/join/")) {
          sessionStorage.setItem("test-arrival", location.href);
        }
      });
    }
    await page.goto(url.href);
    await page.evaluate(() => sessionStorage.removeItem("test-arrival"));
    await page.getByRole("button", { name: "Войти в портал" }).click();
    await expect(page).toHaveURL(/\/auth\?/);
    expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("returnTo")).toBe(destination);
    await page.getByLabel("Email", { exact: true }).fill(listenerEmail);
    await page.getByLabel("Пароль", { exact: true }).fill(password);
    await page.locator("form").getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(url.origin + url.pathname + url.search);
    expect(await page.evaluate(() => sessionStorage.getItem("test-arrival"))).toBe(url.href);
    await page.getByRole("button", { name: "Присоединиться", exact: true }).click();
    await expect(page.getByRole("heading", { name: "SSO E2E", exact: true })).toBeVisible();

    await registerPage.goto(url.href);
    await registerPage.evaluate(() => sessionStorage.removeItem("test-arrival"));
    await registerPage.getByRole("button", { name: "EN", exact: true }).click();
    await registerPage.getByRole("button", { name: "Register", exact: true }).click();
    await expect(registerPage.getByRole("heading", { name: "Register for Burmalstu" })).toBeVisible();
    expect(new URLSearchParams(new URL(registerPage.url()).hash.slice(1)).get("returnTo")).toBe(destination);
    await registerPage.getByLabel("Email").fill(`new-${randomUUID()}@example.test`);
    await registerPage.getByLabel("Password").fill(password);
    await registerPage.getByRole("button", { name: "Continue" }).click();
    await registerPage.getByLabel("Full name").fill("New listener E2E");
    await registerPage.getByLabel("Study group").fill("иу5 – 12/4");
    await registerPage.getByLabel("Student ID number").fill("000123");
    await registerPage.getByRole("radio", { name: "Full-time", exact: true }).check();
    await registerPage.getByRole("button", { name: "Create account" }).click();
    await expect(registerPage).toHaveURL(url.origin + url.pathname + url.search);
    expect(await registerPage.evaluate(() => sessionStorage.getItem("test-arrival"))).toBe(url.href);
    const profile = await registerPage.request.get(api + "/users/me");
    expect(profile.status()).toBe(200);
    const user = await profile.json();
    createdIds.push(user.id);
    expect(user.role).toBe("student");
    await registerPage.getByRole("button", { name: "Join", exact: true }).click();
    await expect(registerPage.getByRole("heading", { name: "SSO E2E", exact: true })).toBeVisible();
  } finally {
    await signup.close();
    await operator.close();
    if (started && host) await request.put(room + "/end", { headers: host });
    for (const id of createdIds) await request.delete(api + "/admin/users/" + id, { headers: admin });
  }
});
