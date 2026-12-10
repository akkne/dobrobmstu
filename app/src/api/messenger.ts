import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { ApiError, type Gateway } from "./client";
import { query, segment } from "./contracts";

const conversations = "/messenger/conversations";
const directThread = z.object({ id: z.string(), memberIds: z.array(z.string()), lastSeq: z.number().int().nonnegative().default(0) });
const legacyThread = z.object({
  id: z.string(), titleRu: z.string(), titleEn: z.string(), unread: z.boolean(),
  lastPreviewRu: z.string().nullish(), lastPreviewEn: z.string().nullish(),
});
const recipient = z.object({
  id: z.string(), fullName: z.string(), groupName: z.string().nullish(), department: z.string().nullish(), faculty: z.string().nullish(),
  role: z.enum(["student", "teacher", "admin", "lead"]),
});
const directory = z.object({ items: z.array(recipient) });
export type Recipient = z.infer<typeof recipient>;

const message = z.object({
  id: z.string(), text: z.string(), sentAt: z.string(),
  authorId: z.string().optional(), authorName: z.string().optional(),
  own: z.boolean().optional(), seq: z.number().int().positive().optional(),
  attachmentName: z.string().nullish(),
});
export type Message = z.infer<typeof message>;
const messagePage = z.object({ items: z.array(message) });
const accepted = z.object({ commandId: z.string() });
const receipt = z.discriminatedUnion("status", [
  z.object({ status: z.literal("applied"), resourceId: z.string() }),
  z.object({ status: z.literal("rejected"), code: z.string() }),
]);
const delivery = z.union([accepted, z.object({ status: z.literal("applied"), message })]);

export async function readConversations(api: Gateway, userId: string) {
  const result = await api.request(conversations, z.object({
    items: z.array(z.union([directThread, legacyThread])),
    canStartConversation: z.boolean().default(false),
  }));
  const others = [...new Set(result.items.flatMap((item) =>
    "memberIds" in item ? item.memberIds.filter((id) => id !== userId) : [],
  ))];
  const batches: Promise<z.infer<typeof directory>>[] = [];
  for (let offset = 0; offset < others.length; offset += 100) {
    const params = new URLSearchParams();
    for (const id of others.slice(offset, offset + 100)) params.append("id", id);
    batches.push(api.request(`/users/directory?${params}`, directory));
  }
  // The directory may be unavailable even while existing conversations can be read.
  const results = await Promise.allSettled(batches);
  const people = new Map(results.flatMap((response) =>
    response.status === "fulfilled" ? response.value.items.map((person) => [person.id, person] as const) : [],
  ));
  const direct = result.items.filter(item => "memberIds" in item);
  const recent = new Map<string, Message>();
  // The direct-message API returns sequence numbers in the index. Load previews for the first screen.
  await Promise.all(direct.filter(item => item.lastSeq > 0).slice(0, 12).map(async item => {
    try {
      const latest = await api.request(`${chatPath(item.id)}/messages?tail=true&limit=1`, messagePage);
      if (latest.items[0]) recent.set(item.id, latest.items[0]);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401) throw error;
    }
  }));
  const read = new Map(await AsyncStorage.multiGet(direct.map(item => readKey(userId, item.id))));
  return {
    canStartConversation: result.canStartConversation,
    threads: result.items.map(item => {
      if (!("memberIds" in item)) return { ...item, legacy: true, memberIds: [] as string[], peer: undefined };
      const peers = item.memberIds.flatMap(id => people.get(id) ?? []);
      const names = peers.map(person => person.fullName).join(", ");
      const preview = recent.get(item.id);
      const seen = Number(read.get(readKey(userId, item.id)) ?? 0);
      return {
        id: item.id, titleRu: names || "Диалог", titleEn: names || "Conversation",
        unread: item.lastSeq > seen && preview?.authorId !== userId, lastPreviewRu: preview?.text, lastPreviewEn: preview?.text,
        legacy: false, memberIds: item.memberIds, peer: item.memberIds.length === 2 ? peers[0] : undefined,
      };
    }),
  };
}

function readKey(userId: string, id: string) { return `burmalstu.mobile.chat-read.${userId}.${id}`; }

export async function markDirectRead(userId: string, id: string, sequence: number) {
  const key = readKey(userId, id);
  const previous = Number(await AsyncStorage.getItem(key) ?? 0);
  if (sequence > previous) await AsyncStorage.setItem(key, String(sequence));
}

export async function searchRecipients(api: Gateway, name: string) {
  return (await api.request(query("/users/directory", { query: name }), directory)).items;
}

async function awaitCommand(api: Gateway, id: string) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const result = await api.request(`/messenger/commands/${segment(id)}`, receipt);
      if (result.status === "rejected") throw new ApiError(409, result.code);
      return result.resourceId;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  throw new ApiError(504, "upstream_timeout");
}

export async function createConversation(api: Gateway, recipientId: string) {
  const result = await api.request(conversations, accepted, {
    method: "POST", idempotencyKey: `direct-${recipientId}`, body: { memberIds: [recipientId] },
  });
  return awaitCommand(api, result.commandId);
}

export const chatPath = (id: string) => `${conversations}/${segment(id)}`;
export const historyPageSize = 50;

export async function readHistory(api: Gateway, id: string, legacy: boolean, before?: number) {
  const path = chatPath(id);
  const parameters = before === undefined
    ? { tail: "true", limit: historyPageSize }
    : { cursor: Math.max(0, before - historyPageSize - 1), limit: Math.min(before - 1, historyPageSize) };
  const result = await api.request(legacy ? `${path}/messages` : query(`${path}/messages`, parameters), messagePage);
  if (legacy) void api.command(`${path}/read`, { method: "POST" }).catch(() => undefined);
  return result.items;
}

export async function readNewMessages(api: Gateway, id: string, after: number): Promise<Message[]> {
  const page = messagePage.extend({ nextCursor: z.number().int().positive().nullable() });
  const messages: Message[] = [];
  let cursor = after;
  for (;;) {
    const result = await api.request(query(`${chatPath(id)}/messages`, { cursor, limit: 100 }), page);
    messages.push(...result.items);
    if (result.nextCursor === null) return messages;
    if (result.nextCursor <= cursor) throw new ApiError(502, "bad_response");
    cursor = result.nextCursor;
  }
}

export async function postMessage(api: Gateway, id: string, messageId: string, body: {
  text: string; attachmentName?: string; attachmentBase64?: string;
}) {
  const result = await api.request(`${chatPath(id)}/messages/${segment(messageId)}`, delivery, { method: "PUT", body });
  if ("commandId" in result) await awaitCommand(api, result.commandId);
}
