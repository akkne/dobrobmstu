import Link from "next/link";
import { Suspense } from "react";
import { NewsList } from "../landing/news";
import { preferences } from "../lib/preferences";
import { landing } from "../landing/copy";
import { Closing, FeatureSections, Hero, LandingFooter, LandingHeader } from "../landing/layout";
import "./landing.css";

export default async function LandingPage() {
  const { locale, theme } = await preferences();
  const text = landing[locale];
  return <>
    <LandingHeader locale={locale} theme={theme} />
    <main id="main">
      <Hero text={text} /><FeatureSections text={text} />
      <section className="shell section-pad home-news" aria-labelledby="home-news-title">
        <div className="news-heading"><h2 id="home-news-title">{text.latest}</h2><Link className="button" href="/news">{text.all} →</Link></div>
        <Suspense fallback={<div className="news-loading" aria-busy="true" aria-label={text.latest} />}>
          <NewsList locale={locale} limit={6} home />
        </Suspense>
      </section>
      <Closing text={text} />
    </main>
    <LandingFooter locale={locale} />
  </>;
}
