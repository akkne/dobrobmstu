/* eslint-disable @next/next/no-img-element -- The browser reads public media through the News endpoint. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Media, NewsMarkdown } from "../../../components/markdown";
import { landing } from "../../../landing/copy";
import { LandingFooter, LandingHeader } from "../../../landing/layout";
import { NewsDate } from "../../../landing/news";
import { Retry } from "../../../landing/retry";
import { detail, excerpt } from "../../../lib/news";
import { preferences } from "../../../lib/preferences";
import "../../landing.css";

const getArticle = cache(detail);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getArticle(id);
  if (!result.value) return { robots: { index: false, follow: false } };
  return { title: result.value.title, description: excerpt(result.value.body) };
}

export default async function Article({ params }: { params: Promise<{ id: string }> }) {
  const [{ locale, theme }, { id }] = await Promise.all([preferences(), params]);
  const text = landing[locale];
  const result = await getArticle(id);
  if (result.failure === "missing") notFound();
  const article = result.value;
  const cover = article?.attachments.find(item => item.id === article.coverAttachmentId && item.mediaType.startsWith("image/"));
  const embedded = article?.body.toLowerCase() ?? "";
  const downloads = article?.attachments.filter(item => item.id !== cover?.id && !embedded.includes("attachment:" + item.id.toLowerCase())) ?? [];
  return <>
    <LandingHeader locale={locale} theme={theme} />
    <main id="main" className="shell section-pad article-shell">
      <Link href="/news">← {text.all}</Link>
      {article ? <article className="article-body">
        <h1>{article.title}</h1>
        <NewsDate value={article.publishedAt} locale={locale} />
        {cover && <img src={cover.url} alt={cover.altText ?? ""} className="article-cover" decoding="async" />}
        <NewsMarkdown body={article.body} attachments={article.attachments} locale={locale} />
        {!!downloads.length && <section className="article-attachments" aria-labelledby="downloads-title">
          <h2 id="downloads-title">{text.attachments}</h2>
          <ul>{downloads.map(item => <li key={item.id}><Media attachment={item} locale={locale} /></li>)}</ul>
        </section>}
      </article> : <div className="notice"><h1>{text.error}</h1><Retry label={text.retry} /></div>}
    </main>
    <LandingFooter locale={locale} />
  </>;
}
