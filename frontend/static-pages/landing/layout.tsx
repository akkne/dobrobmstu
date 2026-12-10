import Link from "next/link";
import { Waves } from "../components/brand";
import { Preferences } from "../components/preferences";
import { SkipLink } from "../components/skip-link";
import { accountUrl } from "../lib/config";
import type { Locale } from "../../admin/src/contracts";
import { landing, type LandingCopy } from "./copy";
import { FlowLines, ProductPreview } from "./product-preview";
import { featureVisuals } from "./feature-visuals";

const sections = ["/#features", "/#students", "/#instructors", "/news"];

function Navigation({ locale, text }: { locale: Locale; text: LandingCopy }) {
  return <nav aria-label={locale === "ru" ? "Основная навигация" : "Main navigation"}>
    {sections.map((href, index) => <Link href={href} key={href}>{text.nav[index]}</Link>)}
  </nav>;
}

function AccountAction({ text, compact = false }: { text: LandingCopy; compact?: boolean }) {
  return <a href={accountUrl()} className="button primary landing-action">
    {compact ? text.login : text.account}<span aria-hidden="true">↗</span>
  </a>;
}

export function LandingHeader({ locale, theme }: { locale: Locale; theme: "light" | "dark" }) {
  const text = landing[locale];
  return <>
    <SkipLink locale={locale} />
    <header className="site-header landing-header"><div className="shell header-inner">
      <Link href="/" className="brand"><Waves />{text.brand}</Link>
      <div className="desktop-nav"><Navigation locale={locale} text={text} /></div>
      <div className="header-actions">
        <Preferences locale={locale} theme={theme} />
        <AccountAction text={text} compact />
        <details className="mobile-nav">
          <summary aria-label={text.menu}><span /><span /></summary>
          <Navigation locale={locale} text={text} />
        </details>
      </div>
    </div></header>
  </>;
}

export function LandingFooter({ locale }: { locale: Locale }) {
  const text = landing[locale];
  return <footer className="landing-footer"><div className="shell footer-inner">
    <div>
      <Link href="/" className="brand"><Waves />{text.brand}</Link>
      <p className="muted">{text.footer}</p>
    </div>
    <nav aria-label={locale === "ru" ? "Ссылки портала" : "Portal links"}>
      <Link href="/news">{text.all}</Link>
      <Link href="/admin/news">{text.admin}</Link>
      <a href={accountUrl()}>{text.account}</a>
    </nav>
  </div></footer>;
}

export function Hero({ text }: { text: LandingCopy }) {
  return <section className="hero">
    <FlowLines />
    <div className="shell hero-inner">
      <div className="hero-copy">
        <h1>{text.hero[0]} <span>{text.hero[1]}</span></h1>
        <p>{text.intro}</p>
        <div className="actions">
          <AccountAction text={text} />
          <a href="#features" className="button landing-action secondary-action">{text.whatsInside}<span aria-hidden="true">↓</span></a>
        </div>
      </div>
      <ProductPreview text={text} />
    </div>
  </section>;
}

export function FeatureSections({ text }: { text: LandingCopy }) {
  return <>
    <section id="features" className="shell section-pad" aria-labelledby="feature-heading">
      <h2 id="feature-heading">{text.features}</h2>
      <div className="bento">
        {text.cards.map(([title, description], i) => {
          const Visual = featureVisuals[i];
          return <article className="feature-card panel" key={title}>
            <div className="feature-copy">
              <h3>{title}</h3><p>{description}</p>
            </div>
            <div className="feature-visual" aria-hidden="true"><Visual text={text} /></div>
            {(i === 2 || i === 3 || i === 4) && <span className="feature-status">{text.demo}</span>}
          </article>;
        })}
      </div>
    </section>
    <div className="shell audience-grid">
      {text.audiences.map(([audience, title, items], i) => <section className="audience panel" id={i === 0 ? "students" : "instructors"} key={audience}>
        <p className="audience-label">{audience}</p><h2>{title}</h2>
        <ul>{items.map(item => <li key={item}>{item}</li>)}</ul>
      </section>)}
    </div>
  </>;
}

export function Closing({ text }: { text: LandingCopy }) {
  return <section className="shell section-pad">
    <div className="closing panel"><div><Waves /><h2>{text.cta}</h2></div>
      <AccountAction text={text} />
    </div>
  </section>;
}
