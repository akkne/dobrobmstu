import { expect, test } from "@playwright/test";

const room = "91aa9d0c-3a77-4ceb-bc48-739edca08923";
const path = `/live/join/${room}`;
const token = "test-invitation-token";
const translations = [
  {
    language: "RU",
    start: "Звонки",
    invitation: "Ссылка-приглашение",
    invalidLink: "Введите полную ссылку-приглашение с этого портала.",
    open: "Открыть приглашение",
    joinPage: "Вход по приглашению",
    join: "Присоединиться",
    waiting: "Преподаватель ещё не начал урок.",
    check: "Проверить снова",
    offline: "Сервис лекций временно недоступен.",
    invalid: "Попросите новую ссылку у преподавателя.",
  },
  {
    language: "EN",
    start: "Calls",
    invitation: "Invitation link",
    invalidLink: "Enter a full invitation link from this portal.",
    open: "Open invitation",
    joinPage: "Join by invitation",
    join: "Join",
    waiting: "The lecturer hasn’t started the lesson yet.",
    check: "Check again",
    offline: "The lecture service is temporarily unavailable.",
    invalid: "Ask the lecturer for a new invite link.",
  },
];

for (const copy of translations) {
  test(`${copy.language}: the calls logo opens the portal home`, async ({
    page,
    baseURL,
  }) => {
    await page.goto("/calls");
    await page.getByRole("button", { name: copy.language, exact: true }).click();
    await expect(page.getByRole("heading", { name: copy.start, exact: true })).toBeVisible();

    const home = new URL("/", baseURL);
    const logo = page.getByRole("link", { name: "Burmalstu", exact: true });
    await expect(logo).toHaveAttribute("href", "/");
    const navigation = page.waitForRequest(
      (request) => request.isNavigationRequest() && request.url() === home.href,
    );
    await logo.click();
    await navigation;
    await expect(page).toHaveURL(home.href);
  });

  test(`${copy.language}: retry an offline invitation, wait for the lesson, then join`, async ({
    page,
    baseURL,
  }) => {
    const sessionUser = {
      id: "af70d6b7-ffff-4402-b9f1-5a0ad4ece55a",
      displayName: "Student",
      role: "student",
    };
    const exampleRoom = {
      id: room,
      title: "Optics",
      state: "live",
      startedAt: "2026-01-01T10:00:00Z",
      endedAt: null,
      host: {
        id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
        displayName: "Lecturer",
      },
    };
    await page.route("**/api/v1/users/me", (route) =>
      route.fulfill({ json: sessionUser }),
    );
    await page.route("**/api/v1/live-rooms/" + room, (route) => {
      expect(route.request().headers()["x-live-admission"]).toBe("test-admission");
      return route.fulfill({ json: exampleRoom });
    });
    await page.route("**/participants", (route) =>
      route.fulfill({ json: { count: 0, items: [] } }),
    );
    await page.route("**/presence", (route) =>
      route.fulfill({ json: { expiresAt: "2099-01-01T00:00:00Z" } }),
    );
    await page.route("**/chat/messages*", (route) =>
      route.fulfill({ json: { items: [], hasMore: false } }),
    );
    await page.route("**/connections/*", (route) =>
      route.fulfill({ status: 409, json: { code: "publisher_unavailable" } }),
    );
    await page.goto("/");
    await page
      .getByRole("button", { name: copy.language, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: copy.start, exact: true }),
    ).toBeVisible();

    const requests: string[] = [];
    await page.route("**/admissions/*", async (route) => {
      requests.push(route.request().url());
      expect(route.request().method()).toBe("PUT");
      expect(route.request().headers()["accept-language"]).toBe(
        copy.language.toLowerCase(),
      );
      expect(route.request().postDataJSON()).toEqual({ token });
      if (requests.length === 1) {
        await route.abort("connectionrefused");
        return;
      }
      if (requests.length === 2) {
        await route.fulfill({ status: 409, json: { code: "room_not_started" } });
        return;
      }
      await route.fulfill({
        json: {
          admissionId: requests[0].split("/").pop(),
          admissionToken: "test-admission",
          expiresAt: "2099-01-01T10:00:00Z",
          room: {
            id: room,
            title: "Optics",
            state: "live",
            startedAt: "2026-01-01T10:00:00Z",
            endedAt: null,
            host: {
              id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
              displayName: "Lecturer",
            },
          },
        },
      });
    });

    const input = page.getByRole("textbox", { name: copy.invitation });
    await input.fill(`https://example.test${path}#invite=${token}`);
    await page.getByRole("button", { name: copy.open }).press("Enter");
    await expect(
      page.getByText(copy.invalidLink, { exact: true }),
    ).toBeVisible();
    await input.fill(`${baseURL}${path}#invite=${token}`);
    await page.getByRole("button", { name: copy.open }).press("Enter");
    await expect(page).toHaveURL(`${baseURL}${path}`);
    await expect(
      page.getByRole("heading", { name: copy.joinPage }),
    ).toBeVisible();
    expect(requests).toEqual([]);
    await page
      .getByRole("button", { name: copy.join, exact: true })
      .press("Enter");
    await expect(page.getByText(copy.offline, { exact: true })).toBeVisible();
    expect(requests).toHaveLength(1);
    await page.reload();
    await page.getByRole("button", { name: copy.join, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: copy.waiting })).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}${path}`);
    await page.getByRole("button", { name: copy.check }).click();
    await expect(
      page.getByRole("heading", { name: exampleRoom.title, exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(`${baseURL}${path}`);
    await expect(
      page.getByRole("heading", { name: exampleRoom.title, exact: true }),
    ).toBeVisible();
    expect(requests).toEqual([requests[0], requests[0], requests[0]]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test(`${copy.language}: opening a room without an invitation`, async ({
    page,
  }) => {
    await page.goto(path);
    await page
      .getByRole("button", { name: copy.language, exact: true })
      .click();
    await expect(page.getByText(copy.invalid, { exact: true })).toBeVisible();
  });
}
