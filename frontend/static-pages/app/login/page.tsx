import Link from "next/link";
import { Waves } from "../../components/brand";
import { Preferences } from "../../components/preferences";
import { SkipLink } from "../../components/skip-link";
import { accountUrl } from "../../lib/config";
import { preferences } from "../../lib/preferences";
import { LoginForm } from "./login-form";

export const metadata = { robots: { index: false, follow: false } };

export default async function LoginPage() {
  const { locale, theme } = await preferences();
  const ru = locale === "ru";
  return <>
    <SkipLink locale={locale} />
    <header className="site-header"><div className="shell header-inner">
      <Link href="/" className="brand"><Waves />{ru ? "Burmalstu" : "Burmalstu"}</Link>
      <Preferences locale={locale} theme={theme} />
    </div></header>
    <main id="main" className="shell section-pad">
      <section className="panel login-panel" aria-labelledby="login-title">
        <h1 id="login-title">{ru ? "Вход в управление новостями" : "Sign in to manage news"}</h1>
        <p className="muted">{ru ? "Используйте свою учётную запись портала." : "Use your existing portal account."}</p>
        <LoginForm locale={locale} accountUrl={accountUrl()} />
      </section>
    </main>
  </>;
}
