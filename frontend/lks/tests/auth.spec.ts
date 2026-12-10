import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

test.use({ timezoneId: "UTC" });

const studyGroups = [
  { id: "ИУ5-12/4", name: "ИУ5-12/4", faculty: "ИУ", department: "ИУ5" },
  { id: "ИУ5-12/5", name: "ИУ5-12/5", faculty: "ИУ", department: "ИУ5" },
  { id: "ИУ7-31Б", name: "ИУ7-31Б", faculty: "ИУ", department: "ИУ7" },
  { id: "СМ4-21Б", name: "СМ4-21Б", faculty: "СМ", department: "СМ4" },
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/study-groups", (route) => route.fulfill({ json: { groups: studyGroups } }));
});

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

for (const { role, lang, title } of [
  { role: null, lang: "ru", title: "404 · Страница не найдена" },
  { role: "student", lang: "ru", title: "404 · Страница не найдена" },
  { role: "teacher", lang: "en", title: "404 · Page not found" },
]) {
  test(`unknown URL stays on a standalone 404 for ${role ?? "guests"}`, async ({ page }) => {
    await page.goto("/auth");
    if (lang === "en") {
      await page.getByRole("button", { name: /Переключить язык/ }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    }
    await page.route("**/api/v1/users/me", route => route.fulfill({ json: { ...account, role } }));
    if (role) {
      await page.evaluate(() => {
        sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
      });
    }

    const response = await page.goto("/unknown-lks-page");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page).toHaveURL(/\/unknown-lks-page$/);
    await expect(page.locator("header, nav, a, button")).toHaveCount(0);
  });
}

test("registration resumes after email verification and returns to the portal page", async ({ page, baseURL }) => {
  const destination = "/profile?from=schedule&date=2026-12-10#details";
  let registered = false;
  let verified = false;

  await page.route("**/api/v1/users", (route) => {
    const payload = route.request().postDataJSON();
    if (payload.studentProfile.group === "СМ4-21Б") {
      return route.fulfill({ status: 400, json: { code: "study_group_not_found", message: "Invalid group" } });
    }
    expect(payload).toEqual({
      email: account.email,
      password: "my-test-password",
      role: "student",
      studentProfile: {
        fullName: "Иванов Иван Иванович",
        group: "ИУ5-12/4",
        studentIdNumber: "00042",
        studyMode: "fullTime",
      },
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

  const state = new URLSearchParams({ returnTo: destination });
  await page.goto(`/auth?mode=register#${state}`);
  await expect(page.getByRole("heading", { name: "Регистрация в Burmalstu" })).toBeVisible();
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill("my-test-password");
  await page.getByRole("button", { name: "Продолжить" }).click();
  await expect(page.getByRole("heading", { name: "Роль и данные профиля" })).toBeVisible();
  await page.getByRole("radio", { name: "Студент", exact: true }).check();
  expect(registered).toBe(false);
  await page.getByLabel("ФИО").fill("Иванов Иван Иванович");
  await expect(page.getByRole("combobox", { name: "Кафедра" })).toBeDisabled();
  await expect(page.getByRole("combobox", { name: "Учебная группа" })).toBeDisabled();
  await page.getByLabel("Факультет").selectOption("СМ");
  await page.getByLabel("Кафедра").selectOption("СМ4");
  await page.getByLabel("Учебная группа").selectOption("СМ4-21Б");
  await page.getByLabel("Номер студенческого билета").fill("00042");
  await page.getByRole("radio", { name: "Очная", exact: true }).check();
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page.getByText("Группа не найдена. Проверьте её название.")).toBeVisible();
  expect(registered).toBe(false);

  const switchLanguage = page.getByRole("button", { name: /Переключить язык|Switch interface language/i });
  await switchLanguage.click();
  await expect(page.getByText("Study group not found. Check the group name.")).toBeVisible();
  await expect(page.getByLabel("Student ID number")).toHaveValue("00042");
  await expect(page.getByRole("radio", { name: "Full-time", exact: true })).toBeChecked();
  await page.getByLabel("Faculty").selectOption("ИУ");
  await expect(page.getByRole("combobox", { name: "Study group", exact: true })).toBeDisabled();
  await page.getByLabel("Department").selectOption("ИУ5");
  await expect(page.getByRole("combobox", { name: "Study group", exact: true }).getByRole("option", { name: "СМ4-21Б" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Study group", exact: true }).selectOption("ИУ5-12/4");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Email")).toHaveValue(account.email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("combobox", { name: "Study group", exact: true })).toHaveValue("ИУ5-12/4");
  await switchLanguage.click();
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

test("registration retries an unavailable catalog and handles an empty export", async ({ page }) => {
  let available = false;
  await page.route("**/api/v1/study-groups", (route) => available
    ? route.fulfill({ json: { groups: [] } })
    : route.fulfill({ status: 503, json: { code: "study_group_catalog_unavailable" } }));
  await page.goto("/auth?mode=register");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Пароль").fill("my-test-password");
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.getByRole("radio", { name: "Студент", exact: true }).check();
  await expect(page.getByText("Справочник групп недоступен.")).toBeVisible();
  await page.getByRole("button", { name: /Переключить язык/ }).click();
  await expect(page.getByText("The study group catalog is unavailable.")).toBeVisible();
  available = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No groups available")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Study group" })).toBeDisabled();
});

test("teacher registration asks for the name and submits without student details", async ({ page }) => {
  const teacher = { ...account, role: "teacher", displayName: "Петров Пётр Петрович" };
  await page.route("**/api/v1/users", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      email: teacher.email, password: "my-test-password", role: "teacher", displayName: teacher.displayName,
    });
    return route.fulfill({ status: 201, json: teacher });
  });
  await page.route("**/api/v1/session", (route) => route.fulfill({ json: { ...session, user: teacher } }));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: teacher }));
  await page.goto("/auth?mode=register");
  await page.getByLabel("Email").fill(teacher.email);
  await page.getByLabel("Пароль").fill("my-test-password");
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.getByRole("radio", { name: "Студент", exact: true }).check();
  await expect(page.getByLabel("Учебная группа")).toBeVisible();
  await page.getByRole("radio", { name: "Преподаватель", exact: true }).check();
  await expect(page.getByLabel("Учебная группа")).toHaveCount(0);
  await page.getByLabel("ФИО").fill(teacher.displayName);
  await page.getByRole("button", { name: /Переключить язык/ }).click();
  await expect(page.getByRole("radio", { name: "Teacher" })).toBeChecked();
  await expect(page.getByLabel("Full name")).toHaveValue(teacher.displayName);
  await expect(page.getByLabel("Study group")).toHaveCount(0);
  const registration = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().endsWith("/api/v1/users"));
  await page.getByRole("button", { name: "Create account" }).click();
  expect((await registration).status()).toBe(201);
  await expect(page).toHaveURL(/\/teacher$/);
});

test("study details can be edited in the account and remain saved after reloading", async ({ page }) => {
  let profile = {
    fullName: "Иванов Иван Иванович",
    groupId: "ИУ5-12/4",
    groupName: "ИУ5-12/4",
    studentIdNumber: "00042",
    studyMode: "fullTime",
  };
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
  });
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/users/me/student-profile", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { studentProfile: profile } });
    const data = route.request().postDataJSON();
    if (data.group === "ИУ5-12/4") {
      return route.fulfill({ status: 400, json: { code: "study_group_not_found", message: "Invalid group" } });
    }
    expect(data).toEqual({
      fullName: "Петрова Анна Сергеевна", group: "ИУ5-12/5", studentIdNumber: "0043-А", studyMode: "partTime",
    });
    profile = {
      fullName: data.fullName, groupId: "ИУ5-12/5", groupName: "ИУ5-12/5",
      studentIdNumber: data.studentIdNumber, studyMode: data.studyMode,
    };
    return route.fulfill({ json: profile });
  });

  await page.goto("/profile");
  const section = page.getByRole("region", { name: /Учебные данные|Study details/ });
  await expect(section.getByText("00042")).toBeVisible();
  await section.getByRole("button", { name: "Изменить учебные данные" }).click();
  await section.getByLabel("ФИО").fill("Петрова Анна Сергеевна");
  await expect(section.getByLabel("Учебная группа")).toHaveValue("ИУ5-12/4");
  await section.getByLabel("Номер студенческого билета").fill("0043-А");
  await section.getByRole("radio", { name: "Очно-заочная", exact: true }).check();
  await section.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(section.getByRole("alert")).toHaveText("Группа не найдена. Проверьте её название.");

  await switchLanguage(page, "en");
  await expect(section.getByRole("alert")).toHaveText("Study group not found. Check the group name.");
  await section.getByLabel("Study group").selectOption("ИУ5-12/5");
  await section.getByRole("button", { name: "Save", exact: true }).click();
  await expect(section.getByRole("status")).toHaveText("Study details saved.");
  await expect(section.getByText("ИУ5-12/5")).toBeVisible();
  await page.reload();
  await expect(section.getByText("Петрова Анна Сергеевна")).toBeVisible();
  await expect(section.getByText("0043-А")).toBeVisible();
  await expect(section.getByText("Part-time", { exact: true })).toBeVisible();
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

test("sign-in from Telegram returns to notification settings", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 401 }));
  await page.route("**/api/v1/session", (route) => route.fulfill({ json: session }));
  await page.route("**/notifications?lang=en", (route) =>
    route.fulfill({ contentType: "text/plain", body: "Notification settings" }),
  );
  await page.goto("/auth?mode=signin&lang=en#returnTo=%2Fnotifications%3Flang%3Den");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill("my-test-password");
  await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/notifications?lang=en");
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

test("live calendar reads Planner and handles loading, dates and retry in RU and EN", async ({ page }) => {
  const gate = createDeferred();
  const sources = { scheduling: "available", directory: "available", planner: "available" };
  let failed = false;
  await page.clock.setFixedTime(new Date("2026-12-09T12:00:00Z"));
  await page.addInitScript(() => {
    window.sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
  });
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route((url) => url.pathname === "/api/v1/groups", (route) => route.fulfill({ json: [
    { id: "group-a", name: "ИУ5-12/4" }, { id: "group-b", name: "ИУ7-31Б" },
  ] }));
  await page.route("**/api/v1/academic/me/group", route => route.fulfill({ json: { selectedGroupId: "group-b" } }));
  await page.route("**/api/v1/groups/*/schedule**", route => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/me/calendar?*", async route => {
    const from = new URL(route.request().url()).searchParams.get("from") ?? "";
    if (from.startsWith("2026-12-10") && !failed) {
      failed = true;
      return route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Upstream unavailable" } });
    }
    if (from.startsWith("2026-12-11")) return route.fulfill({ json: { items: [], sources } });
    await gate.promise;
    const date = failed ? "2026-12-11" : "2026-12-09";
    const items = [
      { sourceId: "late", kind: "lesson", title: "Базы данных", startsAt: `${date}T14:00:00+03:00`, endsAt: `${date}T15:00:00+03:00` },
      { sourceId: "early", kind: "lesson", title: "Линейная алгебра", startsAt: `${date}T09:00:00+03:00`, endsAt: `${date}T10:00:00+03:00` },
    ];
    return route.fulfill({ json: { items, sources } });
  });

  await page.goto("/calendar?date=2026-12-09");
  await expect(page.getByText("Загрузка календаря…")).toBeVisible();
  const calendarContent = page.getByRole("main");
  await expect(calendarContent.getByRole("button", { name: "Добавить событие", exact: true })).toBeVisible();
  await expect(calendarContent.getByText(account.displayName, { exact: true })).toHaveCount(0);
  await expect(calendarContent.getByRole("button", { name: "Выйти", exact: true })).toHaveCount(0);
  gate.resolve();
  const early = page.getByRole("button", { name: /Линейная алгебра/ }).first();
  const late = page.getByRole("button", { name: /Базы данных/ }).first();
  await expect(early).toBeVisible();
  expect((await early.boundingBox())!.y).toBeLessThan((await late.boundingBox())!.y);
  await page.getByLabel("Факультет").selectOption("ИУ");
  await page.getByLabel("Кафедра").selectOption("ИУ7");
  await page.getByLabel("Группа").selectOption("group-b");
  await expect(early).toBeVisible();

  await page.getByLabel("Дата").fill("2026-12-12");
  await expect(page.getByText("Нет записей")).toBeVisible();
  await page.getByLabel("Дата").fill("2026-12-11");
  await expect(page.getByRole("alert").filter({ hasText: "Upstream unavailable" })).toBeVisible();
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(early).toBeVisible();
  await switchLanguage(page, "en");
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-12-11");
  await expect(early).toBeVisible();
  await expect(calendarContent.getByRole("button", { name: "Add event", exact: true })).toBeVisible();
  await expect(calendarContent.getByText(account.displayName, { exact: true })).toHaveCount(0);
  await expect(calendarContent.getByRole("button", { name: "Sign out", exact: true })).toHaveCount(0);
});

test("assistant typed questions use the gateway and localize service errors", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access: "test-access" }),
  ));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups", route => route.fulfill({ json: [] }));
  const answer = createDeferred();
  await page.route("**/api/v1/assistant/questions", async (route) => {
    if (route.request().headers()["accept-language"] === "ru") {
      expect(route.request().postDataJSON()).toEqual({ question: "Во сколько начинается следующая пара?" });
      await answer.promise;
      return route.fulfill({ json: { text: "Ответ из API", sources: [], action: null } });
    }
    expect(route.request().postDataJSON()).toEqual({ question: "Who teaches my next class?" });
    return route.fulfill({ status: 503, json: { code: "model_unavailable", message: "Model down" } });
  });

  await page.goto("/ai");
  await expect(page.getByText("Спросите о расписании или книгах НТБ")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Чем помочь сегодня, Student\?/ })).toBeVisible();
  await expect(page.getByText(/Поиск по библиотеке НТБ — начните запрос/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "«Каталог:»", exact: true })).toHaveCount(0);

  const question = page.getByRole("textbox", { name: "Спросить помощника" });
  await question.fill("Во сколько начинается следующая пара?");
  await question.press("Enter");
  await expect(question).toBeDisabled();
  await expect(page.getByText("Помощник готовит ответ...")).toBeVisible();
  answer.resolve();
  await expect(page.getByText("Ответ из API")).toBeVisible();

  await switchLanguage(page, "en");
  await expect(page.getByText(/Library search — start your query/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "“Library:”", exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Ask the assistant" }).fill("Who teaches my next class?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const error = page.getByRole("alert").filter({ hasText: "The model is temporarily unavailable." });
  await expect(error).toBeVisible();
  await switchLanguage(page, "ru");
  await expect(page.getByText("Модель временно недоступна.")).toBeVisible();
});

test("sign-out and account switch isolate schedule and AI history and discard late responses", async ({ page, baseURL }) => {
  let activeAccount: "A" | "B" = "A";
  let logoutCalled = false;
  let assistantCalls = 0;
  const lateAssistantGate = createDeferred();
  const logoutGate = createDeferred();
  await page.clock.setFixedTime(new Date("2026-12-09T12:00:00Z"));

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
  await page.route("**/api/v1/me/calendar?*", route => route.fulfill({ json: {
    sources: { planner: "available", directory: "available", scheduling: "available" },
    items: [{
      kind: "lesson", sourceId: activeAccount === "A" ? "alice-lesson" : "bob-lesson",
      title: activeAccount === "A" ? "Лекция Алисы" : "Семинар Боба",
      startsAt: "2026-12-09T09:00:00+03:00", endsAt: "2026-12-09T10:30:00+03:00",
    }],
  } }));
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

  await page.getByRole("button", { name: /Профиль:/ }).click();
  await page.getByRole("dialog", { name: "Аккаунт" }).getByRole("button", { name: "Выйти", exact: true }).click();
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
  await page.getByLabel("Факультет").selectOption("ИУ");
  await page.getByLabel("Кафедра").selectOption("ИУ7");
  await expect(groupSelect).toBeEnabled();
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

  const submitSigninBox = await page.locator("form button[type='submit']").boundingBox();
  const signInBtnBox = await signInBtn.boundingBox();
  const forgotBtnBox = await forgotBtn.boundingBox();
  expect(signInBtnBox!.y).toBeGreaterThan(submitSigninBox!.y + submitSigninBox!.height - 1);
  expect(forgotBtnBox!.y).toBeGreaterThan(submitSigninBox!.y + submitSigninBox!.height - 1);

  await registerBtn.click();
  await expect(registerBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Регистрация в Burmalstu" })).toBeVisible();
  const submitRegisterBox = await page.locator("form button[type='submit']").boundingBox();
  const forgotBelowCreateBox = await forgotBtn.boundingBox();
  expect(forgotBelowCreateBox!.y).toBeGreaterThan(submitRegisterBox!.y + submitRegisterBox!.height - 1);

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
