import Link from "next/link";
import { Waves } from "../../../components/brand";
import { Preferences } from "../../../components/preferences";
import { preferences } from "../../../lib/preferences";
import { SessionExit } from "./session-exit";
import { AdminRoute } from "./admin-route";
import "./admin.css";

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  const { locale, theme } = await preferences();
  return <>
    <header className="site-header"><div className="shell header-inner">
      <Link href="/" className="brand"><Waves />{locale === "ru" ? "поток." : "potok."}</Link>
      <div className="actions"><Preferences locale={locale} theme={theme} /><SessionExit locale={locale} /></div>
    </div></header>
    <AdminRoute locale={locale} />
  </>;
}
