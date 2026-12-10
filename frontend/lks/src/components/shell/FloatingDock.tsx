"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  Building2,
  CalendarDays,
  GraduationCap,
  Home,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { SHORT_DOCK_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

const DOCK_ITEMS = [
  { id: "overview", href: "/", ru: "Обзор", en: "Overview", Icon: Home },
  { id: "calendar", href: "/calendar", ru: "Календарь", en: "Calendar", Icon: CalendarDays },
  { id: "study", href: "/study", ru: "Учёба", en: "Study", Icon: GraduationCap },
  { id: "ai", href: "/ai", ru: "AI", en: "AI", Icon: Sparkles },
  { id: "messages", href: "/messages", ru: "Мессенджер", en: "Messages", Icon: MessageCircle },
  { id: "university", href: "/university", ru: "Университет", en: "University", Icon: Building2 },
] as const;

export function FloatingDock({ searchView }: { searchView?: string | null }) {
  const pathname = usePathname();
  const { lang, contacts } = usePortal();

  if (pathname === "/login") return null;

  const unreadCount = contacts.filter((c) => c.unread).length;

  const isActive = (id: string): boolean => {
    if (pathname === "/") return id === "overview";
    if (pathname === "/calendar" || (pathname === "/schedule" && searchView === "calendar")) {
      return id === "calendar";
    }
    if (
      pathname === "/study" ||
      (pathname === "/schedule" && searchView !== "calendar") ||
      pathname.startsWith("/lesson")
    ) {
      return id === "study";
    }
    if (pathname === "/ai") return id === "ai";
    if (pathname === "/messages") return id === "messages";
    if (pathname === "/university") return id === "university";
    // /notes, /planner, /lead, /profile, /settings, /rooms, /requests, /tickets, /admin: unselected per DESIGN.md
    return false;
  };

  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3.5 pt-2 pb-[max(18px,env(safe-area-inset-bottom))]">
      <nav
        aria-label={tr(lang, "Основная навигация", "Main navigation")}
        className="glass-dock pointer-events-auto flex w-full sm:w-auto min-h-[54px] items-center justify-center gap-0.5 sm:gap-1 p-[5px]"
      >
        {DOCK_ITEMS.map(({ id, href, ru, en, Icon }) => {
          const current = isActive(id);
          const fullLabel = tr(lang, ru, en);
          const compactPair = SHORT_DOCK_LABELS[id];
          const compactLabel = compactPair ? word(lang, compactPair) : fullLabel;
          const badge = id === "messages" && unreadCount > 0 ? unreadCount : 0;

          return (
            <Link
              key={id}
              href={href}
              aria-label={
                badge > 0
                  ? `${fullLabel} (${badge} ${tr(lang, "непрочитанных", "unread")})`
                  : fullLabel
              }
              aria-current={current ? "page" : undefined}
              className={`group relative z-0 flex flex-1 sm:flex-initial min-w-0 flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 rounded-full py-1.5 sm:py-2 px-1 sm:px-[clamp(10px,1.7vw,20px)] text-[10px] sm:text-[13px] font-semibold transition-colors ${
                current ? "text-accent-text" : "text-ink-secondary hover:text-ink"
              }`}
            >
              {current && (
                <motion.span
                  layoutId="potok-dock-pill"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-full bg-selected shadow-xs ring-1 ring-accent/20"
                />
              )}
              <span className="relative inline-flex">
                <Icon
                  className="h-[17px] w-[17px] shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
                {badge > 0 && (
                  <span
                    aria-hidden="true"
                    className="sm:hidden absolute -top-1.5 -right-2 grid min-w-[14px] h-[14px] place-items-center rounded-full bg-accent-cta px-0.5 text-[9px] font-bold text-white tabular-num"
                  >
                    {badge}
                  </span>
                )}
              </span>
              <span className="hidden sm:inline whitespace-nowrap">{fullLabel}</span>
              {badge > 0 && (
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-grid min-w-[18px] h-[18px] place-items-center rounded-full bg-accent-cta px-1 text-[10px] font-bold text-white tabular-num"
                >
                  {badge}
                </span>
              )}
              <span className="sm:hidden truncate max-w-full leading-tight">{compactLabel}</span>
            </Link>
          );
        })}
      </nav>
    </footer>
  );
}
