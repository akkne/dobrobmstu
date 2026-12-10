import { expect, test } from "@playwright/test";

const account = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "student@example.test",
  displayName: "Student",
  role: "student",
};
const session = { user: account, accessToken: "test-access", refreshToken: "test-refresh" };

const accountB = {
  id: "9d5c0b9f-7b4d-4c8d-9f48-4e6a6a3052b1",
  email: "bob@example.test",
  displayName: "Боб",
  role: "student",
};
const sessionB = { user: accountB, accessToken: "test-access-b", refreshToken: "test-refresh-b" };

function createDeferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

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
  await expect(page.getByRole("heading", { name: "Регистрация в Burmalstu" })).toBeVisible();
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

  await expect(page.getByRole("heading", { name: "Sign in to Burmalstu" })).toBeVisible();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill("my-test-password");
  await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(baseURL + "/");
});

test("login prevents duplicate submission, translates errors, and opens schedule on success", async ({ page, baseURL }) => {
  let loginCalls = 0;
  const firstLoginGate = createDeferred();

  await page.route("**/api/v1/session", async (route) => {
    loginCalls += 1;
    if (loginCalls === 1) {
      await firstLoginGate.promise;
      return route.fulfill({
        status: 401,
        json: { code: "invalid_credentials", message: "Неверные учётные данные" },
      });
    }
    return route.fulfill({ json: session });
  });
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups**", (route) =>
    route.fulfill({ json: [{ id: "group-a", name: "ИУ5-12/4" }] }),
  );
  await page.route("**/api/v1/groups/*/schedule**", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/support/tickets", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));

  await page.goto("/login");
  await expect(page).toHaveURL(/\/auth$/);

  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill("wrong-password");

  const submitButton = page.locator("form button[type='submit']");
  await submitButton.click();
  await expect(submitButton).toBeDisabled();
  await expect(submitButton).toHaveText("Вход…");

  await page.evaluate(() => {
    document.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  });
  expect(loginCalls).toBe(1);

  firstLoginGate.resolve();
  await expect(page.locator("#auth-error")).toHaveText("Неверный email или пароль.");
  await expect(page.getByLabel("Email")).toHaveValue(account.email);

  await page.getByRole("button", { name: /Переключить язык|Switch interface language/i }).click();
  await expect(page.locator("#auth-error")).toHaveText("Invalid email or password.");
  await expect(page.getByLabel("Email")).toHaveValue(account.email);

  await page.getByLabel("Password").fill("correct-password");
  await submitButton.click();

  await expect(page).toHaveURL(baseURL + "/calendar");
  await expect(page.getByLabel("Group")).toHaveValue("group-a");
});

test("schedule handles group/date changes, start-time ordering, loading/empty/error and retry in RU and EN", async ({ page }) => {
  const groupAScheduleGate = createDeferred();
  const scheduleRequests: Array<{ group: string; from: string; to: string }> = [];
  let failOnce = true;

  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      "burmalstu.sso.v1",
      JSON.stringify({ access: "test-access", refresh: "test-refresh" }),
    );
  });
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups**", (route) =>
    route.fulfill({
      json: [
        { id: "group-a", name: "ИУ5-12/4" },
        { id: "group-b", name: "ИУ7-31Б" },
      ],
    }),
  );
  await page.route("**/api/v1/academic/me/group", (route) =>
    route.fulfill({ json: { selectedGroupId: "group-b" } }),
  );
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/support/tickets", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));

  await page.route("**/api/v1/groups/*/schedule**", async (route) => {
    const url = new URL(route.request().url());
    const match = url.pathname.match(/\/api\/v1\/groups\/(.+)\/schedule$/);
    const groupId = decodeURIComponent(match?.[1] ?? "");
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    scheduleRequests.push({ group: groupId, from, to });

    if (groupId === "group-a") {
      await groupAScheduleGate.promise;
      return route.fulfill({
        json: {
          items: [
            {
              id: "late-class",
              title: "Базы данных",
              startsAt: "2026-12-09T14:05:00+03:00",
              endsAt: "2026-12-09T15:35:00+03:00",
              room: "312л",
              status: "scheduled",
            },
            {
              id: "early-class",
              title: "Линейная алгебра",
              startsAt: "2026-12-09T09:25:00+03:00",
              endsAt: "2026-12-09T10:55:00+03:00",
              room: "215к",
              status: "scheduled",
            },
          ],
          nextCursor: null,
        },
      });
    }

    if (from.startsWith("2026-12-12")) {
      return route.fulfill({ json: { items: [], nextCursor: null } });
    }

    if (from.startsWith("2026-12-11")) {
      if (failOnce) {
        failOnce = false;
        return route.fulfill({
          status: 503,
          json: { code: "owner_unavailable", message: "Upstream unavailable", requestId: "trace-503" },
        });
      }
      return route.fulfill({
        json: {
          items: [
            {
              id: "b-late",
              title: "Архитектура ЭВМ",
              startsAt: "2026-12-11T15:00:00+03:00",
              endsAt: "2026-12-11T16:30:00+03:00",
              room: "405к",
              status: "scheduled",
            },
            {
              id: "b-early",
              title: "Дискретная математика",
              startsAt: "2026-12-11T10:15:00+03:00",
              endsAt: "2026-12-11T11:45:00+03:00",
              room: null,
              status: "scheduled",
            },
          ],
          nextCursor: null,
        },
      });
    }

    return route.fulfill({
      json: {
        items: [
          {
            id: "b-alg",
            title: "Алгоритмы и структуры данных",
            startsAt: "2026-12-09T11:00:00+03:00",
            endsAt: "2026-12-09T12:30:00+03:00",
            room: "501ю",
            status: "scheduled",
          },
        ],
        nextCursor: null,
      },
    });
  });

  await page.goto("/calendar");

  await expect(page.getByRole("status").filter({ hasText: "Загрузка расписания…" })).toBeVisible();
  await expect(page.getByText("Физическая культура")).toHaveCount(0);

  groupAScheduleGate.resolve();
  const earlyBtn = page.getByRole("button", { name: /Линейная алгебра/ }).first();
  const lateBtn = page.getByRole("button", { name: /Базы данных/ }).first();
  await expect(earlyBtn).toBeVisible();
  await expect(lateBtn).toBeVisible();

  const earlyBox = await earlyBtn.boundingBox();
  const lateBox = await lateBtn.boundingBox();
  expect(earlyBox && lateBox && earlyBox.y < lateBox.y).toBe(true);

  await page.getByLabel("Группа").selectOption("group-b");
  await expect(page.getByRole("button", { name: /Алгоритмы и структуры данных/ }).first()).toBeVisible();
  await expect(page.getByText("Линейная алгебра")).toHaveCount(0);

  await page.getByLabel("Дата").fill("2026-12-12");
  await expect(page.getByRole("status").filter({ hasText: "На выбранный день занятий нет" })).toBeVisible();

  await page.getByLabel("Дата").fill("2026-12-11");
  await expect(page.getByRole("alert").filter({ hasText: "Сервис данных временно недоступен." })).toBeVisible();
  await expect(page.getByLabel("Группа")).toHaveValue("group-b");
  await expect(page.getByLabel("Дата")).toHaveValue("2026-12-11");

  const retryCountBefore = scheduleRequests.length;
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  expect(scheduleRequests.length).toBeGreaterThan(retryCountBefore);
  expect(scheduleRequests.at(-1)).toMatchObject({ group: "group-b" });
  expect(scheduleRequests.at(-1)?.from.startsWith("2026-12-11")).toBe(true);

  const bEarly = page.getByRole("button", { name: /Дискретная математика/ }).first();
  const bLate = page.getByRole("button", { name: /Архитектура ЭВМ/ }).first();
  await expect(bEarly).toBeVisible();
  await expect(bLate).toBeVisible();
  const bEarlyBox = await bEarly.boundingBox();
  const bLateBox = await bLate.boundingBox();
  expect(bEarlyBox && bLateBox && bEarlyBox.y < bLateBox.y).toBe(true);

  const overflowRu = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflowRu).toBe(false);

  await page.getByRole("button", { name: /Переключить язык|Switch interface language/i }).click();
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("group-b");
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-12-11");
  await expect(page.getByRole("button", { name: /Дискретная математика.*Online/ })).toBeVisible();

  const overflowEn = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflowEn).toBe(false);
});

test("sign-out and account switch isolate schedule and AI history and discard late responses", async ({ page, baseURL }) => {
  let activeAccount: "A" | "B" = "A";
  let logoutCalled = false;
  let assistantCalls = 0;
  const lateAssistantGate = createDeferred();
  const logoutGate = createDeferred();

  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem("test-initialized")) {
      window.sessionStorage.setItem("test-initialized", "1");
      window.sessionStorage.setItem(
        "burmalstu.sso.v1",
        JSON.stringify({ access: "test-access", refresh: "test-refresh" }),
      );
    }
  });

  await page.route("**/api/v1/session", async (route) => {
    if (route.request().method() === "DELETE") {
      logoutCalled = true;
      await logoutGate.promise;
      return route.fulfill({ status: 204 });
    }
    activeAccount = "B";
    return route.fulfill({ json: sessionB });
  });
  await page.route("**/api/v1/users/me", (route) =>
    route.fulfill({ json: activeAccount === "A" ? account : accountB }),
  );
  await page.route("**/api/v1/groups**", (route) =>
    route.fulfill({
      json:
        activeAccount === "A"
          ? [{ id: "group-a", name: "ИУ5-12/4" }]
          : [{ id: "group-b", name: "СМ4-21Б" }],
    }),
  );
  await page.route("**/api/v1/groups/*/schedule**", (route) => {
    const url = route.request().url();
    const isGroupA = url.includes("/groups/group-a/");
    return route.fulfill({
      json: {
        items: isGroupA
          ? [
              {
                id: "alice-lesson",
                title: "Лекция Алисы",
                startsAt: "2026-12-09T09:00:00+03:00",
                endsAt: "2026-12-09T10:30:00+03:00",
                room: "101а",
                status: "scheduled",
              },
            ]
          : [
              {
                id: "bob-lesson",
                title: "Семинар Боба",
                startsAt: "2026-12-09T11:00:00+03:00",
                endsAt: "2026-12-09T12:30:00+03:00",
                room: "202б",
                status: "scheduled",
              },
            ],
        nextCursor: null,
      },
    });
  });
  await page.route("**/api/v1/assistant/questions", async (route) => {
    assistantCalls += 1;
    if (assistantCalls === 1) {
      return route.fulfill({
        json: {
          text: "Ответ для Алисы",
          sources: [{
            kind: "book",
            id: "bmstu-81323",
            label: "Линейная алгебра",
            href: "https://library.bmstu.ru/Catalog/Details/81323",
          }],
          action: null,
        },
      });
    }
    await lateAssistantGate.promise;
    return route.fulfill({
      json: { text: "Запоздалый ответ Алисы", sources: [], action: null },
    });
  });
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/support/tickets", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));

  await page.goto("/calendar");
  await expect(page.getByRole("button", { name: /Лекция Алисы/ }).first()).toBeVisible();

  await page.getByRole("link", { name: "AI" }).click();
  await expect(page).toHaveURL(/\/ai$/);
  await page.locator("#burmalstu-ai-input").fill("Вопрос Алисы");
  await page.getByRole("button", { name: "Спросить" }).click();
  await expect(page.getByText("Ответ для Алисы")).toBeVisible();
  await expect(page.getByRole("link", { name: "Линейная алгебра" })).toHaveAttribute(
    "href", "https://library.bmstu.ru/Catalog/Details/81323",
  );

  // Trigger a second AI request that stays in flight across sign-out
  await page.locator("#burmalstu-ai-input").fill("Поздний вопрос Алисы");
  await page.getByRole("button", { name: "Спросить" }).click();

  await page.getByRole("link", { name: /Календарь/ }).click();
  await expect(page).toHaveURL(/\/calendar$/);

  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  // Release Account A's delayed assistant response while sign-out is completing
  lateAssistantGate.resolve();
  logoutGate.resolve();

  await expect(page).toHaveURL(baseURL + "/auth?lang=ru");
  expect(logoutCalled).toBe(true);

  await page.getByLabel("Email").fill(accountB.email);
  await page.getByLabel("Пароль").fill("bob-password");
  await page.locator("form button[type='submit']").click();

  await expect(page).toHaveURL(baseURL + "/calendar");
  await expect(page.getByLabel("Группа")).toHaveValue("group-b");
  await expect(page.getByRole("button", { name: /Семинар Боба/ }).first()).toBeVisible();
  await expect(page.getByText("Лекция Алисы")).toHaveCount(0);

  await page.getByRole("link", { name: "AI" }).click();
  await expect(page.getByText("Ответ для Алисы")).toHaveCount(0);
  await expect(page.getByText("Запоздалый ответ Алисы")).toHaveCount(0);
  await expect(page.getByText("Вопрос Алисы")).toHaveCount(0);
  await expect(page.getByText("Поздний вопрос Алисы")).toHaveCount(0);
});

test("supports keyboard navigation on sign-in and schedule controls", async ({ page, baseURL }) => {
  await page.route("**/api/v1/session", (route) => route.fulfill({ json: session }));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups**", (route) =>
    route.fulfill({
      json: [
        { id: "group-a", name: "ИУ5-12/4" },
        { id: "group-b", name: "ИУ7-31Б" },
      ],
    }),
  );
  await page.route("**/api/v1/academic/me/group", (route) =>
    route.fulfill({ json: { selectedGroupId: "group-b" } }),
  );
  await page.route("**/api/v1/groups/*/schedule**", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/v1/requests", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/support/tickets", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));

  await page.goto("/auth");
  await page.getByLabel("Email").focus();
  await page.keyboard.type(account.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type("keyboard-password");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(baseURL + "/calendar");

  const groupSelect = page.getByLabel("Группа");
  await expect(groupSelect).toBeEnabled();
  await expect(groupSelect).toHaveValue("group-a");
  await groupSelect.focus();
  await expect(groupSelect).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await groupSelect.selectOption("group-b");
  await expect(groupSelect).toHaveValue("group-b");

  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Дата")).toBeFocused();
});

test("auth screen switches between sign in, register, and forgot password modes in RU and EN", async ({ page }) => {
  await page.goto("/auth");

  const signInBtn = page.getByRole("button", { name: "Вход", exact: true });
  const registerBtn = page.getByRole("button", { name: "Регистрация", exact: true });
  const forgotBtn = page.getByRole("button", { name: "Забыли пароль", exact: true });

  await expect(signInBtn).toHaveAttribute("aria-pressed", "true");
  await expect(registerBtn).toHaveAttribute("aria-pressed", "false");
  await expect(forgotBtn).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { name: "Вход в Burmalstu" })).toBeVisible();

  await registerBtn.click();
  await expect(registerBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Регистрация в Burmalstu" })).toBeVisible();

  await forgotBtn.click();
  await expect(forgotBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Восстановление доступа" })).toBeVisible();

  const overflowRu = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflowRu).toBe(false);

  await page.getByRole("button", { name: /Переключить язык|Switch interface language/i }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Register", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Forgot password", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Burmalstu" })).toBeVisible();

  const overflowEn = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflowEn).toBe(false);
});
