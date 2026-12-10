import { expect, type Page } from "@playwright/test";

export async function switchLanguage(page: Page, target?: "ru" | "en"): Promise<void> {
  await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();
  const dialog = page.getByRole("dialog", { name: /^(Аккаунт|Account)$/i });
  await expect(dialog).toBeVisible();

  const enBtn = dialog.getByRole("button", { name: "EN", exact: true });
  const ruBtn = dialog.getByRole("button", { name: "RU", exact: true });
  const desired = target ?? ((await enBtn.getAttribute("aria-pressed")) === "true" ? "ru" : "en");
  await (desired === "en" ? enBtn : ruBtn).click();
  await expect(page.locator("html")).toHaveAttribute("lang", desired);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

export async function switchTheme(page: Page, target?: "light" | "dark"): Promise<void> {
  await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();
  const dialog = page.getByRole("dialog", { name: /^(Аккаунт|Account)$/i });
  await expect(dialog).toBeVisible();

  const darkBtn = dialog.getByRole("button", { name: /Тёмная|Dark/i });
  const lightBtn = dialog.getByRole("button", { name: /Светлая|Light/i });
  const desired = target ?? ((await darkBtn.getAttribute("aria-pressed")) === "true" ? "light" : "dark");
  await (desired === "dark" ? darkBtn : lightBtn).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", desired);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

export async function stubWorkspaceSession(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("burmalstu.sso.v1", JSON.stringify({ access: "test-access" }));
  });
  await page.route("**/api/v1/users/me", route => route.fulfill({ json: {
    id: "c6f58ce3-6eb1-45b7-8312-1193a4b62718",
    email: "student@example.test",
    displayName: "Тестовый студент",
    role: "student",
  } }));
  await page.route("**/api/v1/groups?**", route => route.fulfill({ json: { items: [{ id: "group-for-layout", name: "Учебная группа" }] } }));
  await page.route("**/api/v1/groups/*/schedule**", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/me/calendar?**", route => route.fulfill({ json: {
    items: [],
    sources: { scheduling: "available", directory: "available", planner: "available" },
  } }));
}
