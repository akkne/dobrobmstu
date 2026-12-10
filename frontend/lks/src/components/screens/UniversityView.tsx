"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Building2,
  CalendarPlus,
  FileText,
  GraduationCap,
  Map as MapIcon,
  Newspaper,
  QrCode,
  Search,
  Sparkles,
  Ticket,
  User,
  Users,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPanel } from "@/components/ui/GlassPanel";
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
  documents: "emerald",
  requests: "rose",
  teams: "blue",
  "campus-question": "violet",
};

function WidgetIcon({ icon }: { icon: string }) {
  switch (icon) {
    case "map":
      return <MapIcon className="h-5 w-5" aria-hidden="true" />;
    case "calendar-plus":
      return <CalendarPlus className="h-5 w-5" aria-hidden="true" />;
    case "user":
      return <User className="h-5 w-5" aria-hidden="true" />;
    case "qr-code":
      return <QrCode className="h-5 w-5" aria-hidden="true" />;
    case "file-text":
      return <FileText className="h-5 w-5" aria-hidden="true" />;
    case "ticket":
      return <Ticket className="h-5 w-5" aria-hidden="true" />;
    case "users":
      return <Users className="h-5 w-5" aria-hidden="true" />;
    default:
      return <Sparkles className="h-5 w-5" aria-hidden="true" />;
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

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Университет", "University")}
        subtitle={tr(
          lang,
          "Сервисы кампуса, аудитории, документы и заявки",
          "Campus services, classrooms, documents and workflow requests",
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
            <Link href="/tickets" className="btn-glass-pill">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Обращения", "Tickets")}</span>
            </Link>
            <Link href="/search" className="btn-glass-pill">
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{tr(lang, "Поиск", "Search")}</span>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {UNIVERSITY_WIDGETS.map((widget, idx) => {
          const accent = WIDGET_ACCENTS[widget.id] ?? "blue";
          return (
            <InteractiveCard
              key={widget.id}
              as="button"
              rim
              dotGrid
              accent={accent}
              padded={false}
              onClick={() => {
                if (widget.id === "campus-map") {
                  router.push("/navigation");
                  return;
                }
                openDialog("university-widget", widget.id);
              }}
              aria-label={tr(lang, `${widget.title[0]}: ${widget.description[0]}`, `${widget.title[1]}: ${widget.description[1]}`)}
              className="group h-full w-full p-[clamp(16px,2vw,22px)] flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)] ring-1 ring-inset ring-white/25 transition-transform duration-300 group-hover:scale-105">
                  <WidgetIcon icon={widget.icon} />
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="tabular-num font-mono text-[11px] font-semibold text-ink-muted">
                    0{idx + 1}
                  </span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-inset text-ink-muted transition-all duration-200 group-hover:bg-accent-cta group-hover:text-accent-cta-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassPanel className="grid gap-3 content-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <Newspaper className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Новости кампуса", "Campus news")}</span>
            </h2>
            <Chip neutral>
              {authMode === "live" ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
            </Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {news.map((item) => (
              <article key={item.id} className="py-3 grid gap-1.5">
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
        </GlassPanel>

        <GlassPanel className="grid gap-3 content-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
              <GraduationCap className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>{tr(lang, "Успеваемость", "Academic progress")}</span>
            </h2>
            <Chip neutral>
              {authMode === "live" ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
            </Chip>
          </div>
          <div className="grid divide-y divide-hairline">
            {grades.map((g) => (
              <div key={g.gradeId} className="flex items-center justify-between gap-3 py-3">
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
        </GlassPanel>
      </div>
    </div>
  );
}
