"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Building2,
  CalendarPlus,
  Compass,
  GraduationCap,
  Map as MapIcon,
  MapPin,
  Newspaper,
  QrCode,
  Search,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { InteractiveCard, type CardAccent } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { fetchCampusNews, fetchStudentGrades } from "@/lib/api/portal";
import { UNIVERSITY_WIDGETS } from "@/lib/domain/demo-data";
import { tr, word } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

const WIDGET_ACCENTS: Record<string, CardAccent> = {
  "campus-map": "blue",
  booking: "teal",
  faculty: "violet",
  "qr-codes": "amber",
  teams: "emerald",
};

function WidgetIcon({ icon, large = false }: { icon: string; large?: boolean }) {
  const cls = large ? "h-6 w-6" : "h-5 w-5";
  switch (icon) {
    case "map":
      return <MapIcon className={cls} aria-hidden="true" />;
    case "calendar-plus":
      return <CalendarPlus className={cls} aria-hidden="true" />;
    case "user":
      return <User className={cls} aria-hidden="true" />;
    case "qr-code":
      return <QrCode className={cls} aria-hidden="true" />;
    case "users":
      return <Users className={cls} aria-hidden="true" />;
    default:
      return <Sparkles className={cls} aria-hidden="true" />;
  }
}

interface NewsCard {
  id: string;
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  publishedAt: string;
}

interface GradeCard {
  gradeId: string;
  subject: string;
  value: string;
  scale: string;
  assessedAt: string;
}

const DEMO_NEWS: NewsCard[] = [
  {
    id: "demo-news-1",
    titleRu: "Оформление кампусных пропусков",
    titleEn: "Campus pass issuance",
    bodyRu: "Студенческий офис принимает заявки в Главном корпусе по будням 10:00–17:00.",
    bodyEn: "Student office accepts applications in the Main Building on weekdays 10:00–17:00.",
    publishedAt: "2026-12-09T09:00:00+03:00",
  },
  {
    id: "demo-news-2",
    titleRu: "Зимняя сессия и пересдачи",
    titleEn: "Winter exams and retake slots",
    bodyRu: "Предварительные слоты пересдач открыты в разделе «Учёба».",
    bodyEn: "Preliminary retake windows are open inside the Study workspace.",
    publishedAt: "2026-12-08T15:30:00+03:00",
  },
];

const DEMO_GRADES: GradeCard[] = [
  {
    gradeId: "demo-grade-1",
    subject: "Математический анализ",
    value: "5 (отлично)",
    scale: "РК-1",
    assessedAt: "2026-12-04",
  },
  {
    gradeId: "demo-grade-2",
    subject: "Алгоритмизация и программирование",
    value: "48 / 50",
    scale: "Лаб. практикум",
    assessedAt: "2026-12-06",
  },
];

export function UniversityView() {
  const router = useRouter();
  const { lang, authMode, ssoUser, openDialog } = usePortal();
  const [liveNews, setLiveNews] = useState<NewsCard[] | null>(null);
  const [liveGrades, setLiveGrades] = useState<GradeCard[] | null>(null);

  useEffect(() => {
    if (authMode !== "live" || !ssoUser) return;
    let active = true;
    void fetchCampusNews(lang)
      .then((res) => {
        if (active && res.items.length > 0) setLiveNews(res.items);
      })
      .catch(() => {
        // Keep demo fallback items if news endpoint is offline
      });
    void fetchStudentGrades(lang)
      .then((res) => {
        if (active && res.items.length > 0) setLiveGrades(res.items);
      })
      .catch(() => {
        // Keep demo fallback grades
      });
    return () => {
      active = false;
    };
  }, [authMode, ssoUser, lang]);

  const news = authMode === "live" && liveNews ? liveNews : DEMO_NEWS;
  const grades = authMode === "live" && liveGrades ? liveGrades : DEMO_GRADES;

  const campusMapWidget = UNIVERSITY_WIDGETS.find((w) => w.id === "campus-map");
  const bookingWidget = UNIVERSITY_WIDGETS.find((w) => w.id === "booking");
  const secondaryWidgets = UNIVERSITY_WIDGETS.filter(
    (w) => w.id !== "campus-map" && w.id !== "booking",
  );

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Университет", "University")}
        subtitle={tr(
          lang,
          "Сервисы кампуса, аудитории, навигация и команды",
          "Campus services, classrooms, navigation and teams",
        )}
        actions={
          <>
            <Link href="/rooms" className="btn-glass-pill">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Аудитории", "Rooms")}</span>
            </Link>
            <Link href="/requests" className="btn-glass-pill">
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Заявки", "Requests")}</span>
            </Link>
            <Link href="/search" className="btn-glass-pill">
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Поиск", "Search")}</span>
            </Link>
          </>
        }
      />

      <div className="overview-reveal grid grid-cols-1 lg:grid-cols-12 gap-4">
        {campusMapWidget && (
          <InteractiveCard
            as="button"
            rim
            dotGrid
            accent="blue"
            padded={false}
            onClick={() => router.push("/navigation")}
            aria-label={tr(
              lang,
              `${campusMapWidget.title[0]}: ${campusMapWidget.description[0]}`,
              `${campusMapWidget.title[1]}: ${campusMapWidget.description[1]}`,
            )}
            className="group lg:col-span-7 h-full w-full p-[clamp(18px,2.2vw,26px)] flex flex-col justify-between gap-5 bg-linear-to-br from-glass-strong to-accent-soft/35"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25 transition-transform duration-300 group-hover:scale-105">
                  <WidgetIcon icon={campusMapWidget.icon} large />
                </span>
                <Chip>
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr(lang, "Навигация", "Navigation")}</span>
                </Chip>
              </div>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-inset text-ink-muted transition-all duration-200 group-hover:bg-accent-cta group-hover:text-accent-cta-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            <div className="grid gap-1.5">
              <h2 className="text-[20px] font-bold tracking-tight text-ink transition-colors group-hover:text-accent-text">
                {word(lang, campusMapWidget.title)}
              </h2>
              <p className="text-[14px] leading-relaxed text-ink-muted">
                {word(lang, campusMapWidget.description)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {[
                tr(lang, "Главный корпус", "Main building"),
                tr(lang, "Учебный корпус", "Academic building"),
                tr(lang, "Главный вход", "Main entrance"),
              ].map((landmark) => (
                <span
                  key={landmark}
                  className="glass-inset inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink-secondary"
                >
                  <MapPin className="h-3 w-3 text-accent" aria-hidden="true" />
                  <span>{landmark}</span>
                </span>
              ))}
            </div>
          </InteractiveCard>
        )}

        {bookingWidget && (
          <InteractiveCard
            as="button"
            rim
            dotGrid
            accent="teal"
            padded={false}
            onClick={() => openDialog("university-widget", bookingWidget.id)}
            aria-label={tr(
              lang,
              `${bookingWidget.title[0]}: ${bookingWidget.description[0]}`,
              `${bookingWidget.title[1]}: ${bookingWidget.description[1]}`,
            )}
            className="group lg:col-span-5 h-full w-full p-[clamp(18px,2.2vw,26px)] flex flex-col justify-between gap-5 bg-linear-to-br from-glass-strong to-[var(--tint-teal)]/40"
          >
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25 transition-transform duration-300 group-hover:scale-105">
                  <WidgetIcon icon={bookingWidget.icon} large />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tint-teal)] px-3 py-1 text-[12px] font-semibold text-[var(--tint-teal-ink)]">
                  {tr(lang, "Аудитории", "Rooms")}
                </span>
              </div>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-inset text-ink-muted transition-all duration-200 group-hover:bg-accent-cta group-hover:text-accent-cta-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            <div className="grid gap-1.5">
              <h2 className="text-[20px] font-bold tracking-tight text-ink transition-colors group-hover:text-accent-text">
                {word(lang, bookingWidget.title)}
              </h2>
              <p className="text-[14px] leading-relaxed text-ink-muted">
                {word(lang, bookingWidget.description)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {[
                tr(lang, "Проектор", "Projector"),
                tr(lang, "Компьютеры", "Computers"),
                tr(lang, "Свободные слоты", "Available slots"),
              ].map((tag) => (
                <span
                  key={tag}
                  className="glass-inset rounded-full px-3 py-1 text-[12px] font-medium text-ink-secondary"
                >
                  {tag}
                </span>
              ))}
            </div>
          </InteractiveCard>
        )}
      </div>

      <div className="overview-reveal grid grid-cols-1 sm:grid-cols-3 gap-4">
        {secondaryWidgets.map((widget) => {
          const accent = WIDGET_ACCENTS[widget.id] ?? "blue";
          return (
            <InteractiveCard
              key={widget.id}
              as="button"
              rim
              dotGrid
              accent={accent}
              padded={false}
              onClick={() => openDialog("university-widget", widget.id)}
              aria-label={tr(
                lang,
                `${widget.title[0]}: ${widget.description[0]}`,
                `${widget.title[1]}: ${widget.description[1]}`,
              )}
              className="group h-full w-full p-[clamp(16px,2vw,22px)] flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25 transition-transform duration-300 group-hover:scale-105">
                  <WidgetIcon icon={widget.icon} />
                </span>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-inset text-ink-muted transition-all duration-200 group-hover:bg-accent-cta group-hover:text-accent-cta-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-[16px] font-bold tracking-tight text-ink transition-colors group-hover:text-accent-text">
                  {word(lang, widget.title)}
                </h2>
                <p className="text-[13px] leading-snug text-ink-muted">
                  {word(lang, widget.description)}
                </p>
              </div>
            </InteractiveCard>
          );
        })}
      </div>

      <div className="overview-reveal overview-reveal-secondary grid grid-cols-1 lg:grid-cols-2 gap-4">
        <InteractiveCard
          as="section"
          aria-labelledby="university-news-heading"
          rim
          dotGrid
          tilt={false}
          accent="blue"
          className="grid gap-3 content-start"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
                <Newspaper className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="university-news-heading" className="text-[18px] font-bold tracking-tight text-ink">
                {tr(lang, "Новости кампуса", "Campus news")}
              </h2>
            </div>
            <Chip neutral>
              {authMode === "live" ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
            </Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {news.map((item) => (
              <article
                key={item.id}
                className="rounded-xl px-2.5 py-2.5 grid gap-1.5 transition-colors hover:bg-hover"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-ink">
                    {lang === "en" ? item.titleEn : item.titleRu}
                  </h3>
                  <span className="rounded-full bg-inset px-2 py-0.5 text-[11px] font-medium text-ink-muted tabular-nums shrink-0">
                    {formatDay(item.publishedAt.slice(0, 10), lang, {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
                <p className="text-[13px] text-ink-muted">
                  {lang === "en" ? item.bodyEn : item.bodyRu}
                </p>
              </article>
            ))}
          </div>
        </InteractiveCard>

        <InteractiveCard
          as="section"
          aria-labelledby="university-grades-heading"
          rim
          dotGrid
          tilt={false}
          accent="emerald"
          className="grid gap-3 content-start"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--tint-emerald)] text-[var(--tint-emerald-ink)]">
                <GraduationCap className="size-[18px]" aria-hidden="true" />
              </span>
              <h2 id="university-grades-heading" className="text-[18px] font-bold tracking-tight text-ink">
                {tr(lang, "Успеваемость", "Academic progress")}
              </h2>
            </div>
            <Chip neutral>
              {authMode === "live" ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
            </Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {grades.map((g) => (
              <div
                key={g.gradeId}
                className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-hover"
              >
                <div className="min-w-0">
                  <strong className="block truncate text-[14px] text-ink">{g.subject}</strong>
                  <span className="text-[12px] text-ink-muted tabular-nums">
                    {g.scale} ·{" "}
                    {formatDay(g.assessedAt.slice(0, 10), lang, {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
                <Chip>{g.value}</Chip>
              </div>
            ))}
          </div>
        </InteractiveCard>
      </div>
    </div>
  );
}
