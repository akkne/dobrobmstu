import { expect, test, type Page } from "@playwright/test";
import { switchLanguage } from "./helpers";

const id = "c6f58ce3-6eb1-45b7-8312-1193a4b62718";
const date = "2026-12-10";
const lesson = {
  id: "physics-lab", title: "Physics", startsAt: "2026-12-09T22:00:00Z", endsAt: "2026-12-09T23:00:00Z",
  groupIds: ["group-a"], offeringId: "physics", revision: 3,
};
const grade = {
  gradeId: "grade-1", offeringId: "physics", assessmentId: "assessment-1", assessmentKind: "lab",
  lessonId: lesson.id, subject: lesson.title, termId: "fall", value: "0", scale: "10", assessedAt: lesson.startsAt,
};
const students = [{ studentProfileId: "student-1", name: "Test Student" }];
const root = `**/api/v1/academic/gradebook/lessons/${lesson.id}`;

async function signIn(page: Page, role: "admin" | "student" | "teacher"): Promise<void> {
  await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({
    access: "test-access", refresh: "test-refresh",
  })));
  await page.route("**/api/v1/users/me", route => route.fulfill({
    json: { id, email: "gradebook@example.test", displayName: "Test Account", role },
  }));
}

test("administrator selects a dated class, adds and removes a grade in RU and EN", async ({ page }) => {
  await signIn(page, "admin");
  await page.route("**/api/v1/admin/scheduling/lessons?*", route => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: {
      items: params.get("from") === "2026-12-09T21:00:00.000Z" ? [lesson] : [], nextCursor: null,
    } });
  });
  const assessment = { ...grade, studentProfileId: students[0].studentProfileId, revision: 1 };
  let saved = false;
  await page.route(root, route => route.fulfill({ json: { lesson, students, grades: saved ? [assessment] : [] } }));
  await page.route(`${root}/students/student-1/assessments/lab`, route => {
    expect(route.request().method()).toBe("PUT");
    expect(route.request().postDataJSON()).toEqual({ lessonRevision: 3, revision: 0, points: 0, maxPoints: 10 });
    saved = true;
    return route.fulfill({ json: assessment });
  });
  await page.route(`${root}/grades/grade-1?lessonRevision=3`, route => {
    expect(route.request().method()).toBe("DELETE");
    expect(route.request().headers()["if-match"]).toBe("1");
    saved = false;
    return route.fulfill({ status: 204 });
  });

  await page.goto("/admin");
  await page.getByRole("button", { name: "Расписание и оценки" }).click();
  await page.getByLabel("Дата пары (Москва)").fill(date);
  await page.getByRole("combobox", { name: "Пара", exact: true }).selectOption(lesson.id);
  const row = page.getByRole("region", { name: students[0].name });
  await row.getByLabel("Вид работы").selectOption("lab");
  await row.getByLabel("Баллы", { exact: true }).fill("0");
  await row.getByLabel("Максимум баллов").fill("10");
  await row.getByRole("button", { name: "Сохранить оценку" }).click();
  await expect(row.getByRole("status")).toHaveText("Оценка сохранена.");

  await switchLanguage(page, "en");
  await expect(page.getByRole("heading", { name: "Class gradebook" })).toBeVisible();
  await expect(row.getByRole("option", { name: "Lab work · 0 / 10" })).toBeAttached();
  await row.getByRole("button", { name: "Delete grade" }).click();
  await row.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(row.getByRole("status")).toHaveText("Grade deleted.");
  await expect(row.getByLabel("Points", { exact: true })).toHaveValue("");
});

test("student views the stored assessment and sees localized service errors", async ({ page }) => {
  await signIn(page, "student");
  let available = true;
  await page.route("**/api/v1/academic/me/grades", route => available
    ? route.fulfill({ json: { items: [grade], nextCursor: null } })
    : route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Unavailable" } }));
  await page.goto("/grades");
  await expect(page.getByRole("heading", { name: "Physics" })).toBeVisible();
  await expect(page.getByText("Лабораторная работа")).toBeVisible();
  await expect(page.getByText("0 / 10", { exact: true })).toBeVisible();
  await expect(page.getByText("10 дек. 2026 г.")).toBeVisible();

  await switchLanguage(page, "en");
  await expect(page.getByText("Lab work")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search subjects" }).fill("missing");
  await expect(page.getByText("No subjects found.")).toBeVisible();
  available = false;
  await page.reload();
  await expect(page.getByText("The source is temporarily unavailable.")).toBeVisible();
  await expect(page.getByText("0 / 10", { exact: true })).toHaveCount(0);
});

test("teacher updates scores from their own class and refreshes a stale grade", async ({ page }) => {
  await signIn(page, "teacher");
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
  const teacherLesson = { ...lesson, startsAt: "2026-12-10T10:00:00Z", endsAt: "2026-12-10T11:00:00Z" };
  await page.route("**/api/v1/planner/teaching/calendar?*", route => route.fulfill({ json: { items: [{
    ...teacherLesson, room: "302", conferenceId: "d23fb3bd-2cac-82e4-9564-4a5955d33dd3",
    groups: [{ id: "group-a", name: "Group A" }],
    materials: { topic: null, description: null, homework: null, revision: 0 },
  }] } }));
  let updated = false;
  await page.route(root, route => route.fulfill({ json: {
    lesson: teacherLesson, students,
    grades: [{ ...grade, studentProfileId: "student-1", value: updated ? "5" : "0", revision: updated ? 2 : 1 }],
  } }));
  await page.route(`${root}/students/student-1/assessments/lab`, route => {
    expect(route.request().postDataJSON()).toEqual({ lessonRevision: 3, revision: 1, points: 7, maxPoints: 10 });
    updated = true;
    return route.fulfill({ status: 409, json: { code: "conflict", message: "Conflict" } });
  });

  await page.goto("/teacher");
  await page.getByRole("button", { name: "Оценки за пару" }).click();
  const row = page.getByRole("region", { name: students[0].name });
  await expect(row.getByLabel("Баллы", { exact: true })).toHaveValue("0");
  await page.getByRole("button", { name: "Переключить язык интерфейса" }).click();
  await expect(row.getByLabel("Assessment type")).toHaveValue("lab");
  await expect(row.getByRole("button", { name: "Delete grade" })).toHaveCount(0);
  await row.getByLabel("Points", { exact: true }).fill("7");
  await row.getByRole("button", { name: "Save grade" }).click();
  await expect(row.getByText("The data changed. Check the latest record.")).toBeVisible();
  await row.getByRole("button", { name: "Retry" }).click();
  await expect(row.getByLabel("Points", { exact: true })).toHaveValue("5");
});
