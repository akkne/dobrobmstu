import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

test("live workload uses Planner tasks and refreshes after AI confirmation in RU and EN", async ({ page }) => {
  const account = { id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718", email: "student@example.test", displayName: "Student", role: "student" };
  const id = "4e4e53e6-ad2a-4836-b1be-daff78d785ff";
  const itemId = "ed36bed6-9926-464a-9205-c4292f51881a";
  const aiTask = { id: "2f0c4e84-4b4c-4c0d-893f-dd0083cec538", title: "Report", status: "todo", revision: 1, category: "prep", priority: "normal", estimatedMinutes: 45 };
  const proposalId = "4145ee4c-a8ea-43ee-8e5e-41cda091860a";
  let task: { title: string; status: string; revision: number; category: string; priority: string; estimatedMinutes: number } | null = null;
  let confirmed = false;
  let fail = true;
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access", refresh: "test-refresh" }));
  });
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: account }));
  await page.route("**/api/v1/groups", route => route.fulfill({ json: [] }));
  await page.route("**/api/v1/planner/preferences", route => route.fulfill({ json: {
    timeZone: "Europe/Samara", weeklyWindows: [], preferredBlockMinutes: 45, minBlockMinutes: 15,
    breakMinutes: 10, maxStudyMinutesPerDay: 180, revision: 0,
  } }));
  await page.route("**/api/v1/planner/assignments?*", route => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/planner/tasks?*", route => route.fulfill({ json: {
    items: [...(task ? [{ id, ...task }] : []), ...(confirmed ? [aiTask] : [])], nextCursor: null,
  } }));
  await page.route(`**/api/v1/planner/tasks/${aiTask.id}`, route => route.fulfill({ json: aiTask }));
  await page.route("**/api/v1/me/calendar?*", route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: {
      sources: { scheduling: "available", directory: "available", planner: "available" },
      items: confirmed ? [{
        kind: "studyBlock", sourceId: itemId, title: aiTask.title, startsAt: "2026-12-10T12:00:00Z",
        endsAt: "2026-12-10T12:45:00Z", taskSubject: null,
      }] : [],
      undatedTasks: confirmed && url.searchParams.get("includeUndated") === "true"
        ? [{ id: aiTask.id, title: aiTask.title, taskSubject: null }] : [],
    } });
  });
  await page.route("**/api/v1/planner/tasks", route => {
    expect(route.request().method()).toBe("POST");
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({ title: "Теория графов", category: "homework", estimatedMinutes: 60 });
    task = { ...input, status: "todo", revision: 1 };
    return route.fulfill({ status: 201, json: { id, ...task } });
  });
  await page.route(`**/api/v1/planner/tasks/${id}`, route => {
    const { status, revision } = route.request().postDataJSON();
    expect({ status, revision }).toEqual({ status: "done", revision: 1 });
    task = { ...task!, status, revision: 2 };
    return route.fulfill({ json: { id, ...task } });
  });
  await page.route("**/api/v1/planner/workload*", route => {
    if (fail) return route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Источник данных недоступен." } });
    const minutes = confirmed ? 45 : 0;
    const complete = task?.status === "done" ? 1 : 0;
    const totalTasks = Number(Boolean(task)) + Number(confirmed);
    const day = {
      lectureMin: 0, seminarMin: 0, practiceMin: 0, onlineMin: 0, unknownMin: 0, taskMin: 0,
      personalMin: 0, scheduledTaskMinutes: 0, forecastTaskMinutes: 0, capacityMinutes: 0,
      classesCount: 0, tasksCount: 0, totalMin: 0, intensity: "light",
    };
    return route.fulfill({ json: {
      asOf: "2026-12-10T00:00:00Z", weekStartDay: "2026-12-07", weekEndExclusive: "2026-12-14",
      timeZone: "Europe/Samara",
      totals: {
        weeklyTotalMinutes: minutes, classMinutes: 0, weeklyTaskMinutes: minutes, openTaskMinutes: 0,
        personalMinutes: 0, dailyAverageMinutes: minutes, dailyCapacityMinutes: 0, maxStudyMinutesPerDay: 180,
        intensity: "light", intensityScore: 0, peakDay: null, completedTasks: complete, totalTasks,
        completionPct: totalTasks === 0 ? 0 : Math.round(100 * complete / totalTasks),
        openTasksWithoutEstimate: 0, openTasksWithoutDue: Number(confirmed), overdueTasks: 0,
      },
      dailySeries: Array.from({ length: 7 }, (_, i) => ({ ...day, day: `2026-12-${String(7 + i).padStart(2, "0")}` })),
      taskCategories: [],
      taskGroups: [{ category: "noSubject", count: totalTasks, doneCount: complete, pendingCount: totalTasks - complete,
        pendingMinutes: minutes, totalMinutes: minutes, sharePct: confirmed ? 100 : 0 }],
      priorities: [], activityMix: [], subjectLoads: [], offerings: [], deadlineLoads: [],
    } });
  });
  await page.route("**/api/v1/assistant/planner/proposals", route => {
    expect(route.request().postDataJSON()).toEqual({
      from: "2026-12-09T20:00:00.000Z", to: "2026-12-12T20:00:00.000Z", text: "Two hours for the report by Friday.",
    });
    return route.fulfill({ json: {
      status: "draft", proposal: {
        id: proposalId, revision: 1, expiresAt: "2026-12-10T12:30:00Z",
        items: [{ itemId, title: "Report", startsAt: "2026-12-10T12:00:00Z", endsAt: "2026-12-10T12:45:00Z" }],
        limits: { timeZone: "Europe/Samara", maxStudyMinutesPerDay: 180, breakMinutes: 10 },
        unscheduled: [], constraints: { additionalBusyIntervals: [] },
      },
    } });
  });
  await page.route(`**/api/v1/planner/proposals/${proposalId}/confirm`, route => {
    expect(route.request().postDataJSON()).toEqual({ revision: 1, itemIds: [itemId] });
    expect(route.request().headers()["idempotency-key"]).toBeTruthy();
    confirmed = true;
    return route.fulfill({ json: { blockIds: [itemId], createdTaskIds: [aiTask.id] } });
  });

  await page.goto("/planner");
  await expect(page.getByRole("alert").getByText("Источник данных недоступен.")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await page.getByRole("button", { name: "Добавить задачу", exact: true }).click();
  const editor = page.getByRole("region", { name: "Новая задача" });
  const title = editor.getByRole("textbox", { name: "Название", exact: true });
  const save = editor.getByRole("button", { name: "Сохранить задачу", exact: true });
  await save.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS("outline-offset", "-2px");
  await expect(title).toHaveAccessibleDescription("Укажите название.");
  await expect(editor.getByRole("alert")).toBeVisible();
  expect(await title.evaluate(input => {
    const label = (input as HTMLInputElement).labels?.[0]?.firstElementChild;
    return label ? input.getBoundingClientRect().top - label.getBoundingClientRect().bottom : 0;
  })).toBeGreaterThanOrEqual(8);

  await switchLanguage(page, "en");
  const englishEditor = page.getByRole("region", { name: "New task" });
  const englishTitle = englishEditor.getByRole("textbox", { name: "Title", exact: true });
  await expect(englishTitle).toHaveAccessibleDescription("Enter a title.");
  await englishTitle.fill("   ");
  await englishEditor.getByRole("button", { name: "Save task", exact: true }).click();
  await expect(englishTitle).toBeFocused();
  await expect(englishTitle).toHaveAccessibleDescription("Enter a title.");
  await englishTitle.fill("Теория графов");
  await expect(englishEditor.getByRole("alert")).toHaveCount(0);
  await englishEditor.getByLabel("Deadline", { exact: true }).fill("1899-12-31");
  await englishEditor.getByRole("button", { name: "Save task", exact: true }).click();
  await expect(englishEditor.getByLabel("Deadline", { exact: true })).toHaveAccessibleDescription(
    "Enter a valid date from 1900 to 2200.",
  );
  await englishEditor.getByLabel("Deadline", { exact: true }).clear();
  await englishEditor.getByRole("spinbutton", { name: "Estimated minutes", exact: true }).fill("0");
  await englishEditor.getByRole("button", { name: "Save task", exact: true }).click();
  await expect(englishEditor.getByRole("spinbutton", { name: "Estimated minutes" })).toHaveAccessibleDescription(
    "Enter a whole number from 1 to 10,080.",
  );

  await switchLanguage(page, "ru");
  await expect(title).toHaveValue("Теория графов");
  await editor.getByRole("combobox", { name: "Категория", exact: true }).selectOption("homework");
  await editor.getByRole("spinbutton", { name: "Оценка в минутах" }).fill("60");
  await save.click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole("button", { name: "Теория графов", exact: true })).toBeVisible();

  await switchLanguage(page, "en");
  await page.getByRole("button", { name: "Теория графов", exact: true }).click();
  await expect(page.getByText("Completed 1 of 1")).toBeVisible();
  await page.getByLabel("From date").fill("2026-12-10");
  await page.getByLabel("Through date").fill("2026-12-12");
  await page.getByLabel("Planning preferences").fill("Two hours for the report by Friday.");
  await page.getByRole("button", { name: "Plan with AI", exact: true }).click();
  await expect(page.getByRole("region", { name: "Suggested blocks" }).getByText("Report")).toBeVisible();
  await page.getByRole("button", { name: "Confirm selected blocks" }).click();
  await expect(page.getByText("Blocks saved: 1")).toBeVisible();
  await expect(page.getByRole("region", { name: "Weekly total" })).toContainText("45m");
  await page.getByRole("link", { name: "Open Calendar", exact: true }).click();
  await expect(page.getByRole("region", { name: "Tasks without a deadline" })).toContainText("Report");
  await expect(page.getByRole("region", { name: "Tasks without a deadline" })).toContainText("No subject");
  await page.goto("/study");
  await expect(page.getByRole("checkbox", { name: "Report" })).toBeVisible();
  const card = page.getByRole("region", { name: "Workload distribution" });
  await expect(card).toContainText("Completed 1 of 2");
  await expect(card).toContainText("No subject");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await englishEditor.getByRole("textbox", { name: "Title", exact: true }).fill("Draft from Study");
  await switchLanguage(page, "ru");
  await expect(title).toHaveValue("Draft from Study");
  await editor.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole("region", { name: "Распределение нагрузки" })).toContainText("Без дисциплины");
});
