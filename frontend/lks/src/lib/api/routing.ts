import { z } from "zod";
import { apiJson, PortalApiError } from "@/lib/api/client";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const id = z.string().uuid();
const localized = z.object({ ru: z.string(), en: z.string() });
const point = z.object({ x: z.number(), y: z.number() });
const coordinate = z.tuple([z.number(), z.number()]);
const geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("point"), coordinates: coordinate }),
  z.object({ type: z.literal("line"), coordinates: z.array(coordinate).min(2) }),
  z.object({ type: z.literal("polygon"), coordinates: z.array(z.array(coordinate).min(4)).min(1) }),
]);
const place = z.object({
  id, kind: z.enum(["room", "entrance"]), buildingId: id, floorId: id,
  code: z.string(), name: localized, canRoute: z.boolean(), isDefaultEntrance: z.boolean(),
});
const campus = z.object({ id, slug: z.string(), name: localized, revisionId: id });
const campusOverview = campus.extend({
  mapId: id.nullable(),
  buildings: z.array(z.object({
    id, code: z.string(), kind: z.string(), name: localized, address: localized.nullable(), hasRoutes: z.boolean(),
    mainEntrance: place.nullable(),
    floors: z.array(z.object({ id, code: z.string(), label: localized, mapId: id.nullable() })),
  })),
});
const map = z.object({
  id, revisionId: id, floorId: id.nullable(), kind: z.enum(["campus", "floor"]),
  quality: z.enum(["verified", "schematic"]), width: z.number().positive(), height: z.number().positive(),
  features: z.array(z.object({
    id, kind: z.string(), geometry, buildingId: id.nullable(),
    label: localized.nullable(), labelPoint: point.nullable(), place: place.nullable(),
  })),
});
const transition = z.enum(["stairs", "elevator", "entrance", "passage"]);
const segment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("line"), mapId: id, points: z.array(point).min(2) }),
  z.object({ kind: z.literal("transition"), from: point.extend({ mapId: id }), to: point.extend({ mapId: id }), mode: transition }),
]);
const path = z.object({
  revisionId: id, distanceMeters: z.number().nonnegative(), durationSeconds: z.number().nonnegative(),
  segments: z.array(segment),
  steps: z.array(z.object({
    kind: z.enum(["start", "continue", "arrive", ...transition.options]),
    mapId: id, segmentIndex: z.number().int().nonnegative().nullable(),
    place: localized.nullable(), targetMapId: id.nullable(), targetFloor: localized.nullable(),
  })).min(1),
});
const page = z.object({ revisionId: id, items: z.array(place), nextCursor: z.string().nullable() });
const campuses = z.array(campus);

export type RoutingCampus = z.infer<typeof campus>;
export type RoutingOverview = z.infer<typeof campusOverview>;
export type RoutingPlace = z.infer<typeof place>;
export type RoutingMap = z.infer<typeof map>;
export type RoutingPath = z.infer<typeof path>;
export type RoutingPlacePage = z.infer<typeof page>;
type CampusScope = Pick<RoutingCampus, "id" | "revisionId">;

const base = "/api/v1/routing/campuses";
const options = (signal: AbortSignal) => ({ lang: "ru" as const, signal });

export function getRoutingCampuses(signal: AbortSignal): Promise<RoutingCampus[]> {
  return apiJson(base, campuses, options(signal));
}

export function getRoutingCampus(campusId: string, signal: AbortSignal): Promise<RoutingOverview> {
  return apiJson(`${base}/${campusId}`, campusOverview, options(signal));
}

export function getRoutingMap(scope: CampusScope, mapId: string, signal: AbortSignal): Promise<RoutingMap> {
  return apiJson(`${base}/${scope.id}/maps/${mapId}?revisionId=${scope.revisionId}`, map, options(signal));
}

export function findRoutingPlaces(
  scope: CampusScope,
  filters: { query?: string; buildingId?: string; floorId?: string; cursor?: string },
  signal: AbortSignal,
): Promise<RoutingPlacePage> {
  const params = new URLSearchParams({ revisionId: scope.revisionId });
  if (filters.query) params.set("q", filters.query);
  if (filters.buildingId) params.set("buildingId", filters.buildingId);
  if (filters.floorId) params.set("floorId", filters.floorId);
  if (filters.cursor) params.set("cursor", filters.cursor);
  return apiJson(`${base}/${scope.id}/places?${params}`, page, options(signal));
}

export function getRoutingPath(
  scope: CampusScope,
  fromPlaceId: string,
  toPlaceId: string,
  stepFree: boolean,
  signal: AbortSignal,
): Promise<RoutingPath> {
  return apiJson(`${base}/${scope.id}/routes`, path, {
    ...options(signal),
    method: "POST",
    body: { revisionId: scope.revisionId, fromPlaceId, toPlaceId, profile: stepFree ? "step_free" : "standard" },
  });
}

export function routingRevisionChanged(error: unknown): boolean {
  return error instanceof PortalApiError && error.code === "map_revision_changed";
}

export function routingError(error: unknown, lang: Language): string {
  const code = error instanceof PortalApiError ? error.code : "";
  switch (code) {
    case "map_revision_changed":
      return tr(lang, "Карта обновилась. Загрузите новую версию.", "The map has changed. Load the latest version.");
    case "route_unavailable":
      return tr(lang, "Для этих точек по выбранному профилю нет проверенного маршрута.", "There is no verified route for these points and this profile.");
    case "authentication_required":
    case "unauthorized":
      return tr(lang, "Войдите в личный кабинет, чтобы открыть карты кампуса.", "Sign in to the portal to open campus maps.");
    default:
      return tr(lang, "Навигация временно недоступна. Повторите попытку.", "Navigation is temporarily unavailable. Try again.");
  }
}
