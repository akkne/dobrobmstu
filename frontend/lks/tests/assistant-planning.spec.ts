import { expect, test } from "@playwright/test";

const account = {
  id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
  email: "student@example.test",
  displayName: "Student",
  role: "student",
};

const dailySeries = Array.from({ length: 7 }, (_, index) => ({
  day: new Date(Date.UTC(2026, 11, 7 + index)).toISOString().slice(0, 10),
  lectureMin: 0, seminarMin: 0, practiceMin: 0, onlineMin: 0, unknownMin: 0,
  taskMin: 0, personalMin: 0, scheduledTaskMinutes: 0, forecastTaskMinutes: 0,
  capacityMinutes: 180, classesCount: 0, tasksCount: 0, totalMin: 0, intensity: "light",
}));

const workload = {
  asOf: "2026-12-10T12:00:00+00:00",
  weekStartDay: "2026-12-07",
  weekEndExclusive: "2026-12-14",
  timeZone: "Europe/Samara",
  totals: {
    weeklyTotalMinutes: 0, classMinutes: 0, weeklyTaskMinutes: 0, openTaskMinutes: 0,
    personalMinutes: 0, dailyAverageMinutes: 0, dailyCapacityMinutes: 180,
    maxStudyMinutesPerDay: 180, intensity: "light", intensityScore: 0, peakDay: null,
    completedTasks: 0, totalTasks: 0, completionPct: 0, openTasksWithoutEstimate: 0,
    openTasksWithoutDue: 0, overdueTasks: 0,
  },
  dailySeries,
  taskCategories: [], priorities: [], activityMix: [], subjectLoads: [], offerings: [], deadlineLoads: [],
};

const preferences = {
  revision: 1,
  timeZone: "Europe/Samara",
  weeklyWindows: [],
  preferredBlockMinutes: 60,
  minBlockMinutes: 30,
  breakMinutes: 10,
  maxStudyMinutesPerDay: 180,
};

test.use({ timezoneId: "UTC" });

test("assistant scopes unrelated questions and hands planning actions to Planner", async ({ page }) => {
  const workloadText = "Распредели мою учебную нагрузку до пятницы";
  const eventText = "Добавь событие: завтра в 18:00 тренировка";
  let planRequest: Record<string, unknown> | null = null;
  let proposalConfirmations = 0;
  let eventRequest: Record<string, unknown> | null = null;

  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
  await page.addInitScript(() => window.sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access: "access", refresh: "refresh" }),
  ));
  await page.route("**/api/v1/**", route => route.fulfill({ json: {} }));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups**", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/planner/workload**", route => route.fulfill({ json: workload }));
  await page.route("**/api/v1/planner/preferences", route => route.fulfill({ json: preferences }));
  await page.route("**/api/v1/planner/tasks**", route => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/planner/assignments**", route => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/assistant/questions", route => {
    const { question } = route.request().postDataJSON() as { question: string };
    if (question === workloadText) {
      return route.fulfill({ json: {
        text: "Подготовлю черновик распределения задач.",
        sources: [], action: null, intent: "workload_plan",
      } });
    }
    if (question === eventText) {
      return route.fulfill({ json: {
        text: "Помогу добавить личное событие в календарь.",
        sources: [], action: null, intent: "create_event",
      } });
    }
    return route.fulfill({ json: {
      text: "Могу помочь с расписанием, поиском книг, распределением учебной нагрузки и личными событиями.",
      sources: [], action: null, intent: null,
    } });
  });
  await page.route("**/api/v1/assistant/planner/proposals", async route => {
    planRequest = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ json: {
      status: "draft",
      proposal: {
        id: "c0ed8f74-f54d-4c7f-9f4b-8cd2cadb5ef7",
        revision: 1,
        expiresAt: "2026-12-10T13:00:00+00:00",
        items: [{
          itemId: "8af730b5-525d-4c41-9b2b-5fa6e01a6e01",
          title: "Подготовка к экзамену",
          startsAt: "2026-12-11T09:00:00+03:00",
          endsAt: "2026-12-11T10:00:00+03:00",
        }],
        limits: { timeZone: "Europe/Samara", maxStudyMinutesPerDay: 180, breakMinutes: 10 },
        unscheduled: [],
        constraints: {},
      },
    } });
  });
  await page.route("**/api/v1/planner/proposals/*/confirm", async route => {
    proposalConfirmations += 1;
    return route.fulfill({ json: { blockIds: ["block-1"] } });
  });
  await page.route("**/api/v1/assistant/planner/events", async route => {
    eventRequest = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ json: {
      status: "created",
      event: {
        id: "ce2823b7-ebeb-4455-a974-66ce041862fc",
        title: "Тренировка",
        revision: 1,
        busy: true,
        interval: {
          kind: "timed",
          startsAt: "2026-12-11T18:00:00+03:00",
          endsAt: "2026-12-11T19:30:00+03:00",
        },
      },
    } });
  });

  await page.goto("/ai");
  await page.getByRole("textbox", { name: "Спросить помощника" }).fill("Какая у меня оценка по физике?");
  await page.getByRole("button", { name: "Спросить", exact: true }).click();
  await expect(page.getByText("Могу помочь с расписанием, поиском книг", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Открыть планировщик" })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Спросить помощника" }).fill(workloadText);
  await page.getByRole("button", { name: "Спросить", exact: true }).click();
  await page.getByRole("link", { name: "Открыть планировщик" }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await expect(page.getByLabel("Пожелания к плану")).toHaveValue(workloadText);
  await page.getByRole("button", { name: "Спланировать с ИИ", exact: true }).click();
  await expect(page.getByRole("region", { name: "Предложенные блоки" })).toBeVisible();
  await expect.poll(() => planRequest).toMatchObject({ text: workloadText });
  expect(proposalConfirmations).toBe(0);
  await page.getByRole("button", { name: "Подтвердить выбранные блоки" }).click();
  await expect(page.getByText("Сохранено блоков: 1")).toBeVisible();
  expect(proposalConfirmations).toBe(1);

  await page.goto("/ai");
  await page.getByRole("textbox", { name: "Спросить помощника" }).fill(eventText);
  await page.getByRole("button", { name: "Спросить", exact: true }).click();
  await page.getByRole("link", { name: "Перейти к событию" }).click();
  await expect(page.getByLabel("Описание события")).toHaveValue(eventText);
  await page.getByRole("button", { name: "Добавить событие", exact: true }).click();
  await expect(page.getByText("Событие сохранено: Тренировка")).toBeVisible();
  await expect.poll(() => eventRequest).toEqual({ text: eventText });
});

test("uses the student's profile group when the directory has no membership", async ({ page }) => {
  const name = "ИУ5-12/4";
  await page.addInitScript(() => window.sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access: "access", refresh: "refresh" }),
  ));
  await page.route("**/api/v1/**", route => route.fulfill({ json: {} }));
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups?**", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/study-groups", route => route.fulfill({ json: { groups: [{ id: name, name }] } }));
  await page.route("**/api/v1/users/me/student-profile", route => route.fulfill({ json: {
    studentProfile: { fullName: "Student", groupId: name, groupName: name, studentIdNumber: "123", studyMode: "fullTime" },
  } }));
  let turns = 0;
  await page.route("**/api/v1/assistant/questions", route => {
    const body = route.request().postDataJSON();
    expect(body.groupId).toBe(name);
    expect(body.previousScheduleDate).toBe(turns++ === 0 ? undefined : "2026-12-11");
    return route.fulfill({ json: { text: "Алгебра 10:00", scheduleDate: "2026-12-11", sources: [], action: null } });
  });
  await page.goto("/ai");
  for (const [label, input, button] of [
    [`Учебная группа: ${name}. Изменить`, "Спросить помощника", "Спросить"],
    [`Academic group: ${name}. Change`, "Ask the assistant", "Ask"],
  ]) {
    await expect(page.getByRole("button", { name: label })).toBeVisible();
    await page.getByRole("textbox", { name: input }).fill(button === "Спросить" ? "Расписание на завтра?" : "List all classes");
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByText("Алгебра 10:00").last()).toBeVisible();
    if (button === "Спросить") {
      await page.getByRole("button", { name: "Профиль: Student" }).click();
      await page.getByRole("button", { name: "EN", exact: true }).click();
      await page.keyboard.press("Escape");
    }
  }
  await expect.poll(() => turns).toBe(2);
});
