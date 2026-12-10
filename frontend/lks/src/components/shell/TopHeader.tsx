"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, LogOut, MessageCircle, Moon, Search, Sun, Users } from "lucide-react";
import { openAuthAfterSignOut, teacherHome } from "@/lib/auth-navigation";
import { Chip, UserAvatar } from "@/components/ui/Badges";
import { RoundButton } from "@/components/ui/Buttons";
import { BurmalstuLogo } from "@/components/ui/BurmalstuLogo";
import { BRAND_NAME, SCREEN_TITLES, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

function resolveScreenKey(pathname: string, searchView?: string | null): string {
  if (pathname === "/") return "overview";
  if (pathname.startsWith("/lesson")) return "study";
  if (pathname.startsWith("/room/")) return "room";
  if (pathname === "/schedule") {
    return searchView === "calendar" ? "calendar" : "study";
  }
  const seg = pathname.split("/")[1] || "overview";
  return SCREEN_TITLES[seg] ? seg : "overview";
}

export function TopHeader({ searchView, teacher = false }: { searchView?: string | null; teacher?: boolean }) {
  const [signingOut, setSigningOut] = useState(false);
  const pathname = usePathname();
  const {
    authMode,
    lang,
    theme,
    toggleLang,
    toggleTheme,
    openDialog,
    dialog,
    displayName,
    profileInfo,
    selectedGroupName,
    signOut,
  } = usePortal();

  const screenKey = resolveScreenKey(pathname, searchView);
  const crumb = word(lang, SCREEN_TITLES[screenKey] ?? SCREEN_TITLES.overview);
  const brand = word(lang, BRAND_NAME);
  const isAuth = pathname === "/auth";
  const showStudentControls = !isAuth && !teacher;
  const teacherLabel = tr(lang, "Кабинет преподавателя", "Teacher workspace");
  const sectionName = teacher && pathname === teacherHome ? teacherLabel : crumb;

  return (
    <header className={`sticky top-0 z-30 min-h-[56px] px-[clamp(14px,2.4vw,26px)] py-2 flex items-center gap-3 ${isAuth ? "justify-end" : "glass-topbar justify-between"}`}>
      {!isAuth && (
        <div className="flex min-w-0 items-center gap-3.5">
          <Link
            href={teacher ? teacherHome : "/"}
            aria-label={`${brand}, ${teacher ? teacherLabel : word(lang, SCREEN_TITLES.overview)}`}
            className="group inline-flex items-center gap-2 text-[19px] font-bold tracking-[-0.045em] text-ink whitespace-nowrap"
          >
            <BurmalstuLogo className="h-[22px] w-[26px] text-accent transition-transform duration-300 group-hover:scale-105" />
            <span>{brand}</span>
          </Link>
          <span className="hidden lg:inline-block min-w-0 truncate border-l border-glass-border pl-3.5 text-[13px] font-medium text-ink-muted">
            {sectionName}
          </span>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {showStudentControls && (
          <Chip neutral>{authMode === "live" ? tr(lang, "Сеть", "Live") : tr(lang, "Демо", "Demo")}</Chip>
        )}

        {showStudentControls && selectedGroupName && (
          <button
            type="button"
            onClick={() => openDialog("group")}
            aria-label={tr(lang, `Выбор потока: ${selectedGroupName}`, `Switch section: ${selectedGroupName}`)}
            aria-haspopup="dialog"
            aria-expanded={dialog === "group"}
            className="hidden sm:inline-flex btn-glass-pill !min-h-[34px] !px-2.5 !text-[12px] cursor-pointer"
          >
            <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="max-w-[110px] truncate tabular-num">{selectedGroupName}</span>
          </button>
        )}

        {teacher && pathname === teacherHome && (
          <Link href="/messages" aria-label={word(lang, SCREEN_TITLES.messages)}
            className="btn-glass-pill !min-h-[34px] !px-2.5">
            <MessageCircle className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{word(lang, SCREEN_TITLES.messages)}</span>
          </Link>
        )}

        {(isAuth || teacher) && (
          <>
            <RoundButton
              onClick={toggleLang}
              aria-label={tr(lang, "Переключить язык интерфейса", "Switch interface language")}
              aria-pressed={lang === "en"}
              className="bg-glass-strong border border-glass-border text-[12px] font-semibold"
            >
              {lang.toUpperCase()}
            </RoundButton>

            <RoundButton
              ghost
              onClick={toggleTheme}
              aria-label={tr(lang, "Переключить тему оформления", "Toggle color theme")}
              aria-pressed={theme === "dark"}
            >
              {theme === "dark" ? (
                <Sun className="h-[17px] w-[17px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[17px] w-[17px]" aria-hidden="true" />
              )}
            </RoundButton>
          </>
        )}

        {teacher && (
          <RoundButton
            ghost
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              await signOut();
              openAuthAfterSignOut(lang);
            }}
            aria-label={tr(lang, "Выйти", "Sign out")}
          >
            <LogOut className="size-4" aria-hidden="true" />
          </RoundButton>
        )}

        {showStudentControls && (
          <>
            <button
              type="button"
              onClick={() => openDialog("search")}
              aria-label={tr(lang, "Поиск по порталу", "Search portal")}
              aria-keyshortcuts="Control+K Meta+K"
              className="inline-flex h-[34px] w-[34px] md:w-auto md:px-3 items-center justify-center gap-2 rounded-full hover:bg-hover md:bg-glass-strong md:border md:border-glass-border md:hover:bg-selected md:hover:border-accent text-ink transition-colors cursor-pointer"
            >
              <Search className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
              <span className="hidden md:inline text-[12px] font-medium text-ink-muted">
                {tr(lang, "Поиск", "Search")}
              </span>
              <kbd className="hidden lg:inline-flex items-center rounded bg-inset px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-muted border border-hairline">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => openDialog("account-menu")}
              aria-label={tr(lang, `Профиль: ${displayName}`, `Profile: ${displayName}`)}
              aria-haspopup="dialog"
              aria-expanded={dialog === "account-menu"}
              className="btn-glass-pill !min-h-[36px] !px-1.5 sm:!pr-2.5 sm:!pl-1 cursor-pointer"
            >
              <UserAvatar name={displayName} avatarUrl={profileInfo.avatar} size="sm" />
              <span className="hidden sm:inline max-w-[115px] truncate text-[13px] font-semibold">
                {displayName}
              </span>
              <ChevronDown className="hidden sm:inline h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
