import { z } from "zod";
import { ApiErrorEnvelopeSchema, type Language, type SsoUser } from "@/lib/schemas/portal";

const SSO_STORAGE_KEY = "burmalstu.sso.v1";

interface StoredTokens {
  access: string | null;
  refresh: string | null;
}

let memoryTokens: StoredTokens = { access: null, refresh: null };
let refreshPromise: Promise<boolean> | null = null;

export class PortalApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function readStoredTokens(): StoredTokens {
  if (typeof window === "undefined") return memoryTokens;
  try {
    const raw = window.sessionStorage.getItem(SSO_STORAGE_KEY);
    if (!raw) return memoryTokens;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      (("refresh" in parsed && typeof parsed.refresh === "string" && parsed.refresh.length > 0) ||
        ("access" in parsed && typeof parsed.access === "string" && parsed.access.length > 0))
    ) {
      const access =
        "access" in parsed && typeof parsed.access === "string" ? parsed.access : null;
      const refresh =
        "refresh" in parsed && typeof parsed.refresh === "string" ? parsed.refresh : null;
      return { access, refresh };
    }
  } catch {
    // ignore storage failures
  }
  return memoryTokens;
}

export function saveStoredTokens(tokens: StoredTokens): void {
  memoryTokens = tokens;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem("lecture-sso");
    window.sessionStorage.removeItem("potok.sso.v1");
    if (tokens.refresh || tokens.access) {
      window.sessionStorage.setItem(SSO_STORAGE_KEY, JSON.stringify(tokens));
    } else {
      window.sessionStorage.removeItem(SSO_STORAGE_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

export function clearStoredTokens(): void {
  saveStoredTokens({ access: null, refresh: null });
}

async function refreshSession(refreshToken: string, lang: Language): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/session/refresh", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": lang,
      },
      body: JSON.stringify({ refreshToken }),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
    });
    if (res.status === 401 && readStoredTokens().refresh === refreshToken) {
      clearStoredTokens();
    }
    if (!res.ok || readStoredTokens().refresh !== refreshToken) {
      return false;
    }
    const json: unknown = await res.json();
    if (readStoredTokens().refresh !== refreshToken) {
      return false;
    }
    if (
      json &&
      typeof json === "object" &&
      "accessToken" in json &&
      "refreshToken" in json &&
      typeof json.accessToken === "string" &&
      typeof json.refreshToken === "string"
    ) {
      saveStoredTokens({
        access: window.location.protocol === "http:" ? json.accessToken : null,
        refresh: json.refreshToken,
      });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function apiFetch(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    lang: Language;
    idempotencyKey?: string;
    ifMatch?: string;
    signal?: AbortSignal;
  },
): Promise<Response> {
  if (!path.startsWith("/api/v1/")) {
    throw new PortalApiError(400, "bad_request", "Invalid API path");
  }
  const run = () => {
    const tokens = readStoredTokens();
    const headers = new Headers();
    headers.set("Accept-Language", options.lang);
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (options.idempotencyKey) {
      headers.set("Idempotency-Key", options.idempotencyKey);
    }
    if (options.ifMatch) headers.set("If-Match", options.ifMatch);
    if (tokens.access) {
      headers.set("Authorization", `Bearer ${tokens.access}`);
    }
    return fetch(path, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: options.signal,
    });
  };

  const before = readStoredTokens();
  let response: Response;
  try {
    response = await run();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new PortalApiError(503, "upstream_unavailable", "Network request failed");
  }

  if (response.status === 401 && before.refresh && !path.startsWith("/api/v1/session")) {
    if (before.refresh === readStoredTokens().refresh) {
      refreshPromise ??= refreshSession(before.refresh, options.lang).finally(() => {
        refreshPromise = null;
      });
      const ok = await refreshPromise;
      if (!ok) return response;
      response = await run();
    }
  }
  return response;
}

export async function apiJson<S extends z.ZodTypeAny>(
  path: string,
  schema: S,
  options: {
    method?: string;
    body?: unknown;
    lang: Language;
    idempotencyKey?: string;
    signal?: AbortSignal;
  },
): Promise<z.output<S>> {
  const res = await apiFetch(path, options);
  if (!res.ok) {
    const raw: unknown = await res.json().catch(() => null);
    const parsedErr = ApiErrorEnvelopeSchema.safeParse(raw);
    if (parsedErr.success) {
      throw new PortalApiError(
        res.status,
        parsedErr.data.code,
        parsedErr.data.message,
        parsedErr.data.requestId ?? res.headers.get("x-request-id") ?? undefined,
        parsedErr.data.fields,
      );
    }
    throw new PortalApiError(
      res.status,
      res.status === 401 ? "unauthorized" : "unavailable",
      `HTTP ${res.status}`,
      res.headers.get("x-request-id") ?? undefined,
    );
  }
  const payload: unknown = await res.json();
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new PortalApiError(502, "bad_response", "Invalid server response schema");
  }
  return parsed.data;
}

export async function apiVoid(
  path: string,
  options: {
    method: string;
    body?: unknown;
    lang: Language;
    idempotencyKey?: string;
    ifMatch?: string;
    signal?: AbortSignal;
  },
): Promise<void> {
  const res = await apiFetch(path, options);
  if (!res.ok) {
    const raw: unknown = await res.json().catch(() => null);
    const parsedErr = ApiErrorEnvelopeSchema.safeParse(raw);
    if (parsedErr.success) {
      throw new PortalApiError(
        res.status,
        parsedErr.data.code,
        parsedErr.data.message,
        parsedErr.data.requestId ?? undefined,
        parsedErr.data.fields,
      );
    }
    throw new PortalApiError(res.status, "unavailable", `HTTP ${res.status}`);
  }
}

export function extractSsoUser(user: SsoUser): SsoUser {
  return user;
}
