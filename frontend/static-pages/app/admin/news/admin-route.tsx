"use client";

import Admin from "@potok/news-admin";
import { NewsMarkdown } from "../../../components/markdown";

export function AdminRoute({ locale }: { locale: "ru" | "en" }) {
  return <Admin locale={locale} Preview={NewsMarkdown} />;
}
