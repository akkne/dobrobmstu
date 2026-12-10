import { LandingFooter, LandingHeader } from "../../landing/layout";
import { NewsList } from "../../landing/news";
import { landing } from "../../landing/copy";
import { preferences } from "../../lib/preferences";
import "../landing.css";

export async function generateMetadata() {
  const { locale } = await preferences();
  return { title: landing[locale].all };
}

export default async function Archive({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const [{ locale, theme }, { cursor }] = await Promise.all([preferences(), searchParams]);
  const text = landing[locale];
  return <>
    <LandingHeader locale={locale} theme={theme} />
    <main id="main" className="shell section-pad">
      <h1>{text.all}</h1>
      <NewsList locale={locale} limit={12} cursor={typeof cursor === "string" ? cursor : undefined} />
    </main>
    <LandingFooter locale={locale} />
  </>;
}
