import { z } from "zod";
import type { Gateway } from "./client";
import { query } from "./contracts";

const id = z.string().uuid();
const localized = z.object({ ru: z.string(), en: z.string() });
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

export const routingPlacesPage = z.object({
  revisionId: id,
  items: z.array(routingPlace),
  nextCursor: z.string().nullable(),
});

export type RoutingCampus = z.infer<typeof routingCampuses>[number];
export type CampusScope = Pick<RoutingCampus, "id" | "revisionId">;

const base = "/routing/campuses";

export function loadRoutingCampuses(api: Gateway) {
  return api.request(base, routingCampuses);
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
