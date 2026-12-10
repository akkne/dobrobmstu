"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bookmark,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  Compass,
  FlaskConical,
  MapPin,
  Newspaper,
  Pin,
  Search,
  Share2,
  Sparkles,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { GlassModal } from "@/components/ui/GlassModal";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StateBlock } from "@/components/ui/StateBlock";
import { fetchCampusNews } from "@/lib/api/portal";
import {
  DEMO_NEWS_ARTICLES,
  mergeLiveNews,
  NEWS_CATEGORY_META,
  newsBody,
  newsSummary,
  newsTitle,
  type CampusNewsArticle,
  type NewsCategory,
} from "@/lib/domain/news-data";
import { tr } from "@/lib/i18n/dictionaries";
import { formatDay } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";
import { usePortal } from "@/lib/store/PortalContext";

type NewsFilter = NewsCategory | "all" | "saved";

function CategoryIcon({ category }: { category: NewsCategory }) {
  switch (category) {
    case "study":
      return <BookOpen className="h-4 w-4" aria-hidden="true" />;
    case "campus":
      return <Building2 className="h-4 w-4" aria-hidden="true" />;
    case "science":
      return <FlaskConical className="h-4 w-4" aria-hidden="true" />;
    case "events":
      return <Sparkles className="h-4 w-4" aria-hidden="true" />;
  }
}

function categoryLabel(category: NewsCategory, lang: Language): string {
  const meta = NEWS_CATEGORY_META[category];
  return lang === "en" ? meta.labelEn : meta.labelRu;
}

export function NewsView() {
  const params = useSearchParams();
  const initialArticleId = params.get("id");
  const { lang, authMode, ssoUser, announce } = usePortal();

  const [liveArticles, setLiveArticles] = useState<CampusNewsArticle[] | null>(null);
  const [filter, setFilter] = useState<NewsFilter>("all");
  const [query, setQuery] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>(["winter-session-retakes"]);
  const [selection, setSelection] = useState<{ base: string | null; id: string | null }>({
    base: initialArticleId,
    id: initialArticleId,
  });
  const openId = selection.base === initialArticleId ? selection.id : initialArticleId;
  const setOpenId = (id: string | null) => setSelection({ base: initialArticleId, id });

  useEffect(() => {
    if (authMode !== "live" || !ssoUser) return;
    let active = true;
    void fetchCampusNews(lang)
      .then((res) => {
        if (active && res.items.length > 0) {
          setLiveArticles(mergeLiveNews(res.items));
        }
      })
      .catch(() => {
        // Keep demo fallback items when news endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, [authMode, ssoUser, lang]);

  const isLiveData = authMode === "live" && liveArticles !== null;
  const articles = useMemo(
    () => (isLiveData ? liveArticles : DEMO_NEWS_ARTICLES),
    [isLiveData, liveArticles],
  );

  const toggleSaved = (id: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      announce(
        exists
          ? tr(lang, "Удалено из закладок", "Removed from bookmarks")
          : tr(lang, "Новость сохранена в закладки", "Saved to bookmarks"),
      );
      return next;
    });
  };

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return articles.filter((item) => {
      if (filter === "saved" && !savedIds.includes(item.id)) return false;
      if (filter !== "all" && filter !== "saved" && item.category !== filter) return false;
      if (!needle) return true;
      return (
        item.titleRu.toLowerCase().includes(needle) ||
        item.titleEn.toLowerCase().includes(needle) ||
        item.summaryRu.toLowerCase().includes(needle) ||
        item.summaryEn.toLowerCase().includes(needle) ||
        item.locationRu.toLowerCase().includes(needle) ||
        item.locationEn.toLowerCase().includes(needle) ||
        item.tagsRu.some((t) => t.toLowerCase().includes(needle)) ||
        item.tagsEn.some((t) => t.toLowerCase().includes(needle))
      );
    });
  }, [articles, filter, savedIds, needle]);

  const pinnedArticles = articles.filter((a) => a.pinned);
  const eventsCount = articles.filter((a) => a.category === "events").length;
  const featured =
    filter === "all" && !needle ? pinnedArticles[0] ?? filtered[0] ?? null : null;
  const gridArticles = featured ? filtered.filter((a) => a.id !== featured.id) : filtered;
  const activeArticle = openId ? articles.find((a) => a.id === openId) ?? null : null;

  return (
    <div className="grid gap-5">
      <PageHeader
        title={tr(lang, "Новости кампуса", "Campus news")}
        subtitle={tr(
          lang,
          "Объявления учебного офиса, сервисов кампуса, науки и студенческих событий",
          "Announcements from academic office, campus services, research and student events",
        )}
        eyebrow={
          <Chip neutral>
            {isLiveData ? tr(lang, "Сервис", "Live") : tr(lang, "Демо", "Demo")}
          </Chip>
        }
        backHref="/university"
        backLabel={tr(lang, "Университет", "University")}
        actions={
          <Link href="/navigation" className="btn-glass-pill">
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Навигация по кампусу", "Campus navigation")}</span>
          </Link>
        }
      />

      <div className="overview-reveal grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <InteractiveCard accent="blue" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Публикаций", "Total stories")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-blue)] text-[var(--tint-blue-ink)]">
              <Newspaper className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {articles.length}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="teal" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "Закреплённые", "Pinned updates")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-teal)] text-[var(--tint-teal-ink)]">
              <Pin className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {pinnedArticles.length}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="amber" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "События кампуса", "Campus events")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-amber)] text-[var(--tint-amber-ink)]">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {eventsCount}
          </strong>
        </InteractiveCard>

        <InteractiveCard accent="violet" rim dotGrid tilt={false} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[12px] font-medium text-ink-muted">
              {tr(lang, "В закладках", "Bookmarked")}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--tint-violet)] text-[var(--tint-violet-ink)]">
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <strong className="tabular-num text-[21px] sm:text-[26px] font-bold tracking-tight text-ink">
            {savedIds.length}
          </strong>
        </InteractiveCard>
      </div>

      <InteractiveCard
        rim
        tilt={false}
        accent="blue"
        className="overview-reveal flex flex-wrap items-center justify-between gap-3"
      >
        <SegmentedControl<NewsFilter>
          layoutId="news-category-filter"
          ariaLabel={tr(lang, "Категория новостей", "News category")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: tr(lang, "Все", "All"), count: articles.length },
            { value: "study", label: tr(lang, "Учёба", "Study") },
            { value: "campus", label: tr(lang, "Кампус", "Campus") },
            { value: "science", label: tr(lang, "Наука", "Science") },
            { value: "events", label: tr(lang, "События", "Events") },
            { value: "saved", label: tr(lang, "Закладки", "Saved"), count: savedIds.length },
          ]}
        />

        <label className="glass-inset flex min-w-[220px] flex-1 sm:flex-initial sm:w-[280px] items-center gap-2 rounded-full px-3.5 py-2">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(lang, "Поиск по новостям и корпусам", "Search news or buildings")}
            aria-label={tr(lang, "Поиск по новостям", "Search news")}
            className="w-full min-w-0 bg-transparent text-[13px] text-ink outline-none"
          />
        </label>
      </InteractiveCard>

      {featured && (
        <InteractiveCard
          as="article"
          rim
          dotGrid
          tilt={false}
          accent={featured.accent}
          className="overview-reveal grid gap-4 bg-linear-to-br from-glass-strong to-accent-soft/30"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Chip>
                <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr(lang, "Главное объявление", "Featured update")}</span>
              </Chip>
              <Chip neutral>{categoryLabel(featured.category, lang)}</Chip>
            </div>
            <span className="tabular-num text-[12px] text-ink-muted">
              {formatDay(featured.publishedAt.slice(0, 10), lang, {
                day: "numeric",
                month: "long",
              })}{" "}
              · {featured.readMinutes} {tr(lang, "мин чтения", "min read")}
            </span>
          </div>

          <div className="grid gap-1.5">
            <h2 className="text-[22px] font-bold tracking-tight text-ink">
              {newsTitle(featured, lang)}
            </h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">
              {newsSummary(featured, lang)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{lang === "en" ? featured.locationEn : featured.locationRu}</span>
              </span>
              <span>· {lang === "en" ? featured.departmentEn : featured.departmentRu}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <GlassPill
                aria-pressed={savedIds.includes(featured.id)}
                onClick={() => toggleSaved(featured.id)}
              >
                <Bookmark
                  className={`h-4 w-4 ${savedIds.includes(featured.id) ? "fill-accent text-accent" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {savedIds.includes(featured.id)
                    ? tr(lang, "В закладках", "Saved")
                    : tr(lang, "Сохранить", "Save")}
                </span>
              </GlassPill>
              <PrimaryPill onClick={() => setOpenId(featured.id)}>
                <span>{tr(lang, "Читать полностью", "Read article")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </PrimaryPill>
            </div>
          </div>
        </InteractiveCard>
      )}

      {filtered.length === 0 ? (
        <StateBlock
          variant="empty"
          icon={<Newspaper className="h-4 w-4" aria-hidden="true" />}
          title={tr(lang, "Новости не найдены", "No news found")}
          message={tr(
            lang,
            "Измените категорию или поисковый запрос.",
            "Try changing the category or search query.",
          )}
        />
      ) : (
        <div className="overview-reveal overview-reveal-secondary grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {gridArticles.map((article) => {
            const isSaved = savedIds.includes(article.id);
            const tags = lang === "en" ? article.tagsEn : article.tagsRu;
            return (
              <InteractiveCard
                key={article.id}
                as="article"
                rim
                dotGrid
                tilt={false}
                accent={article.accent}
                className="flex flex-col justify-between gap-3.5"
              >
                <div className="grid gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--card-accent-bg)] text-[var(--card-accent-ink)]">
                        <CategoryIcon category={article.category} />
                      </span>
                      <div className="min-w-0">
                        <span className="block text-[12px] font-semibold text-accent-text">
                          {categoryLabel(article.category, lang)}
                        </span>
                        <span className="tabular-num block text-[11px] text-ink-muted">
                          {formatDay(article.publishedAt.slice(0, 10), lang, {
                            day: "numeric",
                            month: "short",
                          })}{" "}
                          · {article.readMinutes} {tr(lang, "мин", "min")}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-pressed={isSaved}
                      aria-label={tr(
                        lang,
                        `${isSaved ? "Убрать из закладок" : "Сохранить"} ${newsTitle(article, lang)}`,
                        `${isSaved ? "Remove bookmark" : "Bookmark"} ${newsTitle(article, lang)}`,
                      )}
                      onClick={() => toggleSaved(article.id)}
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-inset text-ink-muted transition-colors hover:bg-selected hover:text-accent-text cursor-pointer"
                    >
                      <Bookmark
                        className={`h-4 w-4 ${isSaved ? "fill-accent text-accent" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="grid gap-1.5">
                    <h2 className="text-[17px] font-bold tracking-tight text-ink wrap-anywhere">
                      {newsTitle(article, lang)}
                    </h2>
                    <p className="text-[13px] leading-relaxed text-ink-muted">
                      {newsSummary(article, lang)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {tags.map((tag) => (
                      <Chip key={tag} neutral className="!px-2 !py-0.5 !text-[11px]">
                        {tag}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted min-w-0">
                    <MapPin className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {lang === "en" ? article.locationEn : article.locationRu}
                    </span>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <GlassPill onClick={() => setOpenId(article.id)}>
                      <span>{tr(lang, "Читать", "Read")}</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </GlassPill>
                  </div>
                </div>
              </InteractiveCard>
            );
          })}
        </div>
      )}

      <GlassModal
        open={Boolean(activeArticle)}
        title={activeArticle ? newsTitle(activeArticle, lang) : ""}
        onClose={() => setOpenId(null)}
        closeLabel={tr(lang, "Закрыть", "Close")}
        wide
      >
        {activeArticle && (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted tabular-num">
              <Chip>{categoryLabel(activeArticle.category, lang)}</Chip>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {formatDay(activeArticle.publishedAt.slice(0, 10), lang, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {activeArticle.readMinutes} {tr(lang, "мин чтения", "min read")}
              </span>
            </div>

            <div className="glass-inset grid gap-1 rounded-[14px] p-3 text-[13px] text-ink-secondary">
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                <span>{lang === "en" ? activeArticle.departmentEn : activeArticle.departmentRu}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
                <span>{lang === "en" ? activeArticle.locationEn : activeArticle.locationRu}</span>
              </div>
            </div>

            <div className="grid gap-3 text-[14px] leading-relaxed text-ink">
              {newsBody(activeArticle, lang).map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
              {activeArticle.relatedHref && (
                <Link
                  href={activeArticle.relatedHref}
                  onClick={() => setOpenId(null)}
                  className="btn-primary-pill"
                >
                  <span>
                    {lang === "en"
                      ? activeArticle.relatedLabelEn
                      : activeArticle.relatedLabelRu}
                  </span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <GlassPill
                aria-pressed={savedIds.includes(activeArticle.id)}
                onClick={() => toggleSaved(activeArticle.id)}
              >
                <Bookmark
                  className={`h-4 w-4 ${
                    savedIds.includes(activeArticle.id) ? "fill-accent text-accent" : ""
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {savedIds.includes(activeArticle.id)
                    ? tr(lang, "В закладках", "Saved")
                    : tr(lang, "В закладки", "Bookmark")}
                </span>
              </GlassPill>
              <GlassPill
                onClick={() => {
                  const shareUrl = `${window.location.origin}/news?id=${encodeURIComponent(activeArticle.id)}`;
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(shareUrl).catch(() => undefined);
                  }
                  announce(tr(lang, "Ссылка на новость скопирована", "Article link copied"));
                }}
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>{tr(lang, "Поделиться", "Share")}</span>
              </GlassPill>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
