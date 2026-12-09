import { expect, test } from "@playwright/test";

const room = "91aa9d0c-3a77-4ceb-bc48-739edca08923";
const path = `/live/join/${room}`;
const token = "test-invitation-token";
const translations = [
  {
    language: "RU",
    start: "Аудиолекции",
    invitation: "Ссылка-приглашение",
    invalidLink: "Введите полную ссылку-приглашение с этого портала.",
    open: "Открыть приглашение",
    joinPage: "Вход по приглашению",
    join: "Присоединиться",
    success: "Допуск подтверждён",
    offline: "Сервис лекций временно недоступен.",
    invalid: "Попросите новую ссылку у преподавателя.",
  },
  {
    language: "EN",
    start: "Audio lectures",
    invitation: "Invitation link",
    invalidLink: "Enter a full invitation link from this portal.",
    open: "Open invitation",
    joinPage: "Join by invitation",
    join: "Join",
    success: "Admission confirmed",
    offline: "The lecture service is temporarily unavailable.",
    invalid: "Ask the lecturer for a new invite link.",
  },
];

for (const copy of translations) {
  test(`${copy.language}: open an invitation and join with the service offline`, async ({
    page,
    baseURL,
  }) => {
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
    await expect(page.getByText(copy.success, { exact: true })).toBeVisible();
    expect(requests).toEqual([requests[0], requests[0]]);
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
