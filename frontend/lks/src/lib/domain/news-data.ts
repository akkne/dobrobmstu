import type { Language } from "@/lib/schemas/portal";

export interface CampusNewsArticle {
  id: string;
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  publishedAt: string;
}

export function newsTitle(article: CampusNewsArticle, lang: Language): string {
  return lang === "en" ? article.titleEn : article.titleRu;
}

export function newsBody(article: CampusNewsArticle, lang: Language): string {
  return lang === "en" ? article.bodyEn : article.bodyRu;
}

export function newsSummary(article: CampusNewsArticle, lang: Language): string {
  return newsBody(article, lang).trim().split(/\n{2,}/, 1)[0] ?? "";
}
