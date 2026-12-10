import type { Metadata } from "next";
import { preferences } from "../lib/preferences";
import "./portal.css";

export const metadata: Metadata = {
  title: { default: "поток. · potok.", template: "%s · поток." },
  description: "Единая цифровая университетская платформа. Your university in one place.",
};

export default async function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, theme } = await preferences();
  return <html lang={locale} data-theme={theme}><body>
    <a className="skip" href="#main">{locale === "ru" ? "Перейти к содержимому" : "Skip to content"}</a>
    {children}
  </body></html>;
}
