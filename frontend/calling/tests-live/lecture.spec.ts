import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

type Credentials = { email: string; password: string };
type Account = Credentials & { id: string; displayName: string };
const api = "/api/v1";

async function loginApi(
  request: APIRequestContext,
  user: Credentials,
): Promise<string> {
  const response = await request.post(api + "/session", {
    data: { login: user.email, password: user.password },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).accessToken;
}

async function createAccount(
  request: APIRequestContext,
  token: string,
  role: string,
): Promise<Account> {
  const email = `lecture-${randomUUID()}@example.test`;
  const password = randomUUID();
  const displayName = role === "teacher" ? "Lecturer E2E" : "Student E2E";
  const created = await request.post(api + "/admin/users", {
    headers: { Authorization: "Bearer " + token },
    data: { email, password, displayName, role },
  });
  expect(created.status()).toBe(201);
  return { email, password, displayName, id: (await created.json()).id };
}

async function loginUi(page: Page, user: Credentials): Promise<void> {
  await page.getByRole("button", { name: "Войти в портал" }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Пароль", { exact: true }).fill(user.password);
  await page.locator("form").getByRole("button", { name: "Войти", exact: true }).click();
}

async function observeAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const events: string[] = [];
    Object.defineProperty(window, "lectureTestMediaEvents", { value: events });
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Native {
      constructor(config?: RTCConfiguration) {
        super(config);
        events.push("peer created");
        this.addEventListener("icegatheringstatechange", () =>
          events.push("gathering " + this.iceGatheringState),
        );
        this.addEventListener("connectionstatechange", () =>
          events.push("connection " + this.connectionState),
        );
        this.addEventListener("icecandidate", (e) =>
          events.push("candidate " + (e.candidate?.type ?? "complete")),
        );
        this.addEventListener("icecandidateerror", (e) =>
          events.push("ICE error " + e.errorCode),
        );
        this.addEventListener("signalingstatechange", () =>
          events.push("signal " + this.signalingState),
        );
      }
    };
  });
}
async function mediaDiagnostics(page: Page) {
  return page.evaluate(() => ({
    events: Reflect.get(window, "lectureTestMediaEvents"),
    tracks:
      document.querySelector("audio")?.srcObject instanceof MediaStream
        ? (document.querySelector("audio")?.srcObject as MediaStream)
            .getAudioTracks()
            .map((t) => ({ ready: t.readyState, muted: t.muted }))
        : [],
    ui: document.querySelector('section[aria-label="Звук"] [role="status"]')
      ?.textContent,
  }));
}
async function receivedAudioEnergy(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const element = document.querySelector("audio");
    if (
      !element ||
      element.paused ||
      !(element.srcObject instanceof MediaStream)
    )
      return 0;
    const context = new AudioContext();
    try {
      await context.resume();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(element.srcObject).connect(analyser);
      let energy = 0;
      const samples = new Float32Array(analyser.fftSize);
      for (let frame = 0; frame < 20; frame++) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        analyser.getFloatTimeDomainData(samples);
        for (const sample of samples) energy += sample * sample;
      }
      return energy;
    } finally {
      await context.close();
    }
  });
}

test("lecturer and student hear audio, share messages, remove and readmit a participant", async ({
  page: teacherPage,
  browser,
  request,
  baseURL,
}) => {
  const adminEmail = process.env.LIVE_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.LIVE_TEST_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword)
    throw new Error("Set LIVE_TEST_ADMIN_EMAIL and LIVE_TEST_ADMIN_PASSWORD.");
  const admin = await loginApi(request, {
    email: adminEmail,
    password: adminPassword,
  });
  const accounts: Account[] = [];
  const listener = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
  });
  const studentPage = await listener.newPage();
  await observeAudio(teacherPage);
  await observeAudio(studentPage);
  let roomPath = "";
  let teacherBearer = "";
  try {
    const teacher = await createAccount(request, admin, "teacher");
    accounts.push(teacher);
    const student = await createAccount(request, admin, "student");
    accounts.push(student);
    teacherBearer = await loginApi(request, teacher);
    const studentBearer = await loginApi(request, student);
    const title = "Оптика " + randomUUID().slice(0, 8);
    await teacherPage
      .context()
      .grantPermissions(["microphone", "clipboard-read", "clipboard-write"]);
    await teacherPage.goto("/calls");
    await loginUi(teacherPage, teacher);
    await teacherPage.getByLabel("Название лекции").fill(title);
    await teacherPage.getByRole("button", { name: "Начать лекцию" }).click();
    await teacherPage.getByRole("button", { name: /^Участники/ }).click();
    await teacherPage
      .getByRole("button", { name: "Скопировать ссылку", exact: true })
      .click();
    await expect(teacherPage.getByText("Ссылка скопирована")).toBeVisible();
    const invitation = await teacherPage.evaluate(() =>
      navigator.clipboard.readText(),
    );
    const roomId = new URL(invitation).pathname.split("/").pop();
    roomPath = `${api}/live-rooms/${roomId}`;
    const hidden = await request.get(roomPath + "/participants", {
      headers: { Authorization: "Bearer " + studentBearer },
    });
    expect(hidden.status()).toBe(404);

    await studentPage.goto(invitation);
    await loginUi(studentPage, student);
    await studentPage
      .getByRole("button", { name: "Присоединиться", exact: true })
      .click();
    await expect(
      teacherPage.getByText(student.displayName, { exact: true }),
    ).toBeVisible();
    await expect(
      studentPage.getByRole("button", { name: /Участники.*2/ }),
    ).toBeVisible();

    await teacherPage.getByRole("button", { name: /^Чат/ }).click();
    await studentPage.getByRole("button", { name: /^Чат/ }).click();
    await studentPage
      .getByLabel("Сообщение", { exact: true })
      .fill("Первый вопрос");
    await studentPage
      .getByRole("button", { name: "Отправить", exact: true })
      .click();
    await expect(
      teacherPage.getByText("Первый вопрос", { exact: true }),
    ).toBeVisible();
    const authorHeaders = { Authorization: "Bearer " + teacherBearer };
    const message = roomPath + "/chat/messages/" + randomUUID();
    for (const status of [201, 200]) {
      const result = await request.put(message, {
        headers: authorHeaders,
        data: { text: "Повтор команды" },
      });
      expect(result.status()).toBe(status);
    }
    const conflict = await request.put(message, {
      headers: authorHeaders,
      data: { text: "Другой текст" },
    });
    expect(conflict.status()).toBe(409);
    await expect(
      studentPage.getByText("Повтор команды", { exact: true }),
    ).toHaveCount(1);

    const publish = teacherPage.getByRole("button", {
      name: /Включить микрофон|Начать передачу|Передавать звук/,
    });
    await publish.first().click();
    await studentPage
      .getByRole("button", { name: "Слушать лекцию", exact: true })
      .click();
    try {
      await expect
        .poll(() => receivedAudioEnergy(studentPage), { timeout: 35_000 })
        .toBeGreaterThan(0.01);
    } catch (error) {
      console.info(
        "Teacher media",
        await mediaDiagnostics(teacherPage),
        "Student media",
        await mediaDiagnostics(studentPage),
      );
      throw error;
    }

    await teacherPage.getByRole("button", { name: "Передавать звук вкладки", exact: true }).click();
    await expect(teacherPage.getByRole("button", { name: "Переключиться на микрофон", exact: true })).toBeVisible();
    await expect.poll(() => receivedAudioEnergy(studentPage), { timeout: 15_000 }).toBeGreaterThan(0.01);
    await teacherPage.getByRole("button", { name: "Переключиться на микрофон", exact: true }).click();
    await expect.poll(() => receivedAudioEnergy(studentPage), { timeout: 15_000 }).toBeGreaterThan(0.01);

    await teacherPage.getByRole("button", { name: /^Участники/ }).click();
    await teacherPage
      .getByRole("button", { name: "Отключить " + student.displayName })
      .click();
    await teacherPage
      .getByRole("dialog")
      .getByRole("button", { name: "Отключить", exact: true })
      .click();
    await expect(
      studentPage.getByText("Вас отключил преподаватель"),
    ).toBeVisible();
    await expect.poll(() => receivedAudioEnergy(studentPage)).toBe(0);
    const blocked = await request.put(
      roomPath + "/admissions/" + randomUUID(),
      {
        headers: { Authorization: "Bearer " + studentBearer },
        data: {
          token: new URLSearchParams(new URL(invitation).hash.slice(1)).get(
            "invite",
          ),
        },
      },
    );
    expect(blocked.status()).toBe(403);

    await teacherPage
      .getByRole("button", { name: "Отключённые", exact: true })
      .click();
    await teacherPage
      .getByRole("button", { name: "Скопировать ссылку для возврата" })
      .click();
    await expect
      .poll(() => teacherPage.evaluate(() => navigator.clipboard.readText()))
      .not.toBe(invitation);
    await studentPage.goto(
      await teacherPage.evaluate(() => navigator.clipboard.readText()),
    );
    await studentPage
      .getByRole("button", { name: "Присоединиться", exact: true })
      .click();
    await expect(
      studentPage.getByRole("button", { name: /Участники.*2/ }),
    ).toBeVisible();
    await teacherPage
      .getByRole("button", { name: "Завершить для всех", exact: true })
      .click();
    await teacherPage
      .getByRole("dialog")
      .getByRole("button", { name: "Завершить для всех", exact: true })
      .click();
    await expect(
      studentPage.getByText("Эфир завершён", { exact: true }).first(),
    ).toBeVisible();
  } finally {
    await listener.close();
    if (roomPath && teacherBearer)
      await request.put(roomPath + "/end", {
        headers: { Authorization: "Bearer " + teacherBearer },
      });
    for (const account of accounts)
      await request.delete(api + "/admin/users/" + account.id, {
        headers: { Authorization: "Bearer " + admin },
      });
  }
});

test("mobile English interface replaces an invitation and lets the lecturer return after leaving", async ({
  browser,
  request,
  baseURL,
}) => {
  const email = process.env.LIVE_TEST_ADMIN_EMAIL,
    password = process.env.LIVE_TEST_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error("Provide the live SSO administrator environment.");
  const admin = await loginApi(request, { email, password });
  const accounts: Account[] = [];
  const permissions = ["clipboard-read", "clipboard-write"];
  const host = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    viewport: { width: 360, height: 740 },
    permissions,
  });
  const listener = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    viewport: { width: 360, height: 740 },
  });
  const page = await host.newPage(),
    studentPage = await listener.newPage();
  let apiRoom = "",
    bearer = "";
  async function signInEn(tab: Page, account: Account) {
    await tab.getByRole("button", { name: "EN", exact: true }).click();
    await tab.getByRole("button", { name: "Sign in to the portal", exact: true }).click();
    await tab.getByLabel("Email", { exact: true }).fill(account.email);
    await tab.getByLabel("Password", { exact: true }).fill(account.password);
    await tab.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
  }
  try {
    const teacher = await createAccount(request, admin, "teacher");
    accounts.push(teacher);
    const student = await createAccount(request, admin, "student");
    accounts.push(student);
    bearer = await loginApi(request, teacher);
    await page.goto("/calls");
    await signInEn(page, teacher);
    await page.getByLabel("Lecture title").fill("Mobile lecture");
    await page.getByRole("button", { name: "Start lecture" }).click();
    await page.getByRole("button", { name: /^Participants/ }).click();
    await page
      .getByRole("button", { name: "Copy invite link", exact: true })
      .click();
    await expect(page.getByText("Link copied")).toBeVisible();
    const oldLink = await page.evaluate(() => navigator.clipboard.readText());
    apiRoom = api + "/live-rooms/" + new URL(oldLink).pathname.split("/").pop();
    await page
      .getByRole("button", { name: "Replace invite link", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Replace invite link" })
      .click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .not.toBe(oldLink);
    const newLink = await page.evaluate(() => navigator.clipboard.readText());
    await studentPage.goto(oldLink);
    await signInEn(studentPage, student);
    await studentPage
      .getByRole("button", { name: "Join", exact: true })
      .click();
    await expect(
      studentPage.getByText("Ask the lecturer for a new invite link."),
    ).toBeVisible();
    await studentPage.goto(newLink);
    await studentPage
      .getByRole("button", { name: "Join", exact: true })
      .click();
    await expect(
      studentPage.getByRole("button", { name: /Participants.*2/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page
      .getByRole("button", { name: "Leave lecture", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Leave lecture", exact: true })
      .click();
    await expect(page.getByText("You left the lecture")).toBeVisible();
    await page.getByRole("link", { name: "Back to home" }).click();
    await page.getByRole("button", { name: "Return to lecture" }).click();
    await expect(
      page.getByRole("heading", { name: "Mobile lecture" }),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Participants/ }).click();
    await page
      .getByRole("button", { name: "Remove " + student.displayName })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Remove", exact: true })
      .click();
    await expect(
      studentPage.getByRole("heading", { name: "The lecturer removed you" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Removed participants", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Copy personal rejoin link", exact: true })
      .click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .not.toBe(newLink);
    const personal = await page.evaluate(() => navigator.clipboard.readText());
    await studentPage.goto(personal);
    await studentPage
      .getByRole("button", { name: "Join", exact: true })
      .click();
    await expect(
      studentPage.getByRole("button", { name: /Participants.*2/ }),
    ).toBeVisible();
    await studentPage.reload();
    await expect(
      studentPage.getByRole("heading", { name: "Mobile lecture" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await studentPage
      .getByRole("button", { name: "Leave lecture", exact: true })
      .click();
    await studentPage
      .getByRole("dialog")
      .getByRole("button", { name: "Leave lecture", exact: true })
      .click();
    await expect(studentPage.getByText("You left the lecture")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Participants.*1/ }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "End for everyone", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "End for everyone", exact: true })
      .click();
    await expect(
      page.getByText("Lecture ended", { exact: true }),
    ).toBeVisible();
  } finally {
    await host.close();
    await listener.close();
    if (apiRoom && bearer)
      await request.put(apiRoom + "/end", {
        headers: { Authorization: "Bearer " + bearer },
      });
    for (const account of accounts)
      await request.delete(api + "/admin/users/" + account.id, {
        headers: { Authorization: "Bearer " + admin },
      });
  }
});

test("lecturer shares a lesson link before starting and a waiting student joins after reload", async ({
  page: teacherPage,
  browser,
  request,
  baseURL,
}) => {
  const email = process.env.LIVE_TEST_ADMIN_EMAIL;
  const password = process.env.LIVE_TEST_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error("Provide the live SSO administrator environment.");

  const admin = await loginApi(request, { email, password });
  const accounts: Account[] = [];
  const listener = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
  });
  const studentPage = await listener.newPage();
  let apiRoom = "";
  let teacherBearer = "";
  try {
    const teacher = await createAccount(request, admin, "teacher");
    accounts.push(teacher);
    const student = await createAccount(request, admin, "student");
    accounts.push(student);
    teacherBearer = await loginApi(request, teacher);
    const title = "Акустика " + randomUUID().slice(0, 8);

    await teacherPage
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await teacherPage.goto("/calls");
    await loginUi(teacherPage, teacher);
    await expect(teacherPage.getByLabel("Название лекции")).toBeVisible();
    await teacherPage.getByRole("button", { name: "EN", exact: true }).click();
    await expect(
      teacherPage.getByRole("button", {
        name: "Create lesson link",
        exact: true,
      }),
    ).toBeVisible();
    await teacherPage.getByRole("button", { name: "RU", exact: true }).click();
    await teacherPage.getByLabel("Название лекции").fill(title);
    await teacherPage
      .getByRole("button", { name: "Создать ссылку на урок", exact: true })
      .click();
    const linkInput = teacherPage.getByLabel("Ссылка на урок", { exact: true });
    await expect(linkInput).toBeVisible();
    const invitation = await linkInput.inputValue();
    const url = new URL(invitation);
    expect(url.origin).toBe(new URL(baseURL!).origin);
    expect(url.hash).toMatch(/^#invite=.+/);
    apiRoom = api + "/live-rooms/" + url.pathname.split("/").pop();
    await teacherPage
      .getByRole("button", { name: "Скопировать ссылку", exact: true })
      .click();
    await expect
      .poll(() => teacherPage.evaluate(() => navigator.clipboard.readText()))
      .toBe(invitation);

    await teacherPage.reload();
    await expect(linkInput).toHaveValue(invitation);
    await studentPage.goto(invitation);
    await loginUi(studentPage, student);
    await studentPage
      .getByRole("button", { name: "Присоединиться", exact: true })
      .click();
    await expect(
      studentPage.getByText("Преподаватель ещё не начал урок.", {
        exact: true,
      }),
    ).toBeVisible();
    await studentPage.getByRole("button", { name: "EN", exact: true }).click();
    const checkAgain = studentPage.getByRole("button", {
      name: "Check again",
      exact: true,
    });
    await expect(checkAgain).toBeVisible();
    await studentPage.reload();
    await studentPage
      .getByRole("button", { name: "Join", exact: true })
      .click();
    await expect(
      studentPage.getByText("The lecturer hasn’t started the lesson yet.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(checkAgain).toBeVisible();

    await teacherPage
      .getByRole("button", { name: "Начать урок", exact: true })
      .click();
    await expect(
      teacherPage.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await checkAgain.click();
    await expect(
      studentPage.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      studentPage.getByRole("button", { name: /Participants.*2/ }),
    ).toBeVisible();
  } finally {
    await listener.close();
    if (apiRoom && teacherBearer)
      await request.put(apiRoom + "/end", {
        headers: { Authorization: "Bearer " + teacherBearer },
      });
    for (const account of accounts)
      await request.delete(api + "/admin/users/" + account.id, {
        headers: { Authorization: "Bearer " + admin },
      });
  }
});

test("camera video travels over QUIC and stops for a removed listener", async ({
  page: teacherPage,
  browser,
  request,
  baseURL,
}) => {
  const adminEmail = process.env.LIVE_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.LIVE_TEST_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword)
    throw new Error("Set LIVE_TEST_ADMIN_EMAIL and LIVE_TEST_ADMIN_PASSWORD.");
  const admin = await loginApi(request, { email: adminEmail, password: adminPassword });
  const accounts: Account[] = [];
  const listener = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
  const studentPage = await listener.newPage();
  let roomPath = "";
  let owner = "";
  try {
    const teacher = await createAccount(request, admin, "teacher");
    accounts.push(teacher);
    const student = await createAccount(request, admin, "student");
    accounts.push(student);
    owner = await loginApi(request, teacher);
    const signedIn = await listener.request.post(api + "/session", {
      data: { login: student.email, password: student.password },
    });
    expect(signedIn.status()).toBe(200);
    const studentToken = (await signedIn.json()).accessToken;
    const hostHeaders = { Authorization: "Bearer " + owner };
    await teacherPage.context().grantPermissions(["camera"]);
    const title = "Камера " + randomUUID();
    await teacherPage.goto("/calls");
    await loginUi(teacherPage, teacher);
    await teacherPage.getByLabel("Название лекции").fill(title);
    await teacherPage.getByRole("button", { name: "Начать лекцию" }).click();
    await expect(teacherPage.getByRole("button", { name: "Включить камеру" })).toBeVisible();
    const rooms = await request.get(api + "/live-rooms", { headers: hostHeaders });
    expect(rooms.status()).toBe(200);
    const created = (await rooms.json()).items.find((room: { title: string }) => room.title === title);
    expect(created).toBeDefined();
    roomPath = api + "/live-rooms/" + created.id;
    const invitation = await request.get(roomPath + "/invitation", { headers: hostHeaders });
    expect(invitation.status()).toBe(200);
    expect((await request.post(roomPath + "/camera/ticket", {
      headers: { Authorization: "Bearer " + studentToken },
    })).status()).toBe(404);

    await studentPage.goto((await invitation.json()).url);
    await studentPage.getByRole("button", { name: "Присоединиться", exact: true }).click();
    await expect(studentPage.getByText("Ожидаем видео ведущего")).toBeVisible();
    await expect(studentPage.getByRole("button", { name: "Включить камеру" })).toHaveCount(0);

    // Deny the first permission request, then exercise the real fake camera.
    await teacherPage.evaluate(() => {
      const media = navigator.mediaDevices;
      const capture = media.getUserMedia.bind(media);
      media.getUserMedia = () => {
        media.getUserMedia = capture;
        return Promise.reject(new DOMException("Test permission denial", "NotAllowedError"));
      };
    });
    const on = teacherPage.getByRole("button", { name: "Включить камеру" });
    await on.click();
    await expect(teacherPage.getByRole("region", { name: "Видео" }).getByRole("alert"))
      .toContainText("Не удалось открыть камеру");
    await teacherPage.getByRole("button", { name: "EN", exact: true }).click();
    await expect(teacherPage.getByRole("region", { name: "Video" }).getByRole("alert"))
      .toContainText("Could not open the camera");

    const issued = teacherPage.waitForResponse(
      (response) => response.url().endsWith(roomPath + "/camera/ticket"),
    );
    const renewed = teacherPage.waitForResponse(
      (response) => response.url().includes(roomPath + "/camera/") && response.url().endsWith("/lease"),
    );
    await teacherPage.getByRole("button", { name: "Turn on camera" }).click();
    const ticket = await (await issued).json();
    const local = teacherPage.getByLabel("Camera preview");
    await expect(local).toBeVisible();
    const trackState = () => local.evaluate((element) => {
      const stream = (element as HTMLVideoElement).srcObject;
      return stream instanceof MediaStream
        ? stream.getTracks().map((track) => track.kind + ":" + track.readyState)
        : [];
    });
    expect(await trackState()).toEqual(["video:live"]);
    const canvas = studentPage.getByRole("img", { name: "Видео ведущего" });
    await expect(canvas).toBeVisible();
    const pixelSignature = () => studentPage.locator("canvas[role=img]").evaluate((element) => {
      if (!(element instanceof HTMLCanvasElement)) return "";
      const buffer = element.getContext("2d")?.getImageData(0, 0, element.width, element.height).data;
      return buffer?.filter((_, index) => index % 257 === 0).join(",") ?? "";
    });
    const first = await pixelSignature();
    expect(first).toMatch(/[1-9]/);
    await expect.poll(pixelSignature).not.toBe(first);
    const replayed = await teacherPage.evaluate(async ({ url, certificateHash }) => {
      const replay = new WebTransport(url, {
        serverCertificateHashes: [{ algorithm: "sha-256", value: Uint8Array.from(atob(certificateHash), (digit) => digit.charCodeAt(0)) }],
      });
      void replay.closed.catch(() => {});
      try {
        await replay.ready;
        return true;
      } catch {
        return false;
      } finally {
        replay.close();
      }
    }, ticket);
    expect(replayed).toBe(false);
    expect((await renewed).status()).toBe(204);

    await studentPage.getByRole("button", { name: "EN", exact: true }).click();
    const picture = studentPage.getByRole("img", { name: "Presenter video" });
    await expect(picture).toBeVisible();
    await teacherPage.getByRole("button", { name: "Turn off camera" }).click();
    await expect(picture).toBeHidden();
    await expect(studentPage.getByText("Waiting for presenter video")).toBeVisible();
    await expect.poll(trackState).toEqual([]);

    await teacherPage.getByRole("button", { name: "RU", exact: true }).click();
    await on.click();
    await expect(teacherPage.getByLabel("Предпросмотр камеры")).toBeVisible();
    await expect(picture).toBeVisible();
    const kicked = await request.delete(roomPath + "/participants/" + student.id, { headers: hostHeaders });
    expect([202, 204]).toContain(kicked.status());
    await expect(picture).toBeHidden();
    await expect(teacherPage.getByLabel("Предпросмотр камеры")).toBeVisible();
  } finally {
    await listener.close();
    if (roomPath && owner)
      await request.put(roomPath + "/end", { headers: { Authorization: "Bearer " + owner } });
    for (const account of accounts)
      await request.delete(api + "/admin/users/" + account.id, {
        headers: { Authorization: "Bearer " + admin },
      });
  }
});
