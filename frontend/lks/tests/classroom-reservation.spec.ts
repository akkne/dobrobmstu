import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

const account = {
  id: "c46f4642-a834-459f-89bb-320635b786cf",
  email: "admin@example.test",
  displayName: "Administrator",
};

const ui = {
  ru: {
    widget: "Бронирование аудиторий", start: "Начало", end: "Конец", seats: "Мест от",
    find: "Найти свободные аудитории", confirm: "Подтвердить бронь",
    invalid: "Проверьте дату, будущий интервал и вместимость.",
    conflict: "Интервал уже занят. Обновите поиск.",
    unavailable: "Сервис временно недоступен. Повторите попытку.",
    confirmed: "Бронь подтверждена", calendar: "Расписание аудитории", booked: "Бронь",
  },
  en: {
    widget: "Classroom reservation", start: "Start time", end: "End time", seats: "Minimum seats",
    find: "Find available classrooms", confirm: "Confirm reservation",
    invalid: "Check the date, future time slot and capacity.",
    conflict: "This time slot is already occupied. Search again.",
    unavailable: "The service is temporarily unavailable. Try again.",
    confirmed: "Reservation confirmed", calendar: "Classroom schedule", booked: "Reservation",
  },
};

for (const language of ["ru", "en"] as const) {
  for (const [path, role] of [["/teacher", "teacher"], ["/admin", "admin"], ["/rooms", "admin"], ["/university", "admin"]] as const) {
    test(`${role} reserves a classroom from ${path} and handles conflicts and retries in ${language}`, async ({ page }) => {
      const labels = ui[language];
      await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "fixture", refresh: "" })));
      await page.route("**/api/v1/**", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
      await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: { ...account, role } }));
      const room = { id: "lab-42", label: "Lab 42", capacity: 24, equipment: ["projector"] };
      await page.route("**/api/v1/classroom-reservations/availability?*", (route) => {
        const query = new URL(route.request().url()).searchParams;
        expect(query.get("capacity")).toBe("15");
        expect(query.get("from")).toMatch(/T17:00:00\+03:00$/);
        expect(route.request().headers()["accept-language"]).toBe(language);
        return route.fulfill({ json: { items: [room], nextCursor: null } });
      });
      let outcome: "conflict" | "uncertain" | "approved" = "conflict";
      let confirmedSlot: { startsAt: string; endsAt: string } | undefined;
      let uncertainKey: string | undefined;
      await page.route("**/api/v1/classroom-reservations", (route) => {
        const request = route.request();
        const key = request.headers()["idempotency-key"];
        expect(key).toBeTruthy();
        if (outcome === "conflict") {
          return route.fulfill({ status: 409, json: { code: "room_unavailable", message: "Conflict" } });
        }
        if (outcome === "uncertain") {
          uncertainKey = key;
          return route.fulfill({ status: 503, json: { code: "owner_unavailable", message: "Unavailable" } });
        }
        expect(key).toBe(uncertainKey);
        confirmedSlot = request.postDataJSON();
        expect(confirmedSlot).toMatchObject({ roomId: room.id, startsAt: expect.stringContaining("T17:00") });
        return route.fulfill({
          status: 201,
          json: { ...confirmedSlot, id: "9ab1d333-c44e-457e-8b10-aeedee59068d", status: "approved" },
        });
      });
      await page.route("**/api/v1/classroom-reservations/rooms/lab-42/schedule?*", (route) =>
        route.fulfill({ json: { items: [{ ...confirmedSlot, kind: "reservation" }], nextCursor: null } }),
      );

      await page.goto(path);
      if (language === "en") {
        if (role === "teacher") await page.getByRole("button", { name: "Переключить язык интерфейса" }).click();
        else await switchLanguage(page, "en");
      }
      if (path === "/admin") {
        await page.getByRole("button", { name: language === "ru" ? "Брони и переносы" : "Bookings and transfers", exact: true }).click();
      }
      const open = path === "/university" ? new RegExp(labels.widget, "i")
        : language === "ru" ? "Забронировать аудиторию" : "Reserve a classroom";
      await page.getByRole("button", { name: open }).click();
      const form = page.getByRole("dialog", { name: labels.widget });
      const find = form.getByRole("button", { name: labels.find });
      const confirm = form.getByRole("button", { name: labels.confirm });
      await form.getByLabel(labels.seats).fill("15");
      await form.getByLabel(labels.start, { exact: true }).fill("17:00");
      await form.getByLabel(labels.end, { exact: true }).fill("16:00");
      await find.click();
      await expect(form.getByRole("alert")).toHaveText(labels.invalid);
      await form.getByLabel(labels.end, { exact: true }).fill("18:00");
      await find.click();
      await form.getByRole("radio", { name: /Lab 42/ }).check();
      await confirm.click();
      await expect(form.getByRole("alert")).toHaveText(labels.conflict);

      outcome = "uncertain";
      await find.click();
      await form.getByRole("radio", { name: /Lab 42/ }).check();
      await confirm.click();
      await expect(form.getByRole("alert")).toHaveText(labels.unavailable);
      outcome = "approved";
      await confirm.click();
      await expect(form.getByRole("status").filter({ hasText: labels.confirmed })).toBeVisible();
      await expect(form.getByRole("region", { name: labels.calendar }).getByRole("listitem")).toContainText(labels.booked);
    });
  }
}

for (const role of ["student", "lead"] as const) {
  test(`${role} cannot directly reserve from Rooms`, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "fixture" })));
    await page.route("**/api/v1/**", route => route.fulfill({ json: { items: [], nextCursor: null } }));
    await page.route("**/api/v1/users/me", route => route.fulfill({ json: { ...account, role } }));
    await page.goto("/rooms");
    await expect(page.getByRole("heading", { name: "Подбор аудиторий", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Забронировать аудиторию" })).toHaveCount(0);
  });
}
