import { expect, test } from "@playwright/test";

const teacher = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "Lecturer",
  role: "teacher",
};
const activeId = "00000000-0000-4000-8000-000000000002";
const title = "Optics";
const words = [
  {
    lang: "RU",
    title: "Название лекции",
    create: "Создать ссылку на урок",
    field: "Ссылка на урок",
    copy: "Скопировать ссылку",
    rotate: "Заменить ссылку",
    start: "Начать урок",
    resume: "Вернуться в лекцию",
    prepared: "Подготовленные уроки",
    active: "У вас уже есть открытый эфир.",
    error: "Сервис временно недоступен.",
  },
  {
    lang: "EN",
    title: "Lecture title",
    create: "Create lesson link",
    field: "Lesson link",
    copy: "Copy invite link",
    rotate: "Replace invite link",
    start: "Start lesson",
    resume: "Return to lecture",
    prepared: "Prepared lessons",
    active: "You already have an open lecture.",
    error: "The service is temporarily unavailable.",
  },
];

for (const w of words) {
  test(
    w.lang + " prepares, recovers, renews and starts the same lesson",
    async ({ page, context, baseURL }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      let id = "";
      let attempts = 0;
      let version = 1;
      let expired = false;
      let active = false;
      let started = false;
      const url = () =>
        baseURL + "/live/join/" + id + "#invite=synthetic-" + version;
      const room = () => ({
        id,
        title,
        host: teacher,
        state: started ? "live" : "prepared",
      });
      const invite = () => ({
        url: url(),
        version,
        expiresAt: new Date(
          Date.now() + (expired ? -1 : 86400000),
        ).toISOString(),
      });
      await page.route("**/api/v1/**", async (route) => {
        const parsed = new URL(route.request().url());
        const path = parsed.pathname;
        const method = route.request().method();
        const json = (data: unknown, status = 200) =>
          route.fulfill({ json: data, status });
        if (path.endsWith("/users/me")) return json(teacher);
        if (path.endsWith("/live-rooms")) {
          if (!id) return json({ items: [], nextCursor: null });
          if (!parsed.searchParams.has("cursor"))
            return json({
              items: [room()],
              nextCursor: "second+page",
            });
          expect(parsed.searchParams.get("cursor")).toBe("second+page");
          return json({
            items: active
              ? [{ ...room(), id: activeId, state: "live", title: "Algebra" }]
              : [],
            nextCursor: null,
          });
        }
        if (path.endsWith("/prepare")) {
          const requestedId = path.split("/").at(-2)!;
          expect(method).toBe("PUT");
          expect(route.request().postDataJSON()).toEqual({ title });
          attempts++;
          if (attempts === 1) {
            id = requestedId;
            return route.abort("connectionreset");
          }
          expect(requestedId).toBe(id);
          return json(room());
        }
        if (path.endsWith("/invitation/rotate")) {
          expect(route.request().postDataJSON()).toEqual({
            expectedVersion: version,
          });
          version++;
          expired = false;
          return json(invite());
        }
        if (path.endsWith("/invitation")) return json(invite());
        if (path.endsWith("/" + id)) {
          if (method === "PUT") {
            expect(route.request().postDataJSON()).toEqual({ title });
            if (active) return json({ code: "active_room_exists" }, 409);
            started = true;
          }
          return json(room());
        }
        if (path.endsWith("/participants"))
          return json({ items: [], count: 0 });
        if (path.endsWith("/presence"))
          return json({ expiresAt: invite().expiresAt });
        if (path.endsWith("/chat/messages"))
          return json({ items: [], hasMore: false });
        return json({ code: "unavailable" }, 503);
      });
      await page.goto("/calls");
      await page.getByRole("button", { name: w.lang, exact: true }).click();
      await page.getByLabel(w.title).fill(title);
      const prepare = page.getByRole("button", { name: w.create });
      await prepare.click();
      await expect(page.getByRole("alert").filter({ hasText: w.error })).toBeVisible();
      await prepare.click();
      const field = page.getByRole("textbox", { name: w.field, exact: true });
      await expect(field).toHaveValue(url());
      const roomUrl = `${baseURL}/live/join/${id}`;
      await expect(page).toHaveURL(roomUrl);
      expect(started).toBe(false);
      await page.getByRole("button", { name: w.copy }).click();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(url());
      active = true;
      await page.reload();
      await expect(field).toHaveValue(url());
      await page.getByRole("button", { name: w.start, exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: w.active })).toBeVisible();
      await page.goto("/calls");
      await expect(page.getByRole("button", { name: w.resume })).toBeVisible();
      await expect(page.getByRole("heading", { name: w.prepared })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
      await page.goto(roomUrl);
      active = false;
      expired = true;
      await page.reload();
      await page.getByRole("button", { name: w.rotate }).click();
      await expect(field).toHaveValue(
        url().replace("synthetic-1", "synthetic-2"),
      );
      expect(version).toBe(2);
      await page.getByRole("button", { name: w.start, exact: true }).click();
      await expect(field).toBeHidden();
      await expect(page).toHaveURL(roomUrl);
      await expect(
        page.getByRole("heading", { name: title, level: 1 }),
      ).toBeVisible();
      expect(started).toBe(true);
    },
  );
}
