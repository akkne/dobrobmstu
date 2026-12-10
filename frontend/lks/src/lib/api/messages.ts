import { z } from "zod";
import { apiJson, apiVoid, PortalApiError } from "@/lib/api/client";
import type { WorkspaceOptions } from "@/lib/api/workspace";
import { DirectoryPersonSchema, type DirectoryPerson, type Attachment, type ChatMessage, type ContactThread } from "@/lib/schemas/portal";

const base = "/api/v1/messenger/conversations";
const directory = "/api/v1/users/directory";
const id = encodeURIComponent;
const facadeThread = z.object({
  id: z.string(), titleRu: z.string(), titleEn: z.string(), initialsRu: z.string(), initialsEn: z.string(),
  unread: z.boolean(), lastPreviewRu: z.string(), lastPreviewEn: z.string(),
  lastTimeRu: z.string(), lastTimeEn: z.string(), peer: DirectoryPersonSchema.nullish(),
}).transform((item): ContactThread => ({
  id: item.id, name: [item.titleRu, item.titleEn], initials: [item.initialsRu, item.initialsEn],
  unread: item.unread, preview: [item.lastPreviewRu, item.lastPreviewEn],
  time: [item.lastTimeRu, item.lastTimeEn], peer: item.peer, messages: [],
}));
const conversation = z.object({ id: z.string(), memberIds: z.array(z.string()), lastSeq: z.number().int().nonnegative().default(0) });

const recipients = z.object({ items: z.array(DirectoryPersonSchema) });

const message = z.object({
  id: z.string(), text: z.string(), sentAt: z.string(), own: z.boolean().optional(),
  authorId: z.string().optional(), attachmentName: z.string().nullish(),
});
const accepted = z.object({ commandId: z.string() });
const receipt = z.discriminatedUnion("status", [
  z.object({ status: z.literal("applied"), resourceId: z.string() }),
  z.object({ status: z.literal("rejected"), code: z.string() }),
]);

function toMessage(item: z.infer<typeof message>, actorId: string): ChatMessage {
  return {
    id: item.id, text: item.text, time: item.sentAt.slice(11, 16), sentAt: item.sentAt, own: item.own ?? item.authorId === actorId,
    preview: item.text || item.attachmentName || undefined, attachmentName: item.attachmentName ?? undefined,
  };
}

export function conversationThread(threadId: string, memberIds: string[], members: DirectoryPerson[]): ContactThread {
  const names = members.map((member) => member.fullName);
  const initials = names[0]?.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return {
    id: threadId, memberIds, peer: memberIds.length === 2 ? members[0] : undefined, name: names.length ? names.join(", ") : ["Диалог", "Conversation"],
    initials: initials || "?", unread: false, preview: "", time: "", messages: [],
  };
}

export type ThreadPreview = { seq: number; message: ChatMessage };

export async function readThreads(actorId: string, options: WorkspaceOptions, previews: Map<string, ThreadPreview>): Promise<{
  threads: ContactThread[];
  canStartConversation: boolean;
}> {
  const { items, canStartConversation } = await apiJson(base, z.object({
    items: z.array(z.union([conversation, facadeThread])), canStartConversation: z.boolean().default(false),
  }), options);
  const members = [...new Set(items.flatMap((item) => item.memberIds ?? []))].filter((member) => member !== actorId);
  const requests = [];
  for (let offset = 0; offset < members.length; offset += 100) {
    const params = new URLSearchParams();
    for (const member of members.slice(offset, offset + 100)) params.append("id", member);
    requests.push(apiJson(`${directory}?${params}`, recipients, options));
  }
  const people = new Map((await Promise.all(requests)).flatMap(({ items }) =>
    items.map((item) => [item.id, item] as const)));
  const direct = items.filter(item => "lastSeq" in item);
  const updated = direct.filter(item => item.lastSeq > 0 && previews.get(item.id)?.seq !== item.lastSeq);
  for (let offset = 0; offset < updated.length; offset += 8) {
    await Promise.all(updated.slice(offset, offset + 8).map(async item => {
      const page = await apiJson(`${base}/${id(item.id)}/messages?tail=true&limit=1`,
        z.object({ items: z.array(message) }), options);
      if (page.items[0]) previews.set(item.id, { seq: item.lastSeq, message: toMessage(page.items[0], actorId) });
    }));
  }
  const threads = items.map(item => {
    if ("messages" in item) return item;
    const thread = conversationThread(item.id, item.memberIds, item.memberIds.flatMap(member => people.get(member) ?? []));
    const latest = previews.get(item.id)?.message;
    return { ...thread, preview: latest?.preview ?? "", time: latest?.time ?? "" };
  });
  return { threads, canStartConversation };
}

export async function readHistory(threadId: string, actorId: string, latest: boolean, options: WorkspaceOptions): Promise<ChatMessage[]> {
  const url = `${base}/${id(threadId)}/messages${latest ? "?tail=true" : ""}`;
  return (await apiJson(url, z.object({ items: z.array(message) }), options)).items
    .map((item) => toMessage(item, actorId));
}

export function markThreadRead(threadId: string, options: WorkspaceOptions): Promise<void> {
  return apiVoid(`${base}/${id(threadId)}/read`, { ...options, method: "POST" });
}

async function awaitCommand(commandId: string, options: WorkspaceOptions): Promise<string> {
  const deadline = Date.now() + 15_000;
  do {
    options.signal?.throwIfAborted();
    try {
      const result = await apiJson(`/api/v1/messenger/commands/${id(commandId)}`, receipt, options);
      if (result.status === "rejected") throw new PortalApiError(409, result.code, "Messenger command rejected");
      return result.resourceId;
    } catch (error) {
      if (!(error instanceof PortalApiError) || error.status !== 404) throw error;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  } while (Date.now() < deadline);
  throw new PortalApiError(504, "upstream_timeout", "Messenger command timed out");
}

export async function createConversation(recipientId: string, options: WorkspaceOptions): Promise<string> {
  const { commandId } = await apiJson(base, accepted, {
    ...options, method: "POST", idempotencyKey: `direct-${recipientId}`, body: { memberIds: [recipientId] },
  });
  return awaitCommand(commandId, options);
}

export async function postMessage(threadId: string, actorId: string, messageId: string, text: string, attachment: Attachment | undefined,
  options: WorkspaceOptions): Promise<ChatMessage> {
  const response = await apiJson(`${base}/${id(threadId)}/messages/${id(messageId)}`,
    z.union([accepted, z.object({ status: z.literal("applied"), message })]), {
      ...options, method: "PUT", body: { text, attachmentName: attachment?.name, attachmentBase64: attachment?.base64 },
    });
  if ("message" in response) return toMessage(response.message, actorId);
  const resourceId = await awaitCommand(response.commandId, options);
  const stored = (await readHistory(threadId, actorId, true, options)).find((item) => item.id === resourceId);
  if (!stored) throw new PortalApiError(502, "bad_response", "The saved message was absent from conversation history.");
  return stored;
}

export function readAttachment(threadId: string, messageId: string, options: WorkspaceOptions) {
  return apiJson(`${base}/${id(threadId)}/messages/${id(messageId)}/attachment`,
    z.object({ name: z.string(), base64: z.string() }), options);
}
