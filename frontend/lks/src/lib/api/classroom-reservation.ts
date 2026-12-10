import { z } from "zod";
import { apiJson, PortalApiError } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";

const base = "/api/v1/classroom-reservations";
const instant = z.string().datetime({ offset: true });
const room = z.object({
  id: z.string(),
  label: z.string(),
  capacity: z.number().int().nonnegative(),
  equipment: z.array(z.string()),
});
const availability = z.object({ items: z.array(room), nextCursor: z.string().nullable() });
const reservation = z.object({
  id: z.string().uuid(),
  roomId: z.string(),
  startsAt: instant,
  endsAt: instant,
  status: z.literal("approved"),
});
const roomSchedule = z.object({
  items: z.array(z.object({
    kind: z.enum(["lesson", "reservation"]),
    startsAt: instant,
    endsAt: instant,
  })),
  nextCursor: z.string().nullable(),
});

export type ClassroomAvailability = z.infer<typeof availability>;
export type ClassroomReservation = z.infer<typeof reservation>;
export type ClassroomSchedule = z.infer<typeof roomSchedule>;
export type ClassroomRoom = z.infer<typeof room>;
export type ReservationError = "invalid" | "session" | "forbidden" | "missing" | "busy" | "key" | "unavailable";

type ApiOptions = { lang: Language; signal: AbortSignal };
type Period = { from: string; to: string };

export function findClassrooms(
  filters: Period & { capacity: string; equipment: string; cursor?: string },
  options: ApiOptions,
): Promise<ClassroomAvailability> {
  const { from, to, capacity, equipment, cursor } = filters;
  const query = new URLSearchParams({ from, to, capacity, limit: "25" });
  if (equipment) query.set("equipment", equipment);
  if (cursor) query.set("cursor", cursor);
  return apiJson(`${base}/availability?${query}`, availability, options);
}

export function reserveClassroom(
  body: Pick<ClassroomReservation, "roomId" | "startsAt" | "endsAt">,
  key: string,
  options: ApiOptions,
): Promise<ClassroomReservation> {
  return apiJson(base, reservation, { ...options, method: "POST", body, idempotencyKey: key });
}

export function readClassroomSchedule(
  roomId: string,
  period: Period,
  options: ApiOptions,
): Promise<ClassroomSchedule> {
  const query = new URLSearchParams({ ...period, limit: "100" });
  return apiJson(`${base}/rooms/${encodeURIComponent(roomId)}/schedule?${query}`, roomSchedule, options);
}

export function reservationError(error: unknown): ReservationError {
  if (error instanceof PortalApiError) {
    if (error.code === "room_unavailable") return "busy";
    if (error.code === "idempotency_conflict") return "key";
    if (error.status === 401) return "session";
    if (error.status === 403) return "forbidden";
    if (error.code === "not_found") return "missing";
    if (error.status === 400) return "invalid";
  }
  return "unavailable";
}
