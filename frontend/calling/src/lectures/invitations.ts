import { authRequest, type Room } from "../conference/api";
import type { Language } from "./copy";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export type Invitation = { token: string; admissionId: string };
export type Admission = {
  admissionId: string;
  admissionToken: string;
  room: Room;
  expiresAt: string;
};
export type Failure =
  | "invalid"
  | "unavailable"
  | "unauthorized"
  | "forbidden"
  | "room_full"
  | "admission_exists"
  | "room_not_started"
  | "room_closed"
  | "participant_removed"
  | "rate_limited";
export type Entry =
  | { kind: "ready"; invitation: Invitation }
  | { kind: "invalid" }
  | { kind: "success"; admission: Admission }
  | { kind: "receipt"; admissionToken: string; expiresAt: string };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const present = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const utc = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(value) &&
  Number.isFinite(Date.parse(value));

export function readToken(hash: string): string | null {
  const fields = new URLSearchParams(hash.slice(1));
  const token = fields.get("invite");
  return fields.size === 1 && present(token) ? token : null;
}

export function joinPath(roomId: string): string {
  return "/live/join/" + roomId;
}

export function invitePath(input: string): string | null {
  try {
    const url = new URL(input);
    const parts = url.pathname.split("/");
    if (
      url.origin === location.origin &&
      !url.username &&
      !url.password &&
      parts.length === 4 &&
      parts[1] === "live" &&
      parts[2] === "join" &&
      uuid.test(parts[3]) &&
      readToken(url.hash)
    ) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    /* An incomplete URL is invalid. */
  }
  return null;
}

function readRoom(roomId: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem("lecture:" + roomId) ?? "null");
  } catch {
    return null;
  }
}

export function remember(roomId: string, entry: Entry): void {
  try {
    if (entry.kind === "invalid")
      sessionStorage.removeItem("lecture:" + roomId);
    else if (entry.kind === "success") {
      const { admissionId, admissionToken, expiresAt } = entry.admission;
      sessionStorage.setItem(
        "lecture:" + roomId,
        JSON.stringify({
          kind: "receipt",
          admissionId,
          admissionToken,
          expiresAt,
        }),
      );
    } else if (entry.kind === "ready") {
      sessionStorage.setItem("lecture:" + roomId, JSON.stringify(entry));
    }
  } catch {
    /* The active page still works when storage is disabled. */
  }
}

export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Local network previews can provide getRandomValues without randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export function openInvitation(roomId: string): Entry {
  const hash = location.hash;
  if (hash)
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  if (!uuid.test(roomId)) return { kind: "invalid" };
  const saved = readRoom(roomId);
  const pending =
    isRecord(saved) && saved.kind === "ready" && isRecord(saved.invitation)
      ? saved.invitation
      : null;
  const token = hash ? readToken(hash) : pending?.token;
  if (present(token)) {
    const admissionId =
      pending !== null &&
      pending.token === token &&
      typeof pending.admissionId === "string" &&
      uuid.test(pending.admissionId)
        ? pending.admissionId
        : newId();
    return { kind: "ready", invitation: { token, admissionId } };
  }
  if (!hash && isRecord(saved) && saved.kind === "receipt") {
    const { admissionId, admissionToken, expiresAt } = saved;
    if (
      typeof admissionId === "string" &&
      uuid.test(admissionId) &&
      present(admissionToken) &&
      utc(expiresAt)
    ) {
      return { kind: "receipt", admissionToken, expiresAt };
    }
  }
  return { kind: "invalid" };
}

export async function exchange(
  roomId: string,
  invite: Invitation,
  language: Language,
  signal: AbortSignal,
): Promise<
  | { kind: "success"; admission: Admission }
  | { kind: "failure"; error: Failure }
> {
  const response = await authRequest(language)(
    `/api/v1/live-rooms/${roomId}/admissions/${invite.admissionId}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": language,
      },
      body: JSON.stringify({ token: invite.token }),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    },
  );
  const data: unknown = await response.json().catch(() => null);
  if (response.status !== 200 && response.status !== 201) {
    const code = isRecord(data) ? data.code : null;
    switch (code) {
      case "invalid_invitation":
      case "admission_expired":
        return { kind: "failure", error: "invalid" };
      case "unauthorized":
      case "forbidden":
      case "room_full":
      case "admission_exists":
      case "room_not_started":
      case "room_closed":
      case "participant_removed":
      case "rate_limited":
        return { kind: "failure", error: code };
      default:
        return { kind: "failure", error: "unavailable" };
    }
  }
  if (
    isRecord(data) &&
    data.admissionId === invite.admissionId &&
    present(data.admissionToken) &&
    utc(data.expiresAt) &&
    Date.parse(data.expiresAt) > Date.now() &&
    isRecord(data.room)
  ) {
    const room = data.room;
    if (
      room.id === roomId &&
      present(room.title) &&
      room.state === "live" &&
      utc(room.startedAt) &&
      room.endedAt === null &&
      isRecord(room.host) &&
      typeof room.host.id === "string" &&
      uuid.test(room.host.id) &&
      present(room.host.displayName)
    ) {
      return {
        kind: "success",
        admission: {
          admissionId: invite.admissionId,
          admissionToken: data.admissionToken,
          expiresAt: data.expiresAt,
          room: {
            id: roomId,
            title: room.title,
            host: { id: room.host.id, displayName: room.host.displayName },
            state: room.state,
          },
        },
      };
    }
  }
  return { kind: "failure", error: "unavailable" };
}
