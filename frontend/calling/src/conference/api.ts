import type { Language } from "../lectures/copy";

export type Request = (path: string, init?: RequestInit) => Promise<Response>;
export type Person = {
  id: string;
  displayName: string;
  role: "student" | "teacher" | "lead" | "admin";
};
export type Room = {
  id: string;
  title: string;
  host: { id: string; displayName: string };
  state: "prepared" | "live" | "ending" | "ended";
};
export type Participant = {
  userId: string;
  displayName: string;
  role: "host" | "listener";
  presence: "online" | "reconnecting";
  audio: "waiting" | "connected";
};
export type Message = {
  id: string;
  seq: number;
  clientMessageId: string;
  author: { userId: string; displayName: string };
  text: string;
  sentAt: string;
};
export type Removed = {
  userId: string;
  displayName: string;
  removedAt: string;
};
export const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object";
export const str = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;
export const id = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v);
const time = (v: unknown): v is string =>
  str(v) && Number.isFinite(Date.parse(v));
export function person(v: unknown): Person {
  if (
    record(v) &&
    id(v.id) &&
    str(v.displayName) &&
    (v.role === "student" || v.role === "lead" || v.role === "teacher" || v.role === "admin")
  )
    return { id: v.id, displayName: v.displayName, role: v.role };
  throw new ApiError("bad_response");
}
export function room(v: unknown): Room {
  if (
    record(v) &&
    id(v.id) &&
    str(v.title) &&
    record(v.host) &&
    id(v.host.id) &&
    str(v.host.displayName) &&
    (v.state === "prepared" || v.state === "live" || v.state === "ending" || v.state === "ended")
  )
    return {
      id: v.id,
      title: v.title,
      host: { id: v.host.id, displayName: v.host.displayName },
      state: v.state,
    };
  throw new ApiError("bad_response");
}
function participant(v: unknown): Participant {
  if (
    record(v) &&
    id(v.userId) &&
    str(v.displayName) &&
    (v.role === "host" || v.role === "listener") &&
    (v.presence === "online" || v.presence === "reconnecting") &&
    (v.audio === "waiting" || v.audio === "connected")
  )
    return {
      userId: v.userId,
      displayName: v.displayName,
      role: v.role,
      presence: v.presence,
      audio: v.audio,
    };
  throw new ApiError("bad_response");
}
export function items<T>(v: unknown, parse: (item: unknown) => T): T[] {
  if (!record(v) || !Array.isArray(v.items)) throw new ApiError("bad_response");
  return v.items.map(parse);
}
export function roster(v: unknown): Participant[] {
  const members = items(v, participant);
  if (!record(v) || v.count !== members.length)
    throw new ApiError("bad_response");
  return members;
}
export function removals(v: unknown): Removed[] {
  return items(v, (x) => {
    if (record(x) && id(x.userId) && str(x.displayName) && time(x.removedAt))
      return {
        userId: x.userId,
        displayName: x.displayName,
        removedAt: x.removedAt,
      };
    throw new ApiError("bad_response");
  });
}
export function message(v: unknown, roomId: string): Message {
  if (
    record(v) &&
    id(v.id) &&
    v.roomId === roomId &&
    typeof v.seq === "number" &&
    Number.isSafeInteger(v.seq) &&
    v.seq > 0 &&
    id(v.clientMessageId) &&
    record(v.author) &&
    id(v.author.userId) &&
    str(v.author.displayName) &&
    str(v.text) &&
    time(v.sentAt)
  )
    return {
      id: v.id,
      seq: v.seq,
      clientMessageId: v.clientMessageId,
      author: { userId: v.author.userId, displayName: v.author.displayName },
      text: v.text,
      sentAt: v.sentAt,
    };
  throw new ApiError("bad_response");
}
export class ApiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
export function errorCode(e: unknown): string {
  return e instanceof ApiError ? e.code : "unavailable";
}
export async function checked(response: Response): Promise<Response> {
  if (response.ok) return response;
  const body: unknown = await response.json().catch(() => null);
  throw new ApiError(
    record(body) && str(body.code)
      ? body.code
      : response.status === 401
        ? "unauthorized"
        : "unavailable",
  );
}
export async function json(
  request: Request,
  path: string,
  init?: RequestInit,
): Promise<unknown> {
  return (await checked(await request(path, init))).json();
}
export const payload = (method: string, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      };
export const roomPath = (roomId: string) => "/api/v1/live-rooms/" + roomId;
export async function saveRoom(
  request: Request,
  roomId: string,
  title: string,
  prepare: boolean,
  signal: AbortSignal,
): Promise<Room> {
  const result = room(await json(request, roomPath(roomId) + (prepare ? "/prepare" : ""), {
    ...payload("PUT", { title }),
    signal,
  }));
  if (result.id !== roomId || result.title !== title)
    throw new ApiError("bad_response");
  if (result.state === (prepare ? "prepared" : "live")) return result;
  throw new ApiError(result.state === "ended" ? "room_closed" : "bad_response");
}
export function authRequest(language: Language, admission?: string): Request {
  return async (path, init = {}) => {
    if (
      !path.startsWith("/api/v1/") ||
      new URL(path, location.origin).origin !== location.origin
    )
      throw new ApiError("bad_request");
    const headers = new Headers(init.headers);
    headers.set("Accept-Language", language);
    if (admission) headers.set("X-Live-Admission", admission);
    function run() {
      const auth = credentials();
      if (auth.access) headers.set("Authorization", "Bearer " + auth.access);
      else headers.delete("Authorization");
      return fetch(path, {
        ...init,
        headers,
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
    }
    const before = credentials();
    const res = await run();
    if (
      res.status !== 401 ||
      !before.refresh ||
      path.startsWith("/api/v1/session")
    )
      return res;
    if (before.refresh === credentials().refresh) {
      refreshPromise ??= refresh(before.refresh).finally(() => {
        refreshPromise = null;
      });
      if (!(await refreshPromise)) return res;
    }
    return run();
  };
}
let refreshPromise: Promise<boolean> | null = null;
const storageKey = "burmalstu.sso.v1";
type Credentials = { access: string | null; refresh: string | null };
let memory: Credentials = { access: null, refresh: null };
function credentials(): Credentials {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? sessionStorage.getItem("potok.sso.v1") ?? sessionStorage.getItem("lecture-sso") ?? "null");
    if (record(v) && str(v.refresh))
      return { refresh: v.refresh, access: str(v.access) ? v.access : null };
  } catch {}
  return memory;
}
function save(auth: Credentials) {
  memory = auth;
  try {
    sessionStorage.removeItem("lecture-sso");
    if (auth.refresh) sessionStorage.setItem(storageKey, JSON.stringify(auth));
    else sessionStorage.removeItem(storageKey);
  } catch {}
}
function tokens(v: unknown): Person {
  if (!record(v) || !str(v.accessToken) || !str(v.refreshToken))
    throw new ApiError("bad_response");
  const user = person(v.user);
  save({
    access: location.protocol === "http:" ? v.accessToken : null,
    refresh: v.refreshToken,
  });
  return user;
}
async function refresh(refreshToken: string): Promise<boolean> {
  try {
    const response = await fetch("/api/v1/session/refresh", {
      ...payload("POST", { refreshToken }),
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
    });
    if (response.status === 401 && credentials().refresh === refreshToken)
      save({ access: null, refresh: null });
    if (!response.ok || credentials().refresh !== refreshToken) return false;
    tokens(await response.json());
    return true;
  } catch {
    return false;
  }
}
export async function logout(request: Request): Promise<void> {
  await checked(await request("/api/v1/session", { method: "DELETE" }));
  save({ access: null, refresh: null });
}
