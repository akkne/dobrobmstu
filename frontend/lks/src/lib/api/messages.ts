import { z } from "zod";
import { apiJson, apiVoid } from "@/lib/api/client";
import type { WorkspaceOptions } from "@/lib/api/workspace";
import {
  DirectoryPersonSchema,
  type Attachment,
  type ChatMessage,
  type ContactThread,
  type DirectoryPerson,
} from "@/lib/schemas/portal";

const base = "/api/v1/messenger/conversations";
const id = encodeURIComponent;
const thread = z.object({
  id: z.string(), titleRu: z.string(), titleEn: z.string(), initialsRu: z.string(), initialsEn: z.string(),
  unread: z.boolean(), lastPreviewRu: z.string(), lastPreviewEn: z.string(),
  lastTimeRu: z.string(), lastTimeEn: z.string(),
  peer: DirectoryPersonSchema.nullish(),
}).transform((item): ContactThread => ({
  id: item.id, name: [item.titleRu, item.titleEn], initials: [item.initialsRu, item.initialsEn],
  unread: item.unread, preview: [item.lastPreviewRu, item.lastPreviewEn],
  time: [item.lastTimeRu, item.lastTimeEn], peer: item.peer ?? null, messages: [],
}));
const message = z.object({
  id: z.string(), text: z.string(), sentAt: z.string(), own: z.boolean(), attachmentName: z.string().nullish(),
}).transform((item): ChatMessage => ({
  id: item.id, text: item.text, time: item.sentAt.slice(11, 16), sentAt: item.sentAt, own: item.own,
  preview: item.text || item.attachmentName || undefined, attachmentName: item.attachmentName ?? undefined,
}));

export async function readThreads(options: WorkspaceOptions) {
  return (await apiJson(base, z.object({ items: z.array(thread) }), options)).items;
}

export async function openDirectConversation(person: DirectoryPerson, options: WorkspaceOptions) {
  return apiJson(`${base}/direct`, thread, {
    ...options,
    method: "POST",
    body: {
      peerId: person.id,
      fullName: person.fullName,
      role: person.role,
      groupId: person.groupId ?? null,
      groupName: person.groupName ?? null,
      leadGroupId: person.leadGroupId ?? null,
      studyMode: person.studyMode ?? null,
      faculty: person.faculty ?? null,
      department: person.department ?? null,
      officeRoom: person.officeRoom ?? null,
      disciplines: person.disciplines ?? [],
      contactEmail: person.contactEmail ?? null,
      avatar: person.avatar ?? null,
      scheduleTeacherId: person.scheduleTeacherId ?? null,
    },
  });
}

export async function readHistory(threadId: string, options: WorkspaceOptions) {
  return (await apiJson(`${base}/${id(threadId)}/messages`, z.object({ items: z.array(message) }), options)).items;
}

export function markThreadRead(threadId: string, options: WorkspaceOptions) {
  return apiVoid(`${base}/${id(threadId)}/read`, { ...options, method: "POST" });
}

export async function postMessage(threadId: string, messageId: string, text: string, attachment: Attachment | undefined,
  options: WorkspaceOptions) {
  const response = await apiJson(`${base}/${id(threadId)}/messages/${id(messageId)}`,
    z.object({ status: z.literal("applied"), message }), {
      ...options, method: "PUT", body: { text, attachmentName: attachment?.name, attachmentBase64: attachment?.base64 },
    });
  return response.message;
}

export function readAttachment(threadId: string, messageId: string, options: WorkspaceOptions) {
  return apiJson(`${base}/${id(threadId)}/messages/${id(messageId)}/attachment`,
    z.object({ name: z.string(), base64: z.string() }), options);
}
