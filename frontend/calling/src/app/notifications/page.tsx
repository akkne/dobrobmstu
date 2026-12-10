"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Account } from "../../conference/Account";
import { authRequest, type Person } from "../../conference/api";
import { dictionary } from "../../conference/strings";
import type { Language } from "../../lectures/copy";
import { Settings } from "../../notifications/Settings";
import { TopBar } from "../../ui/TopBar";
import { trackPointerSheen } from "../../ui/pointerSheen";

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
    document.title = `${title} · ${language === "ru" ? "поток." : "potok."}`;
  }, [language, title]);

  function selectLanguage(lang: Language) {
    setLanguage(lang);
    try {
      localStorage.setItem("lecture-language", lang);
    } catch {
      /* Keep selection in memory if storage is unavailable. */
    }
  }

  return (
    <div className="app-canvas">
      <div className="app-canvas-ambient" aria-hidden="true" />
      <TopBar
        language={language}
        onLanguage={selectLanguage}
        section={title}
        languageLabel={language === "ru" ? "Язык" : "Language"}
      />
      <main className="mx-auto grid w-full max-w-[920px] gap-5 px-4 py-6 sm:px-6 sm:py-8 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] sm:text-[34px] font-bold tracking-[-0.03em] text-ink">
            {title}
          </h1>
          <Link href="/calls" className="btn-glass-pill no-underline">
            <span aria-hidden="true">←</span>
            <span>{language === "ru" ? "На главную" : "Home"}</span>
          </Link>
        </div>

        <section
          className="glass-panel glass-panel-interactive p-5 sm:p-6"
          onPointerMove={trackPointerSheen}
        >
          <Account
            request={request}
            t={dictionary[language]}
            user={user}
            onUser={setUser}
            language={language}
          />
        </section>

        {user && (
          <Settings key={user.id} request={request} language={language} />
        )}
      </main>
    </div>
  );
}
