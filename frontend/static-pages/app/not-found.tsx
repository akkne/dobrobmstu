import Link from "next/link";
import { preferences } from "../lib/preferences";
import { landing } from "../landing/copy";
import { LandingFooter, LandingHeader } from "../landing/layout";
import "./landing.css";

export default async function NotFound() {
  const { locale, theme } = await preferences();
  return <>
    <LandingHeader locale={locale} theme={theme} />
    <main className="shell section-pad" id="main">
      <h1>{landing[locale].missing}</h1>
      <Link className="button" href="/news">{landing[locale].all}</Link>
    </main>
    <LandingFooter locale={locale} />
  </>;
}
