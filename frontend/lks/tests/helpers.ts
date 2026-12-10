import { expect, type Page } from "@playwright/test";

export async function switchLanguage(page: Page, target?: "ru" | "en"): Promise<void> {
  await page.getByRole("button", { name: /Профиль:|Profile:/i }).click();
  const dialog = page.getByRole("dialog", { name: /Меню профиля|Profile menu/i });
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
  const dialog = page.getByRole("dialog", { name: /Меню профиля|Profile menu/i });
  await expect(dialog).toBeVisible();

  const darkBtn = dialog.getByRole("button", { name: /Тёмная|Dark/i });
  const lightBtn = dialog.getByRole("button", { name: /Светлая|Light/i });
  const desired = target ?? ((await darkBtn.getAttribute("aria-pressed")) === "true" ? "light" : "dark");
  await (desired === "dark" ? darkBtn : lightBtn).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", desired);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}
