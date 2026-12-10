import { z } from "zod";
import type { Gateway } from "./client";
import { query } from "./contracts";

const id = z.string().uuid();
const localized = z.object({ ru: z.string(), en: z.string() });
const point = z.object({ x: z.number(), y: z.number() });
const coordinate = z.tuple([z.number(), z.number()]);
const geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("point"), coordinates: coordinate }),
  z.object({ type: z.literal("line"), coordinates: z.array(coordinate).min(2) }),
  z.object({ type: z.literal("polygon"), coordinates: z.array(z.array(coordinate).min(4)).min(1) }),
]);

export const routingPlace = z.object({
  id,
  kind: z.enum(["room", "entrance"]),
  buildingId: id,
  floorId: id,
  code: z.string(),
  name: localized,
  canRoute: z.boolean(),
  isDefaultEntrance: z.boolean(),
});

export const routingCampuses = z.array(z.object({
  id,
  slug: z.string(),
  name: localized,
  revisionId: id,
}));

export const routingOverview = z.object({
  id,
  slug: z.string(),
  name: localized,
  revisionId: id,
  mapId: id.nullable(),
  buildings: z.array(z.object({
    id,
    code: z.string(),
    kind: z.string(),
    name: localized,
    address: localized.nullable(),
    hasRoutes: z.boolean(),
    mainEntrance: routingPlace.nullable(),
    floors: z.array(z.object({ id, code: z.string(), label: localized, mapId: id.nullable() })),
  })),
});

export const routingMap = z.object({
  id,
  revisionId: id,
  floorId: id.nullable(),
  kind: z.enum(["campus", "floor"]),
  quality: z.enum(["verified", "schematic"]),
  width: z.number().positive(),
  height: z.number().positive(),
  features: z.array(z.object({
    id,
    kind: z.string(),
    geometry,
    buildingId: id.nullable(),
    label: localized.nullable(),
    labelPoint: point.nullable(),
    place: routingPlace.nullable(),
  })),
});

const transition = z.enum(["stairs", "elevator", "entrance", "passage"]);
const routeSegment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("line"), mapId: id, points: z.array(point).min(2) }),
  z.object({
    kind: z.literal("transition"),
    from: point.extend({ mapId: id }),
    to: point.extend({ mapId: id }),
    mode: transition,
  }),
]);

export const routingPath = z.object({
  revisionId: id,
  distanceMeters: z.number().nonnegative(),
  durationSeconds: z.number().nonnegative(),
  segments: z.array(routeSegment),
  steps: z.array(z.object({
    kind: z.enum(["start", "continue", "arrive", "stairs", "elevator", "entrance", "passage"]),
    mapId: id,
    segmentIndex: z.number().int().nonnegative().nullable(),
    place: localized.nullable(),
    targetMapId: id.nullable(),
    targetFloor: localized.nullable(),
  })).min(1),
});

export const routingPlacesPage = z.object({
  revisionId: id,
  items: z.array(routingPlace),
  nextCursor: z.string().nullable(),
});

export type RoutingCampus = z.infer<typeof routingCampuses>[number];
export type RoutingOverview = z.infer<typeof routingOverview>;
export type RoutingPlace = z.infer<typeof routingPlace>;
export type RoutingMap = z.infer<typeof routingMap>;
export type RoutingPath = z.infer<typeof routingPath>;
export type RoutingPlacesPage = z.infer<typeof routingPlacesPage>;
export type CampusScope = Pick<RoutingCampus, "id" | "revisionId">;

const base = "/routing/campuses";

export function loadRoutingCampuses(api: Gateway) {
  return api.request(base, routingCampuses);
}

export function loadRoutingOverview(api: Gateway, campusId: string) {
  return api.request(`${base}/${encodeURIComponent(campusId)}`, routingOverview);
}

export function loadRoutingMap(api: Gateway, scope: CampusScope, mapId: string) {
  return api.request(query(`${base}/${encodeURIComponent(scope.id)}/maps/${encodeURIComponent(mapId)}`, {
    revisionId: scope.revisionId,
  }), routingMap);
}

export function loadRoutingPlaces(api: Gateway, scope: CampusScope, filters: {
  query?: string;
  buildingId?: string;
  floorId?: string;
  cursor?: string;
}) {
  return api.request(query(`${base}/${encodeURIComponent(scope.id)}/places`, {
    revisionId: scope.revisionId,
    q: filters.query || undefined,
    buildingId: filters.buildingId,
    floorId: filters.floorId,
    cursor: filters.cursor,
  }), routingPlacesPage);
}

export function calculateRoutingPath(api: Gateway, scope: CampusScope, from: string, to: string, stepFree: boolean) {
  return api.request(`${base}/${encodeURIComponent(scope.id)}/routes`, routingPath, {
    method: "POST",
    body: {
      revisionId: scope.revisionId,
      fromPlaceId: from,
      toPlaceId: to,
      profile: stepFree ? "step_free" : "standard",
    },
  });
}
