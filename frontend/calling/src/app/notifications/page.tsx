"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Account } from "../../conference/Account";
import { authRequest, type Person } from "../../conference/api";
import { dictionary } from "../../conference/strings";
import type { Language } from "../../lectures/copy";
import { Settings } from "../../notifications/Settings";

export default function NotificationsPage() {
  const [language, setLanguage] = useState<Language>("ru");
  const [user, setUser] = useState<Person | null>(null);
  const request = useMemo(() => authRequest(language), [language]);
  useEffect(() => {
    const desired =
      new URLSearchParams(location.search).get("lang") ??
      localStorage.getItem("lecture-language");
    if (desired === "en") queueMicrotask(() => setLanguage("en"));
  }, []);
  const title = language === "ru" ? "Уведомления" : "Notifications";
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = title;
  }, [language, title]);
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-5 sm:p-8">
      <nav className="flex items-center justify-between">
        <Link href="/calls" className="underline">
          {language === "ru" ? "На главную" : "Home"}
        </Link>
        <div
          role="group"
          aria-label={language === "ru" ? "Язык" : "Language"}
          className="flex gap-2"
        >
          {(["ru", "en"] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              aria-pressed={lang === language}
              className="rounded border border-line p-2 aria-pressed:font-bold"
              onClick={() => {
                setLanguage(lang);
                localStorage.setItem("lecture-language", lang);
              }}
            >
              {lang.toUpperCase()}
            </button>
          ))}
        </div>
      </nav>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <Account
        request={request}
        t={dictionary[language]}
        user={user}
        onUser={setUser}
        language={language}
      />
      {user && <Settings key={user.id} request={request} language={language} />}
    </main>
  );
}
