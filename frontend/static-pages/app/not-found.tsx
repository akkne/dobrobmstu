import { preferences } from "../lib/preferences";

export default async function NotFound(): Promise<React.JSX.Element> {
  const { locale } = await preferences();
  return <main className="shell section-pad not-found">
    <h1>404 · {locale === "ru" ? "Страница не найдена" : "Page not found"}</h1>
  </main>;
}
