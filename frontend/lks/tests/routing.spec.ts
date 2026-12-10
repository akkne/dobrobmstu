import { expect, test } from "@playwright/test";
import { switchLanguage } from "./helpers";

const id = (number: number) => `10000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const [campusId, revisionId, buildingId, firstFloor, secondFloor, firstMap, secondMap, entranceId, roomId] =
  Array.from({ length: 9 }, (_, index) => id(index + 1));
const label = (ru: string, en: string) => ({ ru, en });
const entrance = {
  id: entranceId, buildingId, floorId: firstFloor, kind: "entrance", name: label("Главный вход", "Main entrance"),
  code: "main", canRoute: true, isDefaultEntrance: true,
};
const room = {
  id: roomId, buildingId, floorId: secondFloor, kind: "room", name: label("Аудитория 212л", "Room 212л"),
  code: "212л", canRoute: true, isDefaultEntrance: false,
};
const campus = { id: campusId, revisionId, slug: "routing-ui", name: label("Тестовый кампус", "Test campus") };
const floor2 = label("Этаж 2", "Floor 2");

test("signed-in navigation searches the published revision and follows the accessible server route in RU and EN", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem(
    "burmalstu.sso.v1", JSON.stringify({ access: "routing-fixture", refresh: "" }),
  ));
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route("**/api/v1/users/me", (route) => route.fulfill({ json: {
    id: id(10), email: "routing@example.test", displayName: "Student", role: "student",
  } }));
  let submissions = 0;
  let searches=0, maps=0;
  const filters:string[]=[];
  await page.route("**/api/v1/routing/campuses**", (route) => {
    const url = new URL(route.request().url());
    const prefix = "/api/v1/routing/campuses";
    const path = url.pathname.slice(prefix.length);
    if (!path) {
      expect(route.request().headers().authorization).toBe("Bearer routing-fixture");
      return route.fulfill({ json: [campus] });
    }
    if (path === `/${campusId}`) {
      return route.fulfill({ json: { ...campus, mapId: null, buildings: [{
        id: buildingId, code: "T1", kind: "academic", name: label("Корпус", "Building"),
        address: null, hasRoutes: true, mainEntrance: entrance,
        floors: [{ id: firstFloor, code: "1", label: label("Этаж 1", "Floor 1"), mapId: firstMap },
          { id: secondFloor, code: "2", label: floor2, mapId: secondMap }],
      }] } });
    }
    if (path.endsWith("/places")) {
      searches++; filters.push(url.searchParams.toString());
      expect(url.searchParams.get("revisionId")).toBe(revisionId);
      return route.fulfill({ json: {
        revisionId, items: url.searchParams.get("q") === "212Л" ? [room] : [], nextCursor: null,
      } });
    }
    if (path.includes("/maps/")) {
      maps++;
      expect(url.searchParams.get("revisionId")).toBe(revisionId);
      const isSecond = path.endsWith(secondMap);
      return route.fulfill({ json: {
        id: isSecond ? secondMap : firstMap, revisionId, kind: "floor", floorId: isSecond ? secondFloor : firstFloor,
        quality: "verified", width: 100, height: 100, features: [],
      } });
    }
    expect(route.request().postDataJSON()).toEqual({
      revisionId, fromPlaceId: entranceId, toPlaceId: roomId, profile: "step_free",
    });
    submissions++;
    if (submissions === 1)
      return route.fulfill({ status: 422, json: { code: "route_unavailable", message: "No available path" } });
    return route.fulfill({ json: {
      revisionId, distanceMeters: 32, durationSeconds: 120,
      segments: [
        { kind: "line", mapId: firstMap, points: [{ x: 10, y: 30 }, { x: 30, y: 30 }] },
        { kind: "transition", mode: "elevator", from: { mapId: firstMap, x: 30, y: 30 }, to: { mapId: secondMap, x: 30, y: 30 } },
      ],
      steps: [
        { kind: "start", mapId: firstMap, place: entrance.name, segmentIndex: 0, targetMapId: null, targetFloor: null },
        { kind: "elevator", mapId: firstMap, place: null, segmentIndex: 1, targetMapId: secondMap, targetFloor: floor2 },
        { kind: "arrive", mapId: secondMap, place: room.name, segmentIndex: 1, targetMapId: null, targetFloor: null },
      ],
    } });
  });

  await page.goto("/navigation");
  await page.getByRole("button", { name: "Построение маршрута" }).click();
  await expect(page.getByRole("searchbox", { name: "Корпус или аудитория" })).toBeVisible();
  expect(searches).toBe(0);
  await page.getByRole("combobox",{name:"Корпус",exact:true}).selectOption(buildingId);
  await page.getByRole("combobox",{name:"Этаж",exact:true}).selectOption(secondFloor);
  await expect.poll(()=>filters.some(q=>q.includes("floorId="+secondFloor) && q.includes("buildingId="+buildingId))).toBe(true);

  await page.getByRole("searchbox", { name: "Корпус или аудитория" }).fill("212л");
  await page.getByRole("button", { name: "T1 · Аудитория 212л" }).click();
  await expect(page.getByRole("button",{name:/Откуда.*Главный вход/})).toBeVisible();
  expect(maps).toBe(0);
  await page.getByRole("button",{name:"Поменять местами"}).click();
  await expect(page.getByRole("button",{name:/Откуда.*212л/})).toBeVisible();
  await page.getByRole("button",{name:"Поменять местами"}).click();
  await page.getByRole("switch", { name: "Без лестниц" }).check();
  await page.getByRole("button", { name: "Построить маршрут" }).click();
  await expect(page.getByRole("complementary", { name: "Маршрут" }).getByRole("alert")).toHaveText("Для этих точек по выбранному профилю нет проверенного маршрута.");
  await switchLanguage(page, "en");
  await expect(page.getByRole("complementary", { name: "Route" }).getByRole("alert")).toHaveText("There is no verified route for these points and this profile.");
  await page.getByRole("button", { name: "Calculate route" }).click();
  await expect(page.getByText("32 m · 2 min")).toBeVisible();
  await expect(page.getByRole("group", { name: "Floor plan" }).locator("polyline")).toHaveAttribute("points", "10,30 30,30");
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.getByText("Take the lift to Floor 2")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Floors" }).getByRole("button", { name: "Floor 2" })).toHaveAttribute("aria-pressed", "true");
  await switchLanguage(page, "ru");
  await expect(page.getByText("На лифте → Этаж 2")).toBeVisible();
  expect(submissions).toBe(2);
});
