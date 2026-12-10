import { z } from "zod";
import { ApiError, type Gateway } from "./client";
import { query, segment } from "./contracts";

const conversations = "/messenger/conversations";
const directThread = z.object({ id: z.string(), memberIds: z.array(z.string()) });
const legacyThread = z.object({
  id: z.string(), titleRu: z.string(), titleEn: z.string(), unread: z.boolean(),
  lastPreviewRu: z.string().nullish(), lastPreviewEn: z.string().nullish(),
});
const recipient = z.object({
  id: z.string(), fullName: z.string(), groupName: z.string().nullable(),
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
    response.status === "fulfilled" ? response.value.items.map((person) => [person.id, person.fullName] as const) : [],
  ));
  return {
    canStartConversation: result.canStartConversation,
    threads: result.items.map((item) => {
      if (!("memberIds" in item)) return { ...item, legacy: true, memberIds: [] as string[] };
      const names = item.memberIds.flatMap((id) => people.get(id) ?? []).join(", ");
      return {
        id: item.id, titleRu: names || "Диалог", titleEn: names || "Conversation",
        unread: false, lastPreviewRu: null, lastPreviewEn: null, legacy: false, memberIds: item.memberIds,
      };
    }),
  };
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

export async function postMessage(api: Gateway, id: string, messageId: string, body: {
  text: string; attachmentName?: string; attachmentBase64?: string;
}) {
  const result = await api.request(`${chatPath(id)}/messages/${segment(messageId)}`, delivery, { method: "PUT", body });
  if ("commandId" in result) await awaitCommand(api, result.commandId);
}
