"use client";

import { useRouter } from "next/navigation";

export function Preferences({ locale, theme }: { locale: "ru" | "en"; theme: "light" | "dark" }) {
  const router = useRouter();
  function write(name: string, value: string) {
    document.cookie = name + "=" + value + "; Path=/; Max-Age=31536000; SameSite=Lax";
    router.refresh();
  }
  return <div className="preferences">
    <button className="quiet-button" type="button" onClick={() => write("portal_language", locale === "ru" ? "en" : "ru")}
      aria-label={locale === "ru" ? "EN · Switch to English" : "RU · Переключить на русский"}>{locale === "ru" ? "EN" : "RU"}</button>
    <button className="quiet-button theme-control" type="button" aria-label={locale === "ru" ? "Переключить цветовую тему" : "Switch color theme"}
      aria-pressed={theme === "dark"} onClick={() => {
        const next = theme === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        write("portal_theme", next);
      }}>{theme === "dark" ? "☀" : "☾"}</button>
  </div>;
}
