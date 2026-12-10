import { preferences } from "../lib/preferences";
import { landing } from "../landing/copy";
import { Closing, FeatureSections, Hero, LandingFooter, LandingHeader } from "../landing/layout";
import "./landing.css";

export default async function LandingPage() {
  const { locale, theme } = await preferences();
  const text = landing[locale];
  return <>
    <LandingHeader locale={locale} theme={theme} />
    <main id="main"><Hero text={text} /><FeatureSections text={text} /><Closing text={text} /></main>
    <LandingFooter locale={locale} />
  </>;
}
