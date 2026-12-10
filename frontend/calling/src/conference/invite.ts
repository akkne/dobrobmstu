import { ApiError, record } from "./api";
import { invitePath, joinPath } from "../lectures/invitations";

export type Invite = { url: string; version: number; expiresAt: string };
export function parseInvite(v: unknown, roomId: string): Invite {
  if (
    record(v) &&
    typeof v.url === "string" &&
    typeof v.version === "number" &&
    Number.isSafeInteger(v.version) &&
    v.version >= 1 &&
    typeof v.expiresAt === "string" &&
    Number.isFinite(Date.parse(v.expiresAt))
  ) {
    const link = new URL(v.url, location.origin);
    if (link.pathname === joinPath(roomId) && invitePath(link.href))
      return { url: link.href, version: v.version, expiresAt: v.expiresAt };
  }
  throw new ApiError("bad_response");
}
