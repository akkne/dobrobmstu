import type { Metadata } from "next";
import React from "react";
import "@fontsource-variable/inter/cyrillic.css";
import "@fontsource-variable/inter/latin.css";
import "@fontsource/jetbrains-mono/400.css";
import "./globals.css";
import { PortalProvider } from "@/lib/store/PortalContext";
import { AppShell } from "@/components/shell/AppShell";

export const metadata: Metadata = {
  title: "поток. · Университетский портал",
  description: "Учебный портал МГТУ им. Н.Э. Баумана — расписание, задачи, AI-помощник, мессенджер",
  referrer: "no-referrer",
};

const THEME_INIT_SCRIPT = `
try {
  var saved = JSON.parse(localStorage.getItem("potok.offline.v1") || "null");
  var theme = (saved && (saved.theme === "dark" || saved.theme === "light"))
    ? saved.theme
    : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  if (saved && (saved.lang === "en" || saved.lang === "ru")) {
    document.documentElement.lang = saved.lang;
  }
} catch (e) {}
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <PortalProvider>
          <AppShell>{children}</AppShell>
        </PortalProvider>
      </body>
    </html>
  );
}
