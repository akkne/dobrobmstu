import { expect, test } from "@playwright/test";
import { stubWorkspaceSession, switchLanguage } from "./helpers";

const day = "2026-12-09";
const lesson = {
  id: "physics",
  title: "Физика",
  startsAt: `${day}T09:00:00Z`,
  endsAt: `${day}T10:30:00Z`,
  kind: "seminar",
  room: "310",
  teacher: "Анна Иванова",
  topic: "Волны",
};
const event = {
  id: "ce2823b7-ebeb-4455-a974-66ce041862fc",
  title: "Личная встреча",
  description: "Подготовить вопросы",
  locationText: "Читальный зал",
  revision: 1,
  busy: true,
  interval: { kind: "timed", startsAt: `${day}T17:00:00Z`, endsAt: `${day}T18:00:00Z` },
};

test.use({ timezoneId: "UTC" });

test("opens the selected calendar entry and displays its details in RU and EN", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ status: 404, json: { code: "not_found", message: "Not found" } }));
  await stubWorkspaceSession(page);
  await page.route("**/api/v1/study-groups", route => route.fulfill({ json: { groups: [{ id: "group-for-layout", name: "Учебная группа" }] } }));
  await page.route("**/api/v1/academic/me/group", route => route.fulfill({ json: { selectedGroupId: "group-for-layout" } }));
  await page.route("**/api/v1/schedule-catalog/groups/schedule?*", route => route.fulfill({ json: { items: [lesson] } }));
  await page.route("**/api/v1/schedule-catalog/teachers", route => route.fulfill({ json: { items: [
    { id: "anna", displayName: lesson.teacher, department: "Физика", disciplines: [], officeRoomId: null },
  ] } }));
  await page.route("**/api/v1/schedule-catalog/teachers/anna/schedule?*", route => route.fulfill({ json: { items: [lesson] } }));
  await page.route("**/api/v1/me/calendar?*", route => route.fulfill({ json: {
    sources: { scheduling: "available", directory: "available", planner: "available" },
    items: [
      { kind: "lesson", sourceId: lesson.id, title: lesson.title, startsAt: lesson.startsAt, endsAt: lesson.endsAt,
        materials: { topic: lesson.topic, description: null, homework: "Подготовить отчёт" } },
      { kind: "personalEvent", sourceId: event.id, title: event.title,
        startsAt: event.interval.startsAt, endsAt: event.interval.endsAt, interval: event.interval },
      { kind: "deadline", sourceId: "report", title: "Сдать отчёт", taskSubject: "Лабораторный практикум",
        startsAt: `${day}T00:00:00Z`, endsAt: `${day}T00:00:00Z`, due: { kind: "date", date: day, timeZone: "UTC" } },
      { kind: "studyBlock", sourceId: "revision", title: "Подготовка к зачёту", revision: 1,
        startsAt: `${day}T09:30:00Z`, endsAt: `${day}T10:00:00Z`, conflict: true },
    ],
  } }));
  const roomId = "e880e5c7-7d05-839c-8fee-bbac23d631aa";
  let started = false;
  await page.route("**/api/v1/live-rooms/lesson-invitation?*", route => {
    expect(new URL(route.request().url()).searchParams.get("lessonId")).toBe(lesson.id);
    return started ? route.fulfill({ json: { roomId, token: "class-invite" } })
      : route.fulfill({ status: 409, json: { code: "room_not_started", message: "Not started" } });
  });
  await page.route("**/live/join/**", route => route.fulfill({ contentType: "text/html", body: "<title>Conference</title>" }));
  let eventReads = 0;
  await page.route(`**/api/v1/planner/events/${event.id}`, route => ++eventReads === 1
    ? route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Planner unavailable" } })
    : route.fulfill({ json: event }));
  await page.route("**/api/v1/group-events?*", route => route.fulfill({ json: { items: [
    { id: "group-event", title: "Встреча группы", day, start: "12:00", end: "13:00", kind: "groupEvent", group: "group-for-layout" },
  ] } }));
  await page.route("**/api/v1/retakes?*", route => route.fulfill({ json: { slots: [
    { id: "phonetics", title: "Пересдача по фонетике", day, start: "14:00", end: "15:00", room: "104",
      request: { id: "approved-retake", status: "approved" } },
    { id: "chemistry", title: "Пересдача по химии", day, start: "15:00", end: "16:00", room: "219", request: null },
  ] } }));
  await page.route("**/api/v1/integrations/calendar-events?*", route => route.fulfill({ json: { items: [{
    id: "734127bc-d7b0-4fa9-899a-9c58ba351af2", targetSyncConfigId: null, originSyncConfigId: null, revision: 1,
    event: { title: "Семинар из подписки", description: "Открытая встреча", location: "Актовый зал", status: "confirmed",
      time: { startDate: day, endDateExclusive: "2026-12-11", startDateTime: null, endDateTime: null,
        floatingStart: null, floatingEnd: null, ianaTimeZone: null },
      recurrence: null, recurringMasterExternalId: null, originalOccurrence: null },
  }] } }));

  await page.goto(`/calendar?date=${day}`);
  const lessonButton = page.getByRole("button", { name: /^Физика/ });
  await expect(lessonButton).toHaveCount(1);
  await expect(lessonButton).toContainText(lesson.teacher);
  await lessonButton.press("Enter");
  const lessonCard = page.getByRole("dialog", { name: lesson.title, exact: true });
  await lessonCard.getByRole("button", { name: "Подключиться к конференции" }).click();
  await expect(lessonCard.getByRole("alert")).toHaveText("Преподаватель ещё не начал конференцию.");
  await expect(lessonCard.getByText("Подготовить отчёт")).toBeVisible();
  await expect(lessonCard.getByRole("link", { name: lesson.teacher })).toBeVisible();
  await expect(lessonCard.getByText(lesson.room, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(lessonButton).toBeFocused();

  await page.getByRole("button", { name: /^Личная встреча/ }).click();
  const personalCard = page.getByRole("dialog", { name: event.title });
  await expect(personalCard.getByRole("alert")).toHaveText("Planner unavailable");
  await personalCard.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(personalCard.getByText(event.description)).toBeVisible();
  await expect(personalCard.getByText(event.locationText)).toBeVisible();
  await expect(personalCard.getByRole("button", { name: "Сохранить", exact: true })).toBeVisible();
  await personalCard.getByRole("button", { name: "Закрыть", exact: true }).click();

  await switchLanguage(page, "en");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  for (const [title, fact] of [
    ["Сдать отчёт", "Лабораторный практикум"],
    ["Подготовка к зачёту", "Overlaps another entry"],
    ["Встреча группы", "Учебная группа"],
    ["Пересдача по фонетике", /14:00–15:00.*104/],
    ["Семинар из подписки", "Актовый зал"],
  ] as const) {
    await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
    const card = page.getByRole("dialog", { name: title, exact: true });
    await expect(card.getByRole("button", { name: "Join conference" })).toHaveCount(0);
    await expect(card.getByText(fact, { exact: false })).toBeVisible();
    await expect(card.getByText("Пересдача по химии")).toHaveCount(0);
    await card.getByRole("button", { name: "Close", exact: true }).click();
    await expect(card).toBeHidden();
  }

  await page.goto(`/calendar?teacher=anna&date=${day}`);
  await page.getByRole("button", { name: /^Физика/ }).click();
  const card = page.getByRole("dialog", { name: lesson.title });
  await expect(card.getByText("Class topic")).toBeVisible();
  await card.getByRole("button", { name: "Join conference" }).click();
  await expect(card.getByRole("alert")).toHaveText("The instructor has not started the conference yet.");
  started = true;
  await card.getByRole("button", { name: "Join conference" }).click();
  await expect(page).toHaveURL(`/live/join/${roomId}?lang=en#invite=class-invite`);
});
