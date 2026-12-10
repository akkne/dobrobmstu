"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bookmark } from "lucide-react";
import { GlassModal } from "@/components/ui/GlassModal";
import { GlassPill } from "@/components/ui/Buttons";
import { InteractiveCard } from "@/components/ui/InteractiveCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import { fetchCampusNews } from "@/lib/api/portal";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { newsBody, newsSummary, newsTitle } from "@/lib/domain/news-data";
import { tr } from "@/lib/i18n/dictionaries";
import { dateShort } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function NewsView() {
  const { lang, ssoUser } = usePortal();
  const linkedId = useSearchParams().get("id");
  const [selection, setSelection] = useState<{ link: string | null; article: string | null }>();
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [onlySaved, setOnlySaved] = useState(false);
  const [attempt, retry] = useState(0);
  const state = useRoutingQuery(ssoUser ? `${ssoUser.id}:${lang}:${attempt}` : null,
    (signal) => fetchCampusNews(lang, signal));
  const articles = state.status === "ready" ? state.value.items : [];
  const selected = selection?.link === linkedId ? selection.article : linkedId;
  const article = articles.find(item => item.id === selected);
  const needle = query.trim().toLocaleLowerCase(lang);
  const shown = articles.filter(item => (!onlySaved || saved.includes(item.id)) &&
    `${newsTitle(item, lang)}\n${newsBody(item, lang)}`.toLocaleLowerCase(lang).includes(needle));

  return (
    <div className="grid gap-5">
      <PageHeader title={tr(lang, "Новости кампуса", "Campus news")}
        backHref="/university" backLabel={tr(lang, "Университет", "University")} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid flex-1 gap-1">
          <span>{tr(lang, "Поиск по новостям", "Search news")}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            className="glass-inset rounded-xl px-3 py-2" />
        </label>
        <GlassPill aria-pressed={onlySaved} onClick={() => setOnlySaved(value => !value)}>
          <Bookmark className="size-4" aria-hidden="true" />
          {tr(lang, "Закладки", "Bookmarks")}
        </GlassPill>
      </div>
      {state.status === "loading" && <StateBlock variant="loading" message={tr(lang, "Загрузка новостей…", "Loading news…")} />}
      {state.status === "error" && <StateBlock variant="error"
        message={tr(lang, "Не удалось загрузить новости.", "Could not load news.")}
        retryLabel={tr(lang, "Повторить", "Retry")} onRetry={() => retry(value => value + 1)} />}
      {state.status === "ready" && shown.length === 0 && <StateBlock variant="empty"
        message={articles.length ? tr(lang, "Публикации не найдены.", "No matching publications.")
          : tr(lang, "Публикаций пока нет.", "No publications yet.")} />}
      <div className="grid gap-3 md:grid-cols-2">
        {shown.map(item => (
          <InteractiveCard key={item.id} tilt={false} as="article" className="grid gap-2 min-w-0">
            <time className="text-sm text-ink-muted" dateTime={item.publishedAt}>{dateShort(item.publishedAt.slice(0, 10), lang)}</time>
            <h2 className="font-semibold">
              <button type="button" className="text-left hover:text-accent-text"
                onClick={() => setSelection({ link: linkedId, article: item.id })}>{newsTitle(item, lang)}</button>
            </h2>
            <p className="line-clamp-3 text-sm text-ink-secondary">{newsSummary(item, lang)}</p>
          </InteractiveCard>
        ))}
      </div>
      {article && <GlassModal open closeLabel={tr(lang, "Закрыть", "Close")} title={newsTitle(article, lang)}
        onClose={() => setSelection({ link: linkedId, article: null })}>
        <div className="grid gap-3">
          <p className="whitespace-pre-wrap break-words">{newsBody(article, lang)}</p>
          <GlassPill className="w-fit" aria-pressed={saved.includes(article.id)} onClick={() =>
            setSaved(items => items.includes(article.id) ? items.filter(id => id !== article.id) : [...items, article.id])}>
            <Bookmark className="size-4" aria-hidden="true" />
            {saved.includes(article.id) ? tr(lang, "Удалить из закладок", "Remove bookmark")
              : tr(lang, "Добавить в закладки", "Add bookmark")}
          </GlassPill>
        </div>
      </GlassModal>}
    </div>
  );
}
