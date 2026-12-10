import type { ReactElement } from "react";

export default function NotFound(): ReactElement {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8 text-center">
      <h1 className="text-3xl font-semibold sm:text-5xl">
        404 · <span lang="ru" className="[html:lang(en)_&]:hidden">Страница не найдена</span>
        <span lang="en" className="hidden [html:lang(en)_&]:inline">Page not found</span>
      </h1>
    </main>
  );
}
