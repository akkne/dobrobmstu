import type { Metadata } from "next";
import type { ReactElement, ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Лекторий · поток.",
  description: "Аудиолекции и онлайн-конференции портала «поток.»",
  referrer: "no-referrer",
};

const THEME_INIT_SCRIPT = `
try {
  var theme = localStorage.getItem("potok.calling.theme");
  if (theme !== "dark" && theme !== "light") {
    var portal = JSON.parse(localStorage.getItem("potok.offline.v1") || "null");
    theme = (portal && (portal.theme === "dark" || portal.theme === "light"))
      ? portal.theme
      : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  document.documentElement.dataset.theme = theme;
} catch (e) {}
`;

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <html lang="ru" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
