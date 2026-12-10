import { expect, test } from "@playwright/test";

const account = {
  id: "cc01b835-f5e2-418f-84bc-ef41f36ae101",
  displayName: "Teacher",
  role: "teacher",
};
const student = {
  userId: "19a21576-2681-42ae-b52c-9bbc6dad509c",
  displayName: "Student",
  role: "listener",
  presence: "online",
  audio: "waiting",
};
const author = { userId: account.id, displayName: account.displayName };

for (const language of ["ru", "en"]) {
  test(`teacher opens an existing conference from their calendar in ${language}`, async ({ page }) => {
    const roomId = "d23fb3bd-2cac-82e4-9564-4a5955d33dd3";
    const path = `/api/v1/live-rooms/${roomId}`;
    const room = { id: roomId, title: "Algorithms", host: { id: account.id, displayName: account.displayName }, state: "live" };
    await page.route("**/api/v1/**", route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (pathname === "/api/v1/users/me") return route.fulfill({ json: account });
      if (pathname === path) {
        expect(request.method()).toBe("GET");
        return route.fulfill({ json: room });
      }
      if (pathname === path + "/presence") return route.fulfill({ json: { expiresAt: "2099-01-01T10:00:00Z" } });
      if (pathname === path + "/participants") return route.fulfill({ json: { count: 1, items: [{ ...student, ...author, role: "host" }] } });
      if (pathname === path + "/chat/messages") return route.fulfill({ json: { items: [], hasMore: false } });
      if (pathname === path + "/end") return route.fulfill({ json: { ...room, state: "ended" } });
      return route.fulfill({ status: 404, json: { code: "not_found" } });
    });

    await page.goto(`/live/join/${roomId}?from=teacher&lang=${language}`);
    await expect(page.getByRole("heading", { name: room.title })).toBeVisible();
    const end = language === "ru" ? "Завершить для всех" : "End for everyone";
    await page.getByRole("button", { name: end }).click();
    await page.getByRole("dialog").getByRole("button", { name: end, exact: true }).click();
    const back = language === "ru" ? "К расписанию преподавателя" : "Back to teaching schedule";
    await expect(page.getByRole("link", { name: back })).toHaveAttribute("href", "/teacher");
  });
}

const labels = [
  {
    lang: "RU",
    title: "Название лекции",
    start: "Начать лекцию",
    invite: "Пригласить",
    field: "Ссылка на урок",
    copy: "Скопировать ссылку",
    home: "На главную",
    roster: "Участники (2)",
    chat: "Чат",
    message: "Сообщение",
    send: "Отправить",
    retry: "Повторить",
    end: "Завершить для всех",
    ended: "Эфир завершён",
    remove: "Отключить",
    cancel: "Отмена",
    back: "Назад",
  },
  {
    lang: "EN",
    title: "Lecture title",
    start: "Start lecture",
    invite: "Invite",
    field: "Lesson link",
    copy: "Copy invite link",
    home: "Back to home",
    roster: "Participants (2)",
    chat: "Chat",
    message: "Message",
    send: "Send",
    retry: "Retry",
    end: "End for everyone",
    ended: "Lecture ended",
    remove: "Remove",
    cancel: "Cancel",
    back: "Back",
  },
];
for (const l of labels)
  test(
    l.lang +
      " teacher starts a lecture, retries a chat message and ends for everyone",
    async ({ page, context, baseURL }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      let roomId = "";
      let starts = 0;
      let presence = 0;
      await page.addInitScript(() => {
        sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
          access: "test-access",
          refresh: "test-refresh",
        }));
      });
      const sent: string[] = [];
      await page.route("**/api/v1/**", async (route) => {
        const url = new URL(route.request().url()),
          path = url.pathname,
          method = route.request().method();
        const json = (data: unknown, status = 200) =>
          route.fulfill({ json: data, status });
        if (path.endsWith("/users/me")) return json(account);
        expect(route.request().headers().authorization).toBe(
          "Bearer test-access",
        );
        if (path.endsWith("/live-rooms"))
          return json({ items: [], nextCursor: null });
        const data = {
          id: roomId,
          title: "Algorithms",
          host: { id: account.id, displayName: account.displayName },
          state: "live",
        };
        if (/^\/api\/v1\/live-rooms\/[\da-f-]+$/.test(path)) {
          if (method === "PUT") {
            starts++;
            roomId = path.split("/").pop()!;
            expect(route.request().postDataJSON()).toEqual({
              title: "Algorithms",
            });
          }
          return json({ ...data, id: roomId });
        }
        if (path.endsWith("/invitation")) return json({
          url: `${baseURL}/live/join/${roomId}#invite=token-${roomId}`,
          version: 1,
          expiresAt: "2099-01-01T10:00:00Z",
        });
        if (path.endsWith("/presence")) {
          if (method === "PUT") presence++;
          return json({ expiresAt: "2099-01-01T10:00:00Z" });
        }
        if (path.endsWith("/participants"))
          return json({
            count: 2,
            items: [
              {
                ...student,
                userId: account.id,
                displayName: account.displayName,
                role: "host",
              },
              student,
            ],
          });
        if (path.endsWith("/chat/messages"))
          return json({ items: [], hasMore: false });
        if (path.includes("/chat/messages/") && method === "PUT") {
          sent.push(path);
          if (sent.length === 1) return route.abort("connectionreset");
          return json(
            {
              id: "1e1ea3cd-e593-4bb7-ac3b-f5bd4128ae64",
              roomId,
              clientMessageId: path.split("/").pop(),
              seq: 1,
              author,
              text: "Questions?",
              sentAt: "2026-01-01T10:00:00Z",
            },
            201,
          );
        }
        if (path.endsWith("/end")) return json({ ...data, state: "ended" });
        return json({ code: "not_found" }, 404);
      });
      await page.goto("/");
      await page.getByRole("button", { name: l.lang, exact: true }).click();
      await page.getByLabel(l.title).fill("Algorithms");
      await page.getByRole("button", { name: l.start }).click();
      await expect(
        page.getByRole("heading", { name: "Algorithms" }),
      ).toBeVisible();
      const firstCall = `${baseURL}/live/join/${roomId}`;
      await expect(page).toHaveURL(firstCall);
      await page.reload();
      await expect(page).toHaveURL(firstCall);
      await expect(page.getByRole("heading", { name: "Algorithms" })).toBeVisible();
      expect(starts).toBe(1);
      expect(presence).toBeGreaterThanOrEqual(2);
      await page.getByRole("button", { name: l.invite, exact: true }).click();
      const invitation = `${firstCall}#invite=token-${roomId}`;
      await expect(page.getByRole("textbox", { name: l.field })).toHaveValue(invitation);
      await page.getByRole("button", { name: l.copy }).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(invitation);
      await page.getByRole("button", { name: l.back, exact: true }).click();
      await page.getByRole("button", { name: l.roster }).click();
      await page.getByRole("button", { name: l.remove + " Student" }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: l.cancel })
        .click();
      await page.getByRole("button", { name: l.back, exact: true }).click();
      await page.getByRole("button", { name: l.chat, exact: true }).click();
      await page.getByRole("textbox", { name: l.message }).fill("Questions?");
      await page.getByRole("button", { name: l.send }).click();
      await page.getByRole("button", { name: l.retry }).click();
      await expect(
        page.locator("article").getByText("Teacher", { exact: true }),
      ).toBeVisible();
      expect(sent).toHaveLength(2);
      expect(sent[0]).toBe(sent[1]);
      await page.getByRole("button", { name: l.back, exact: true }).click();
      await page.getByRole("button", { name: l.end }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: l.end })
        .click();
      await expect(page.getByRole("heading", { name: l.ended })).toBeVisible();
      await page.getByRole("link", { name: l.home }).click();
      await page.getByLabel(l.title).fill("Algorithms");
      await page.getByRole("button", { name: l.start }).click();
      await expect(page.getByRole("heading", { name: "Algorithms" })).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/live/join/${roomId}`);
      expect(page.url()).not.toBe(firstCall);
      expect(starts).toBe(2);
    },
  );

test("chat pages remain ordered and a draft survives language and panel changes", async ({
  page,
}) => {
  const roomId = "cd139300-35d6-4f71-9998-48ad74857e5d";
  const room = {
    id: roomId,
    title: "Seminar",
    state: "live",
    host: { id: account.id, displayName: account.displayName },
  };
  const entry = (seq: number) => ({
    id: "ba35d50f-a243-4c43-b2a6-" + String(seq).padStart(12, "0"),
    roomId,
    clientMessageId: "614c28a4-b85e-40be-b215-" + String(seq).padStart(12, "0"),
    seq,
    author: { userId: student.userId, displayName: "Student" },
    text: "Question " + seq,
    sentAt: "2026-01-01T10:00:00Z",
  });
  let next = false;
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    const json = (data: unknown) => route.fulfill({ json: data });
    if (path.endsWith("/users/me")) return json(account);
    if (path.endsWith("/live-rooms"))
      return json({ items: [room], nextCursor: null });
    if (path.endsWith(roomId)) return json(room);
    if (path.endsWith("/presence"))
      return json({ expiresAt: "2099-01-01T00:00:00Z" });
    if (path.endsWith("/participants"))
      return json({ count: 1, items: [student] });
    if (path.endsWith("/chat/messages")) {
      if (url.searchParams.has("beforeSeq"))
        return json({ items: [entry(1)], hasMore: false });
      if (!url.searchParams.has("afterSeq"))
        return json({ items: [entry(2)], hasMore: true });
      const cursor = Number(url.searchParams.get("afterSeq"));
      if (next && cursor === 2)
        return json({ items: [entry(3)], hasMore: true });
      if (next && cursor === 3)
        return json({ items: [entry(4)], hasMore: false });
      return json({ items: [], hasMore: false });
    }
    return route.fulfill({ status: 404, json: { code: "not_found" } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await page.getByRole("button", { name: "Return to lecture" }).click();
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Earlier messages" }).click();
  await expect(page.locator("article p")).toHaveText([
    "Question 1",
    "Question 2",
  ]);
  await page.getByRole("textbox", { name: "Message" }).fill("Unsent draft");
  await page.getByRole("button", { name: "RU", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Сообщение" })).toHaveValue(
    "Unsent draft",
  );
  await page.getByRole("button", { name: "Назад", exact: true }).click();
  next = true;
  await page.getByRole("button", { name: "Чат (2)", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Сообщение" })).toHaveValue(
    "Unsent draft",
  );
  await expect(page.locator("article p")).toHaveText([
    "Question 1",
    "Question 2",
    "Question 3",
    "Question 4",
  ]);
});
