"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Language } from "../lectures/copy";
import { BurmalstuLogo, MoonIcon, SunIcon } from "./icons";
import { useTheme } from "./useTheme";

type TopBarProps = {
  language: Language;
  onLanguage: (lang: Language) => void;
  section: string;
  languageLabel: string;
};

export function TopBar({
  language,
  onLanguage,
  section,
  languageLabel,
}: TopBarProps) {
  const { theme, toggleTheme } = useTheme();
  const isCallsPage = usePathname() === "/calls";
  const BrandLink = isCallsPage ? "a" : Link;
  const brand = "Burmalstu";
  const themeLabel =
    language === "ru"
      ? "Переключить тему оформления"
      : "Toggle color theme";

  return (
    <header className="glass-topbar sticky top-0 z-30 flex min-h-[56px] items-center justify-between gap-3 px-[clamp(14px,3vw,28px)] py-2">
      <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <BrandLink
            href={isCallsPage ? "/" : "/calls"}
            className="group inline-flex min-h-[40px] items-center gap-2 text-[19px] font-bold tracking-[-0.045em] text-ink whitespace-nowrap no-underline"
          >
            <BurmalstuLogo className="h-[21px] w-[25px] text-accent transition-transform duration-300 group-hover:scale-105" />
            <span>{brand}</span>
          </BrandLink>
          <span className="hidden sm:inline border-l border-glass-border pl-3.5 text-[13px] font-medium text-ink-muted truncate">
            {section}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={themeLabel}
            aria-pressed={theme === "dark"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-glass-border bg-glass-strong text-ink shadow-[var(--shadow-glass)] transition-colors hover:bg-selected cursor-pointer"
          >
            {theme === "dark" ? (
              <SunIcon className="h-[17px] w-[17px]" />
            ) : (
              <MoonIcon className="h-[17px] w-[17px]" />
            )}
          </button>

          <div
            role="group"
            aria-label={languageLabel}
            className="inline-flex items-center rounded-full border border-glass-border bg-inset p-0.5 shadow-[var(--shadow-glass)]"
          >
            {(["ru", "en"] as const).map((value) => {
              const active = language === value;
              return (
                <button
                  key={value}
                  type="button"
                  lang={value}
                  aria-pressed={active}
                  onClick={() => onLanguage(value)}
                  className={`min-h-[34px] min-w-[40px] rounded-full px-2.5 text-[12px] font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-accent-cta text-white shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {value.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
