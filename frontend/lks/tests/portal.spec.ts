import { expect, test } from "@playwright/test";

const protectedPages = ["/", "/calendar", "/study", "/planner", "/ai", "/tickets", "/messages", "/admin", "/navigation"];

for (const language of ["ru", "en"] as const) {
  test(`protects workspace routes and keeps the sign-in language (${language})`, async ({ page }) => {
    await page.goto(`/auth?lang=${language}`);
    const heading = language === "ru" ? "Вход в Burmalstu" : "Sign in to Burmalstu";
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();

    for (const path of protectedPages) {
      await page.goto(path);
      await expect(page).toHaveURL(url => url.pathname === "/auth" &&
        new URLSearchParams(url.hash.slice(1)).get("returnTo") === path);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        await page.evaluate(() => window.innerWidth + 1),
      );
    }
  });
}

test("clears workspace records from browser storage on sign-in entry", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("burmalstu.offline.v1", JSON.stringify({
      lang: "en", theme: "dark", profileInfo: { name: "Archived account" },
      tasks: [{ id: "stored-task", title: "Archived task" }],
    }));
  });
  await page.goto("/auth");
  await expect(page.getByRole("heading", { name: "Sign in to Burmalstu", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("burmalstu.offline.v1") ?? "{}")))
    .toEqual({ lang: "en", theme: "dark" });
  await expect(page.getByText("Archived account")).toHaveCount(0);
  await expect(page.getByText("Archived task")).toHaveCount(0);
});
