import {
  ApiError,
  checked,
  id,
  json,
  payload,
  record,
  type Request,
} from "../conference/api";

export const categories = [
  "classStart",
  "scheduleChange",
  "grades",
  "event",
  "deadline",
  "digest",
] as const;
export type Category = (typeof categories)[number];
export type Preferences = {
  revision: number;
  types: Record<Category, { enabled: boolean; leadMinutes: number }>;
};
export type Notice = {
  id: string;
  text: string;
  dueAt: string;
  readAt: string | null;
};
const path = "/api/v1/notifications";
const link = "/api/v1/users/me/telegram-link";

function preferences(value: unknown): Preferences {
  if (
    !record(value) ||
    typeof value.revision !== "number" ||
    !Number.isInteger(value.revision) ||
    !record(value.types)
  )
    throw new ApiError("bad_response");
  const types = {} as Preferences["types"];
  for (const key of categories) {
    const rule = value.types[key];
    if (
      !record(rule) ||
      typeof rule.enabled !== "boolean" ||
      typeof rule.leadMinutes !== "number" ||
      !Number.isInteger(rule.leadMinutes) ||
      rule.leadMinutes < 0 ||
      rule.leadMinutes > 1440
    )
      throw new ApiError("bad_response");
    types[key] = { enabled: rule.enabled, leadMinutes: rule.leadMinutes };
  }
  return { revision: value.revision, types };
}
export async function getPreferences(
  request: Request,
  signal?: AbortSignal,
): Promise<Preferences> {
  return preferences(await json(request, path + "/preferences", { signal }));
}
export async function savePreferences(
  request: Request,
  prefs: Preferences,
): Promise<Preferences> {
  return preferences(
    await json(request, path + "/preferences", payload("PUT", prefs)),
  );
}
export async function getLink(
  request: Request,
  signal?: AbortSignal,
): Promise<boolean> {
  const value = await json(request, link, { signal });
  if (!record(value) || typeof value.linked !== "boolean")
    throw new ApiError("bad_response");
  return value.linked;
}
export async function issueLink(request: Request): Promise<string> {
  const value = await json(request, link, payload("POST"));
  if (
    !record(value) ||
    typeof value.url !== "string" ||
    !/^https:\/\/t\.me\/[A-Za-z0-9_]{3,32}\?start=[A-Za-z0-9_-]{1,64}$/.test(value.url)
  )
    throw new ApiError("bad_response");
  return value.url;
}
export async function unlink(request: Request): Promise<void> {
  await checked(await request(link, payload("DELETE")));
}
export async function feed(
  request: Request,
  signal?: AbortSignal,
): Promise<Notice[]> {
  const data = await json(request, path, { signal });
  if (!Array.isArray(data)) throw new ApiError("bad_response");
  return data.map((item: unknown) => {
    if (
      !record(item) ||
      !id(item.id) ||
      typeof item.text !== "string" ||
      typeof item.dueAt !== "string" ||
      !Number.isFinite(Date.parse(item.dueAt)) ||
      !(item.readAt === null || typeof item.readAt === "string")
    )
      throw new ApiError("bad_response");
    return {
      id: item.id,
      text: item.text,
      dueAt: item.dueAt,
      readAt: item.readAt,
    };
  });
}
export async function markRead(
  request: Request,
  noticeId: string,
): Promise<void> {
  await checked(await request(path + "/" + noticeId + "/read", payload("PUT")));
}
