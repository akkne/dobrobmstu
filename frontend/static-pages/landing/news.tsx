/* eslint-disable @next/next/no-img-element -- The browser reads public media through the News endpoint. */
import Link from "next/link";
import { Waves } from "../components/brand";
import type { Locale } from "../../admin/src/contracts";
import { excerpt, feed, type Publication } from "../lib/news";
import { landing } from "./copy";
import { Retry } from "./retry";

export function NewsDate({ value, locale }: { value: string; locale: Locale }) {
  return <time dateTime={value}>{new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Moscow" }).format(new Date(value))}</time>;
}

function Card({ article, locale }: { article: Publication; locale: Locale }) {
  const cover = article.attachments.find(item => item.id === article.coverAttachmentId && item.mediaType.startsWith("image/"));
  return <article className="panel news-card">
    <Link href={"/news/" + article.id} className="news-card-link">
      {cover ? <img src={cover.url} alt={cover.altText ?? ""} className="news-cover" loading="lazy" decoding="async" />
        : <div className="news-cover news-cover-placeholder"><Waves /></div>}
      <div className="news-card-copy">
        <NewsDate value={article.publishedAt} locale={locale} />
        <h2>{article.title}</h2>
        <p>{excerpt(article.body)}</p>
      </div>
    </Link>
  </article>;
}

export async function NewsList({ locale, limit, cursor, home }: {
  locale: Locale; limit: number; cursor?: string; home?: boolean;
}) {
  const text = landing[locale];
  const result = await feed(limit, cursor);
  if (!result.value) return <div className="notice" role="status">{text.error} <Retry label={text.retry} /></div>;
  const { items, nextCursor } = result.value;
  return <>
    {items.length ? <div className="news-grid">
      {items.map(article => <Card key={article.id} article={article} locale={locale} />)}
    </div> : <p className="notice">{text.empty}</p>}
    {!home && (cursor || nextCursor) && <nav className="actions news-pagination" aria-label={text.all}>
      {cursor && <Link className="button" href="/news">{text.previous}</Link>}
      {nextCursor && <Link className="button" href={{ pathname: "/news", query: { cursor: nextCursor } }}>{text.more} →</Link>}
    </nav>}
  </>;
}
