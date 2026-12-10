import Link from "next/link";
import { Waves } from "../components/brand";
import { Preferences } from "../components/preferences";
import { accountUrl } from "../lib/config";
import type { Locale } from "../../admin/src/contracts";
import { landing, type LandingCopy } from "./copy";

const sections = ["/#features", "/#students", "/#instructors", "/news"];

export function LandingHeader({ locale, theme }: { locale: Locale; theme: "light" | "dark" }) {
  const text = landing[locale];
  return <header className="site-header landing-header"><div className="shell header-inner">
    <Link href="/" className="brand"><Waves />{text.brand}</Link>
    <nav aria-label={locale === "ru" ? "Основная навигация" : "Main navigation"}>
      {sections.map((href, index) => <Link href={href} key={href}>{text.nav[index]}</Link>)}
    </nav>
    <div className="actions header-actions"><Preferences locale={locale} theme={theme} />
      <a href={accountUrl()} className="button primary">{text.login}<span aria-hidden="true"> ↗</span></a>
    </div>
  </div></header>;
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

function ProductPreview({ text }: { text: LandingCopy }) {
  return <section className="preview-frame" aria-label={text.previewName + " · " + text.demo}>
    <div className="preview-bar"><strong>{text.previewName}</strong><span>{text.demo}</span></div>
    <div className="preview-grid">
      <div className="preview-schedule">
        <span>{text.nextLesson}</span>
        <h2>{text.lesson}</h2>
        <p>{text.time} · {text.room}</p>
        <hr />
        <strong>{text.today}</strong>
        <ul>{text.lessons.map((item, i) => <li key={item}><time>{["10:15", "12:00", "14:30"][i]}</time>{item}</li>)}</ul>
      </div>
      <div className="preview-side">
        <div><strong>{text.tasks}</strong><span>☐ {text.task}</span></div>
        <div><strong>{text.assistant}</strong><span>✧ {text.prompt}</span></div>
        <div><strong>{text.messages}</strong><span>◌ {text.message}</span></div>
      </div>
    </div>
  </section>;
}

export function Hero({ text }: { text: LandingCopy }) {
  return <section className="hero">
    <div className="shell hero-inner">
      <div className="hero-copy">
        <h1>{text.hero[0]}<span>{text.hero[1]}</span></h1>
        <p>{text.intro}</p>
        <div className="actions">
          <a href={accountUrl()} className="button primary">{text.account}<span aria-hidden="true"> ↗</span></a>
          <a href="#features" className="button">{text.whatsInside}</a>
        </div>
      </div>
      <ProductPreview text={text} />
    </div>
  </section>;
}

export function FeatureSections({ text }: { text: LandingCopy }) {
  const glyphs = ["▤", "✓", "✧", "◌", "▷", "◴", "▧"];
  return <>
    <section id="features" className="shell section-pad" aria-labelledby="feature-heading">
      <h2 id="feature-heading">{text.features}</h2>
      <div className="bento">
        {text.cards.map(([title, description], i) => <article className="feature-card panel" key={title}>
          <span aria-hidden="true" className="feature-icon">{glyphs[i]}</span>
          <h3>{title}</h3><p>{description}</p>
          {i === 3 && <span className="feature-status">{text.planned}</span>}
        </article>)}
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
      <a href={accountUrl()} className="button primary">{text.account}<span aria-hidden="true"> ↗</span></a>
    </div>
  </section>;
}
