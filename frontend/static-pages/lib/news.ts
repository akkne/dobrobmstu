import type { Attachment, Page } from "../../admin/src/contracts";
import { gatewayOrigin } from "./config";
import { unified } from "unified";
import remarkParse from "remark-parse";

export type Publication = {
  id: string;
  title: string;
  body: string;
  publishedAt: string;
  coverAttachmentId: string | null;
  attachments: Attachment[];
};

const prefix = "/api/v1/news";
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Read<T> = { value: T; failure: null } | { value: null; failure: "missing" | "unavailable" };

async function read<T>(path: string, isValid: (value: unknown) => value is T): Promise<Read<T>> {
  try {
    const response = await fetch(gatewayOrigin() + path, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2200),
    });
    if (response.status === 404) return { value: null, failure: "missing" };
    if (!response.ok) return { value: null, failure: "unavailable" };
    const value: unknown = await response.json();
    if (isValid(value)) return { value, failure: null };
  } catch {
    // A failure leaves the rest of the public page usable.
  }
  return { value: null, failure: "unavailable" };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function publication(value: unknown): value is Publication {
  return object(value) && typeof value.id === "string" && uuid.test(value.id) &&
    typeof value.title === "string" && typeof value.body === "string" &&
    typeof value.publishedAt === "string" && Number.isFinite(Date.parse(value.publishedAt)) &&
    (typeof value.coverAttachmentId === "string" || value.coverAttachmentId === null) &&
    Array.isArray(value.attachments) && value.attachments.every(item =>
      object(item) && typeof item.id === "string" && uuid.test(item.id) &&
      typeof item.mediaType === "string" && typeof item.displayName === "string" &&
      (typeof item.altText === "string" || item.altText === null) &&
      typeof item.sizeBytes === "number" && typeof item.sortOrder === "number" &&
      item.url === prefix + "/" + value.id + "/attachments/" + item.id);
}

function page(value: unknown): value is Page<Publication> {
  return object(value) && Array.isArray(value.items) && value.items.every(publication) &&
    (typeof value.nextCursor === "string" || value.nextCursor === null);
}

export function feed(limit: number, cursor?: string): Promise<Read<Page<Publication>>> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set("cursor", cursor);
  return read(prefix + "?" + query, page);
}

export function detail(id: string): Promise<Read<Publication>> {
  if (!uuid.test(id)) return Promise.resolve({ value: null, failure: "missing" });
  return read(prefix + "/" + id, publication);
}

type MarkdownNode = { type: string; value?: string; children?: MarkdownNode[] };

function plainText(node: MarkdownNode): string {
  if (["html", "image", "imageReference", "definition"].includes(node.type)) return "";
  return node.children?.map(plainText).join(node.type === "root" ? " " : "") ?? node.value ?? "";
}

export function excerpt(body: string) {
  const text = plainText(unified().use(remarkParse).parse(body)).replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  if (chars.length <= 175) return text;
  const clipped = chars.slice(0, 175).join("");
  const lastSpace = clipped.lastIndexOf(" ");
  return (lastSpace > 135 ? clipped.slice(0, lastSpace) : clipped).trimEnd() + "…";
}
