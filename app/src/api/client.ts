import { fetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";

export type Language = "ru" | "en";
export const userSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  email: z.string(),
  role: z.enum(["student", "lead", "teacher", "admin"]),
  leadGroupId: z.string().nullish(),
});
export type User = z.infer<typeof userSchema>;

const sessionSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: userSchema,
});
type Session = z.infer<typeof sessionSchema>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(code);
  }
}

function configuredOrigin() {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (url.protocol === "https:" || (__DEV__ && url.protocol === "http:")) return url.origin;
  } catch {
    return null;
  }
  return null;
}

const origin = configuredOrigin();
const storeKey = "burmalstu.mobile.session";
const storeOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  public?: boolean;
  idempotencyKey?: string;
};

export class Gateway {
  lang: Language = "ru";
  private session: Session | null = null;
  private refresh: Promise<Session> | null = null;
  private scope = new AbortController();
  private storage: Promise<void> = Promise.resolve();

  constructor(private readonly onExpired: () => void) {}

  private async send(path: string, options: Options = {}, token?: string) {
    if (!origin) throw new ApiError(0, "api_configuration");
    if (!path.startsWith("/") || path.startsWith("//")) throw new ApiError(0, "invalid_path");
    const headers: Record<string, string> = { "Accept-Language": this.lang };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

    const scope = this.scope.signal;
    if (scope.aborted) throw new ApiError(401, "unauthorized");
    const request = new AbortController();
    const abort = () => request.abort();
    scope.addEventListener("abort", abort);
    const timeout = setTimeout(abort, path.startsWith("/assistant/") ? 120_000 : 15_000);
    try {
      const response = await fetch(`${origin}/api/v1${path}`, {
        method: options.method ?? "GET",
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        credentials: "omit",
        redirect: "error",
        headers,
        signal: request.signal,
      });
      const payload: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        const error = z.object({ code: z.string().optional(), requestId: z.string().optional() }).safeParse(payload);
        throw new ApiError(response.status, error.data?.code ?? "http_error",
          error.data?.requestId ?? response.headers.get("x-request-id") ?? undefined);
      }
      return payload;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, "network");
    } finally {
      clearTimeout(timeout);
      scope.removeEventListener("abort", abort);
    }
  }

  private writeStorage(operation: () => Promise<void>) {
    const next = this.storage.then(operation);
    this.storage = next.catch(() => undefined);
    return next;
  }

  private async save(payload: unknown, scope: AbortSignal): Promise<Session> {
    const parsed = sessionSchema.safeParse(payload);
    if (!parsed.success) throw new ApiError(502, "bad_response");
    if (scope.aborted) throw new ApiError(401, "unauthorized");
    await this.writeStorage(() => SecureStore.setItemAsync(storeKey, JSON.stringify({
      origin, refreshToken: parsed.data.refreshToken,
    }), storeOptions));
    if (scope.aborted) throw new ApiError(401, "unauthorized");
    this.session = parsed.data;
    return parsed.data;
  }

  private rotate(refreshToken: string) {
    if (this.refresh) return this.refresh;
    const scope = this.scope.signal;
    this.refresh = this.send("/session/refresh", { method: "POST", body: { refreshToken } })
      .then((payload) => this.save(payload, scope))
      .catch(async (error) => {
        if (!scope.aborted && error instanceof ApiError && error.status === 401) {
          await this.clear();
          this.onExpired();
        }
        throw error;
      })
      .finally(() => { this.refresh = null; });
    return this.refresh;
  }

  async restore() {
    this.scope = new AbortController();
    const raw = await SecureStore.getItemAsync(storeKey, storeOptions);
    if (!raw) return null;
    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      await this.clear();
      return null;
    }
    const stored = z.object({ origin: z.string(), refreshToken: z.string() }).safeParse(saved);
    if (!stored.success || stored.data.origin !== origin) {
      await this.clear();
      return null;
    }
    return (await this.rotate(stored.data.refreshToken)).user;
  }

  async login(login: string, password: string) {
    this.scope = new AbortController();
    const payload = await this.send("/session", { method: "POST", body: { login, password } });
    return (await this.save(payload, this.scope.signal)).user;
  }

  async request<S extends z.ZodTypeAny>(path: string, schema: S, options: Options = {}): Promise<z.output<S>> {
    const before = this.session;
    const scope = this.scope.signal;
    if (!options.public && !before) throw new ApiError(401, "unauthorized");
    let payload: unknown;
    try {
      payload = await this.send(path, options, options.public ? undefined : before?.accessToken);
    } catch (error) {
      if (!before || options.public || !(error instanceof ApiError) || error.status !== 401) throw error;
      if (scope.aborted || this.session?.user.id !== before.user.id) throw error;
      const next = this.session === before ? await this.rotate(before.refreshToken) : this.session;
      if (scope.aborted) throw error;
      payload = await this.send(path, options, next.accessToken);
    }

    if (scope.aborted && !options.public) throw new ApiError(401, "unauthorized");
    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new ApiError(502, "bad_response");
    return parsed.data;
  }

  async messengerTicket(): Promise<{ url: string; ticket: string }> {
    if (!origin) throw new ApiError(0, "api_configuration");
    const { ticket } = await this.request("/messenger/events/ticket",
      z.object({ ticket: z.string().regex(/^[a-f0-9]{64}$/i) }), { method: "POST" });
    return { url: origin.replace(/^http/, "ws") + "/api/v1/messenger/events", ticket };
  }

  async command(path: string, options: Options) {
    await this.request(path, z.unknown(), options);
  }

  async logout(all: boolean) {
    try {
      if (this.session) await this.command(all ? "/sessions" : "/session", { method: "DELETE" });
    } finally {
      await this.clear();
    }
  }

  async clear() {
    this.scope.abort();
    this.scope = new AbortController();
    this.session = null;
    await this.writeStorage(() => SecureStore.deleteItemAsync(storeKey, storeOptions));
  }
}
