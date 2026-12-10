import { expect, test } from "@playwright/test";
import { switchLanguage, switchTheme } from "./helpers";

const ALL_STATIC_ROUTES = [
  "/",
  "/calendar",
  "/study",
  "/curriculum",
  "/grades",
  "/ai",
  "/messages",
  "/university",
  "/news",
  "/planner",
  "/lead",
  "/room/637k",
  "/rooms",
  "/navigation",
  "/requests",
  "/tickets",
  "/search",
  "/profile",
  "/settings",
  "/auth",
  "/admin",
] as const;

test.describe("Burmalstu LKS Portal E2E", () => {
  test("renders all 21 routes without uncaught page errors or horizontal overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    for (const route of ALL_STATIC_ROUTES) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Horizontal overflow detected on ${route}`).toBe(false);
    }

    expect(errors).toEqual([]);
  });

  test("uses the selected theme and the translated home name across the portal", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const html = page.locator("html");
    const nav = page.getByRole("navigation", { name: /Основная навигация|Main navigation/ });
    await expect(page.getByRole("heading", { name: /Привет/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Главная", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Burmalstu, Главная" })).toBeVisible();

    const header = page.locator("header").first();
    await expect(header.getByRole("button", { name: /Другие разделы|More sections/i })).toHaveCount(0);
    await expect(
      header.getByRole("button", { name: /Переключить тему|Toggle color theme|Переключить язык|Switch interface language/i }),
    ).toHaveCount(0);

    await switchTheme(page, "dark");
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(4, 7, 12)");

    await page.getByRole("button", { name: "Поиск по порталу", exact: true }).click();
    const search = page.getByRole("dialog", { name: "Поиск по порталу" });
    await search.getByRole("searchbox", { name: "Название занятия или раздела" }).fill("Главная");
    await expect(search.getByRole("button", { name: "Главная", exact: true })).toBeVisible();
    await expect(page.locator(".bg-scrim")).toHaveCSS("background-color", "rgba(3, 7, 13, 0.72)");
    await page.keyboard.press("Escape");

    await switchLanguage(page, "en");
    await expect(html).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { name: /Hi,/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Burmalstu, Home" })).toBeVisible();

    await nav.getByRole("link", { name: "Study", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Study" })).toBeVisible();
    const addTask = page.getByRole("button", { name: "Add task" });
    await expect(addTask).toHaveCSS("background-color", "rgb(180, 215, 233)");
    await expect(addTask).toHaveCSS("color", "rgb(16, 29, 40)");

    await page.getByRole("button", { name: "Search portal", exact: true }).click();
    const englishSearch = page.getByRole("dialog", { name: "Search portal" });
    await englishSearch.getByRole("searchbox", { name: "Class or section name" }).fill("Home");
    await englishSearch.getByRole("button", { name: "Home", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Hi,/ })).toBeVisible();
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await expect(html).toHaveAttribute("lang", "en");
  });

  test("overview puts compact deadlines and the day calendar in the first row", async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    const deadlines = page.getByRole("region", { name: "Ближайшие дедлайны" });
    const calendar = page.getByRole("region", { name: "Календарь", exact: true });
    await expect(deadlines.getByRole("listitem")).toHaveCount(3);
    await expect(deadlines.getByRole("checkbox", { includeHidden: true })).toHaveCount(0);
    await expect(deadlines.getByRole("link", { name: "Все задачи" })).toHaveAttribute("href", "/study");
    await expect(calendar).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Заметки", exact: true })).toHaveCount(0);
    const inbox = page.getByRole("region", { name: "Входящие" });
    await expect(inbox.getByRole("searchbox", { name: "Поиск сообщений" })).toBeVisible();
    await expect(inbox.getByRole("button", { name: "Документы", exact: true })).toHaveCount(0);

    const [deadlineBox, calendarBox] = await deadlines.evaluate(
      (deadlineCard, calendarCard) => [deadlineCard, calendarCard].map((card) => {
        const { top, bottom, width, height } = card.getBoundingClientRect();
        return { top, bottom, width, height };
      }),
      await calendar.elementHandle(),
    );
    expect(deadlineBox.width).toBeCloseTo(calendarBox.width, 0);
    if (isMobile) {
      expect(calendarBox.top).toBeGreaterThan(deadlineBox.bottom);
    } else {
      expect(deadlineBox.top).toBeCloseTo(calendarBox.top, 0);
      expect(deadlineBox.height).toBeCloseTo(calendarBox.height, 0);
    }

    const task = deadlines.getByRole("listitem").filter({ hasText: "Подготовиться к семинару" });
    await expect(task.locator("time")).toBeVisible();
    await task.getByRole("button", { name: /В плане.*\d{2}:\d{2}–\d{2}:\d{2}/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    const selectedDay = calendar.locator("time");
    const firstDay = await selectedDay.getAttribute("datetime");
    await calendar.getByRole("button", { name: "Следующий день" }).click();
    await expect(selectedDay).not.toHaveAttribute("datetime", firstDay!);

    await switchLanguage(page, "en");
    const deadlinesEn = page.getByRole("region", { name: "Upcoming deadlines" });
    const calendarEn = page.getByRole("region", { name: "Calendar", exact: true });
    const inboxEn = page.getByRole("region", { name: "Inbox" });
    await expect(deadlinesEn.getByRole("checkbox", { includeHidden: true })).toHaveCount(0);
    await expect(deadlinesEn.getByRole("link", { name: "All tasks" })).toHaveAttribute("href", "/study");
    await expect(inboxEn.getByRole("searchbox", { name: "Search messages" })).toBeVisible();
    await expect(inboxEn.getByRole("button", { name: "Documents", exact: true })).toHaveCount(0);
    await expect(deadlinesEn.getByRole("button", { name: /Planned.*\d{2}:\d{2}/ }).first()).toBeVisible();
    await deadlinesEn.getByRole("button", { name: /Edit task.*Подготовиться к семинару/ }).click();
    await expect(page.getByRole("dialog").getByLabel("Title")).toHaveValue("Подготовиться к семинару");
    await page.keyboard.press("Escape");

    await calendarEn.getByRole("button", { name: "Previous day" }).click();
    await expect(calendarEn.locator("time")).toHaveAttribute("datetime", firstDay!);
    await calendarEn.getByRole("link", { name: "Open calendar" }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByRole("button", { name: "Day", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("calendar view modes and lesson detail navigation", async ({ page, isMobile }) => {
    await page.goto("/calendar");

    await page.getByRole("button", { name: "День", exact: true }).click();
    await expect(page.getByRole("button", { name: "День", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Месяц", exact: true }).click();
    await expect(page.getByRole("button", { name: "Месяц", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Год", exact: true }).click();
    await expect(page.getByRole("button", { name: "Год", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Неделя", exact: true }).click();
    await expect(page.getByRole("button", { name: "Неделя", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    if (isMobile) {
      await expect(page.getByText(/Суббота/)).toBeVisible();
      await expect(page.getByText(/Воскресенье/)).toBeVisible();
    } else {
      await expect(page.getByRole("button", { name: "12 декабря", exact: true })).toContainText("Сб");
      await expect(page.getByRole("button", { name: "13 декабря", exact: true })).toContainText("Вс");
    }
    await expect(page.getByText("Онлайн", { exact: true }).last()).toBeVisible();

    await page.goto("/lesson/informatics");
    await expect(page.getByRole("heading", { name: /Теоретическая информатика/ })).toBeVisible();
  });

  test("task creation, completion toggle, and workload plan apply/remove", async ({ page, isMobile }) => {
    await page.goto("/study");

    const tasks = page.getByRole("region", { name: "Задачи", exact: true });
    const workload = page.getByRole("region", { name: "Распределение нагрузки", exact: true });
    await expect(tasks.getByRole("button", { name: "Предстоит 3" })).toHaveAttribute("aria-pressed", "true");
    await expect(tasks.getByRole("checkbox", { name: "Скачать расписание" })).toHaveCount(0);
    await tasks.getByRole("button", { name: "Выполнено 1", exact: true }).click();
    await expect(tasks.getByRole("checkbox", { name: "Скачать расписание" })).toBeChecked();

    await page.getByRole("button", { name: /Добавить задачу/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Добавить", exact: true }).click();
    await expect(dialog.getByText("Заполните обязательные поля.")).toBeVisible();
    const deadline = await dialog.getByLabel("Срок сдачи").inputValue();
    await dialog.getByLabel(/Название/).fill("Лаба по архитектуре");
    await dialog.getByRole("button", { name: "Добавить", exact: true }).click();

    const added = tasks.getByRole("checkbox", { name: "Лаба по архитектуре" });
    await expect(added).not.toBeChecked();
    await expect(tasks.locator("time").first()).toHaveAttribute("datetime", deadline);
    await expect(workload.getByText("Выполнено 1 из 5")).toBeVisible();
    await added.press("Space");
    await expect(tasks.getByRole("button", { name: "Предстоит 3" })).toBeFocused();
    await expect(workload.getByText("Выполнено 2 из 5")).toBeVisible();
    await expect(added).toHaveCount(0);

    await expect(page.getByRole("link", { name: /Успеваемость/ })).toHaveAttribute("href", "/grades");
    await expect(page.getByRole("link", { name: /Заметки/ })).toHaveCount(0);

    await switchLanguage(page, "en");
    const tasksEn = page.getByRole("region", { name: "Tasks", exact: true });
    await tasksEn.getByRole("button", { name: "Completed 2", exact: true }).click();
    await expect(tasksEn.getByRole("list")).toHaveCount(1);
    const completed = tasksEn.getByRole("checkbox", { name: "Лаба по архитектуре" });
    await expect(completed).toBeChecked();
    await completed.press("Space");
    await tasksEn.getByRole("button", { name: "Upcoming 4", exact: true }).click();
    await tasksEn.getByRole("button", { name: /Edit task.*Лаба по архитектуре/ }).click();
    await expect(dialog.getByLabel("Title")).toHaveValue("Лаба по архитектуре");
    await dialog.getByLabel("Title").clear();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByText("Fill in the required fields.")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: "Open planner" }).click();
    await expect(page).toHaveURL(/\/planner$/);
    await expect(page.getByRole("region", { name: "Load type" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Weekly workload" })).toBeVisible();
    const taskTypesEn = page.getByRole("region", { name: "Task distribution by type" });
    await expect(taskTypesEn).toBeVisible();
    await taskTypesEn.getByRole("button", { name: /Homework/ }).click();
    await expect(taskTypesEn.getByRole("button", { name: /Homework/ })).toHaveAttribute("aria-pressed", "true");

    const deadlinesEn = page.getByRole("region", { name: "By subject & deadlines" });
    await deadlinesEn.getByRole("button", { name: "Deadlines", exact: true }).click();
    await expect(deadlinesEn.getByText("9h 4m left")).toBeVisible();
    await expect(deadlinesEn.getByText("1d 9h left")).toBeVisible();
    await expect(deadlinesEn.getByText("2d 9h left")).toBeVisible();
    await expect(deadlinesEn.getByText("1h 45m")).toHaveCount(0);
    await expect(deadlinesEn.getByText("50m")).toHaveCount(0);

    await switchLanguage(page, "ru");
    await expect(page.getByRole("region", { name: "Тип нагрузки" })).toBeVisible();
    const deadlinesRu = page.getByRole("region", { name: "По дисциплинам и срокам" });
    await expect(deadlinesRu.getByText("осталось 9 ч 4 мин")).toBeVisible();
    await expect(deadlinesRu.getByText("осталось 1 д 9 ч")).toBeVisible();
    await expect(deadlinesRu.getByText("осталось 2 д 9 ч")).toBeVisible();
    const weeklyRu = page.getByRole("region", { name: "Недельная нагрузка" });
    await weeklyRu.getByRole("button", { name: "Кривая ритма", exact: true }).click();
    await expect(weeklyRu.getByRole("button", { name: "Кривая ритма", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await switchTheme(page, "dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await switchTheme(page, "light");

    if (!isMobile) {
      const weeklyBox = await weeklyRu.boundingBox();
      const taskTypesBox = await page.getByRole("region", { name: "Распределение задач по типам" }).boundingBox();
      const compBox = await page.getByRole("region", { name: "Структура нагрузки и приоритеты" }).boundingBox();
      const subjBox = await page.getByRole("region", { name: "По дисциплинам и срокам" }).boundingBox();
      expect(weeklyBox && taskTypesBox && Math.abs(weeklyBox.height - taskTypesBox.height) <= 2).toBe(true);
      expect(compBox && subjBox && Math.abs(compBox.height - subjBox.height) <= 2).toBe(true);
    }

    await page.getByRole("button", { name: /Добавить в календарь/ }).click();
    const preview = page.getByRole("dialog");
    await expect(preview).toBeVisible();
    await preview.getByRole("button", { name: "Добавить окна" }).click();
    await expect(page).toHaveURL(/\/calendar$/);

    await page.goto("/planner");
    await page.getByRole("button", { name: /Убрать из календаря/ }).click();
    await expect(page.getByRole("button", { name: /Добавить в календарь/ })).toBeVisible();
  });

  test("assistant and support require SSO in demo mode", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("burmalstu.offline.v1", JSON.stringify({
        AI: [{ id: "legacy", question: "Старый демонстрационный вопрос", promptIndex: 1 }],
      }));
    });
    await page.goto("/ai");

    await expect(page.getByText("Войдите, чтобы задать вопрос помощнику.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Спросить помощника" })).toHaveCount(0);
    await expect(page.getByText("Старый демонстрационный вопрос")).toHaveCount(0);
    await switchLanguage(page, "en");
    await expect(page.getByText("Sign in to ask the assistant a question.")).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/auth?mode=signin#returnTo=%2Fai");

    await page.goto("/tickets");
    const signInLink = page.getByRole("link", { name: "Войти", exact: true });
    await expect(signInLink).toHaveAttribute("href", "/auth?mode=signin#returnTo=%2Ftickets");
    await signInLink.click();
    await expect(page).toHaveURL("/auth?mode=signin#returnTo=%2Ftickets");
  });

  test("grades and campus news views work in RU and EN without removed widgets", async ({ page }) => {
    await page.goto("/university");
    await expect(page.getByText("Поиск команды")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Открыть новости кампуса|Все новости/i })).toHaveAttribute(
      "href",
      "/news",
    );
    await expect(page.getByRole("link", { name: /Вся успеваемость/i })).toHaveAttribute(
      "href",
      "/grades",
    );

    const newsCardRu = page.getByRole("region", { name: "Новости кампуса" });
    await expect(newsCardRu.getByText("Событий", { exact: true })).toBeVisible();
    await expect(newsCardRu.getByText("Событий и заметок")).toHaveCount(0);
    await expect(newsCardRu.getByText("Демо", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Успеваемость" }).getByText("Демо", { exact: true }),
    ).toHaveCount(0);

    await switchLanguage(page, "en");
    const newsCardEn = page.getByRole("region", { name: "Campus news" });
    await expect(newsCardEn.getByText("Events", { exact: true })).toBeVisible();
    await expect(newsCardEn.getByText("Demo", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Academic progress" }).getByText("Demo", { exact: true }),
    ).toHaveCount(0);
    await switchLanguage(page, "ru");

    await page.goto("/grades");
    await expect(page.getByRole("heading", { name: "Успеваемость", level: 1 })).toBeVisible();
    await expect(page.getByText("Войдите, чтобы посмотреть свои оценки.")).toBeVisible();
    await expect(page.getByText("Средний балл (GPA)")).toHaveCount(0);
    await switchLanguage(page, "en");
    await expect(page.getByRole("heading", { name: "Academic progress", level: 1 })).toBeVisible();
    await expect(page.getByText("Sign in to see your grades.")).toBeVisible();

    await switchLanguage(page, "ru");
    await page.goto("/news");
    await expect(page.getByRole("heading", { name: "Новости кампуса", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Читать полностью" }).click();
    const articleDialog = page.getByRole("dialog");
    await expect(articleDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(articleDialog).toBeHidden();
    await switchLanguage(page, "en");
    await expect(page.getByRole("heading", { name: "Campus news", level: 1 })).toBeVisible();
  });

  test("messenger chat selection and outgoing message", async ({ page }) => {
    await page.goto("/messages");
    await page.locator("#burmalstu-chat-input").fill("Добрый день! Вопрос по практике.");
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByText("Добрый день! Вопрос по практике.").last()).toBeVisible();
  });

  test("room details are available from the campus map in both languages", async ({ page }) => {
    await page.goto("/rooms");

    const views = [
      { lang: "ru", details: "Карточка", map: "Карта кампуса", open: "Открыть карточку", list: "Список" },
      { lang: "en", details: "Details", map: "Campus map", open: "Open room details", list: "List" },
    ] as const;

    for (const { lang, details, map, open, list } of views) {
      await switchLanguage(page, lang);
      await expect(page.getByRole("heading", { name: "637к", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: details, exact: true })).toHaveCount(0);

      await page.getByRole("button", { name: map, exact: true }).click();
      await expect(page.getByRole("link", { name: open, exact: true })).toHaveAttribute("href", "/room/637k");
      await page.getByRole("button", { name: list, exact: true }).click();
    }
  });

  test("university widgets QR, teacher room booking and admin approval", async ({ page }) => {
    await page.goto("/university");
    await page.getByRole("button", { name: /QR-коды/ }).click();
    await expect(page.getByRole("img", { name: "BURMALSTU:ROOM:637k" })).toBeVisible();
    await page.getByRole("button", { name: /Закрыть|Close/i }).first().click();

    await page.evaluate(() => {
      const key = "burmalstu.offline.v1";
      const current = JSON.parse(window.localStorage.getItem(key) ?? "{}");
      window.localStorage.setItem(key, JSON.stringify({ ...current, role: "teacher" }));
    });

    await page.goto("/rooms");
    await page.getByRole("button", { name: "Найти", exact: true }).click();
    await page.getByRole("button", { name: /Подать заявку/ }).first().click();

    const modal = page.getByRole("dialog");
    await modal.getByLabel(/Цель встречи|Meeting purpose/).fill("Открытый семинар");
    await modal.getByRole("button", { name: /Отправить заявку/ }).click();
    await modal.getByRole("button", { name: /Закрыть|Close/i }).first().click();
    await page.waitForFunction(() =>
      window.localStorage.getItem("burmalstu.offline.v1")?.includes("Открытый семинар"),
    );

    await page.evaluate(() => {
      const key = "burmalstu.offline.v1";
      const current = JSON.parse(window.localStorage.getItem(key) ?? "{}");
      window.localStorage.setItem(key, JSON.stringify({ ...current, role: "admin" }));
    });

    await page.goto("/requests");
    await expect(page.getByText(/Открытый семинар/).first()).toBeVisible();
    await page.getByRole("button", { name: "Подтвердить" }).first().click();
    await expect(page.getByText("Подтверждено").first()).toBeVisible();
  });

  test("mobile viewport (390x844) renders key routes without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileRoutes = ["/", "/university", "/calendar", "/study", "/planner", "/ai", "/messages", "/rooms", "/auth"];
    for (const route of mobileRoutes) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `Mobile horizontal overflow detected on ${route}`).toBe(false);
    }
  });

  test("keyboard search shortcut (Ctrl+K) and reduced-motion mode", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Привет/ })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.locator("#burmalstu-main").click({ position: { x: 10, y: 10 } });

    await page.keyboard.press("Control+k");
    const searchDialog = page.getByRole("dialog", { name: /Поиск по порталу/ });
    await expect(searchDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(searchDialog).toBeHidden();

    await page.goto("/university");
    await expect(page.getByRole("heading", { name: "Университет" })).toBeVisible();
    await switchLanguage(page, "en");
    await expect(page.getByRole("heading", { name: "University" })).toBeVisible();
    await switchTheme(page, "dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    expect(errors).toEqual([]);
  });

  test("account menu omits SSO sign-in and register actions in RU and EN", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();

    const ruDialog = page.getByRole("dialog", { name: "Аккаунт" });
    await expect(ruDialog).toBeVisible();
    await expect(ruDialog.getByRole("button", { name: "Сбросить демоданные" })).toBeVisible();
    await expect(ruDialog.getByRole("button", { name: "Войти через SSO" })).toHaveCount(0);
    await expect(ruDialog.getByRole("button", { name: "Зарегистрироваться" })).toHaveCount(0);

    await ruDialog.getByRole("button", { name: "EN", exact: true }).click();

    const enDialog = page.getByRole("dialog", { name: "Account" });
    await expect(enDialog).toBeVisible();
    await expect(enDialog.getByRole("button", { name: "Reset demo data" })).toBeVisible();
    await expect(enDialog.getByRole("button", { name: "Sign in with SSO" })).toHaveCount(0);
    await expect(enDialog.getByRole("button", { name: "Register" })).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(enDialog).toBeHidden();
  });

  test("account menu omits Administration item even for admin role in RU and EN", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("burmalstu.offline.v1", JSON.stringify({ role: "admin" }));
    });
    await page.goto("/");
    await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();

    const ruDialog = page.getByRole("dialog", { name: "Аккаунт" });
    await expect(ruDialog).toBeVisible();
    await expect(ruDialog.getByRole("button", { name: "Заявки на аудитории" })).toBeVisible();
    await expect(ruDialog.getByRole("button", { name: "Администрирование" })).toHaveCount(0);

    await ruDialog.getByRole("button", { name: "EN", exact: true }).click();
    const enDialog = page.getByRole("dialog", { name: "Account" });
    await expect(enDialog).toBeVisible();
    await expect(enDialog.getByRole("button", { name: "Room requests" })).toBeVisible();
    await expect(enDialog.getByRole("button", { name: "Administration" })).toHaveCount(0);
  });

  test("profile page omits demo role and bottom demo actions in RU and EN", async ({ page }) => {
    await page.goto("/profile");
    await expect(page.getByRole("heading", { name: "Личный кабинет", level: 1 })).toBeVisible();
    await expect(page.getByText("Демороль", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Войти через SSO" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Зарегистрироваться" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Сбросить демоданные" })).toHaveCount(0);

    await switchLanguage(page, "en");
    await expect(page.getByRole("heading", { name: "My account", level: 1 })).toBeVisible();
    await expect(page.getByText("Demo role", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign in with SSO" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Register" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reset demo data" })).toHaveCount(0);
  });
});
