export type Locale = "ru" | "en";
export type NewsStatus = "draft" | "published";

export type Attachment = {
  id: string;
  displayName: string;
  mediaType: string;
  sizeBytes: number;
  sortOrder: number;
  altText: string | null;
  url: string;
};

export type News = {
  id: string;
  title: string;
  body: string;
  status: NewsStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  revision: number;
  attachments: Attachment[];
  coverAttachmentId: string | null;
};

export type Page<T> = { items: T[]; nextCursor: string | null };

export const newsPath = "/api/v1/admin/news";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public requestId?: string) {
    super(message);
  }
}

export function asError(status: number, data: unknown): ApiError {
  const values = data && typeof data === "object" ? data as Record<string, unknown> : {};
  return new ApiError(
    status,
    typeof values.code === "string" ? values.code : "",
    typeof values.message === "string" ? values.message : "",
    typeof values.requestId === "string" ? values.requestId : undefined,
  );
}

export async function api<T>(url: string, locale: Locale, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept-Language", locale);
  if (typeof init.body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  if (!response.ok) throw asError(response.status, await response.json().catch(() => undefined));
  if (response.status === 204) return undefined as T;
  return response.json();
}

export function mediaFromReference(value: string, attachments: Attachment[]) {
  if (!value.toLowerCase().startsWith("attachment:")) return undefined;
  const id = value.slice("attachment:".length).toLowerCase();
  return attachments.find(attachment => attachment.id.toLowerCase() === id);
}

export function externalLink(value: string) {
  try {
    const url = new URL(value);
    if (["https:", "http:", "mailto:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}
