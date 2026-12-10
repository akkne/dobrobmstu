import { z } from "zod";
import { apiJson, PortalApiError } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";

export const PublishedLessonMaterials = z.object({
  topic: z.string().nullable(),
  description: z.string().nullable(),
  homework: z.string().nullable(),
});
const Materials = PublishedLessonMaterials.extend({ revision: z.number().int().nonnegative() });
export type LessonMaterials = z.infer<typeof Materials>;

const DateTime = z.string().datetime({ offset: true });
const TeachingLesson = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: DateTime,
  endsAt: DateTime,
  room: z.string().nullable(),
  groups: z.array(z.object({ id: z.string(), name: z.string() })),
  materials: Materials,
  conferenceId: z.string().uuid(),
});
const Calendar = z.object({ items: z.array(TeachingLesson) });
export type TeachingLesson = z.infer<typeof TeachingLesson>;

const api = "/api/v1/planner/teaching";
const Conference = z.object({
  id: z.string().uuid(),
  state: z.enum(["prepared", "live", "ending", "ended"]),
});

export function readTeachingCalendar(from: string, to: string, lang: Language, signal: AbortSignal): Promise<z.infer<typeof Calendar>> {
  const query = new URLSearchParams({ from, to });
  return apiJson(`${api}/calendar?${query}`, Calendar, { lang, signal });
}

export function saveLessonMaterials(id: string, body: LessonMaterials, lang: Language, signal: AbortSignal): Promise<LessonMaterials> {
  return apiJson(`${api}/lessons/${encodeURIComponent(id)}/materials`, Materials, {
    method: "PUT", body, lang, signal,
  });
}

export async function createLessonConference(lesson: TeachingLesson, lang: Language, signal: AbortSignal): Promise<string> {
  const path = `/api/v1/live-rooms/${lesson.conferenceId}`;
  const title = Array.from(lesson.title.trim()).slice(0, 160).join("");
  const room = await apiJson(path, Conference, { method: "PUT", body: { title }, lang, signal })
    .catch((error: unknown) => {
      if (error instanceof PortalApiError && error.code === "id_conflict") {
        return apiJson(path, Conference, { lang, signal });
      }
      throw error;
    });
  if (room.id !== lesson.conferenceId) throw new PortalApiError(502, "bad_response", "Unexpected conference");
  if (room.state !== "live") throw new PortalApiError(409, "room_closed", "Conference is closed");
  return `/live/join/${room.id}?${new URLSearchParams({ from: "teacher", lang })}`;
}

const LessonInvitation = z.object({ roomId: z.string().uuid(), token: z.string().min(1) });

export async function lessonInvitationPath(lessonId: string, lang: Language, signal: AbortSignal): Promise<string> {
  const { roomId, token } = await apiJson(
    `/api/v1/live-rooms/lesson-invitation?${new URLSearchParams({ lessonId })}`, LessonInvitation, { lang, signal },
  );
  return `/live/join/${roomId}?lang=${lang}#${new URLSearchParams({ invite: token })}`;
}
