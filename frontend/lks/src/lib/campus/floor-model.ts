import clipping, { type MultiPolygon, type Pair, type Polygon } from "polygon-clipping";
import { fourthFloorOutlines, gukPlans, roomNumbers, type AtlasBuilding } from "./atlas";
import district from "./district.json";

export interface RoomModel {
  id: string;
  number?: string;
  geometry: MultiPolygon;
  center: Pair;
  span: number;
}
export interface FloorModel {
  rooms: RoomModel[];
  shell: MultiPolygon;
  center: Pair;
  span: number;
  elevation: number;
}

export const footprints = new Map(district.buildings.filter((b) => b.code).map((b) => [b.code, b]));

function rectangle(x: number, y: number, w: number, h: number): Polygon {
  return [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ],
  ];
}
function bounds(geometry: MultiPolygon) {
  const vertices = geometry.flatMap((p) => p[0]);
  const xs = vertices.map((p) => p[0]),
    ys = vertices.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  return { x, y, w, h, center: [x + w / 2, y + h / 2] as Pair, span: Math.max(w, h) };
}

function area(geometry: MultiPolygon): number {
  return geometry.reduce(
    (sum, poly) =>
      sum +
      poly.reduce((total, ring, i) => {
        const signed = ring.slice(1).reduce((a, p, j) => a + ring[j][0] * p[1] - p[0] * ring[j][1], 0);
        return total + Math.abs(signed) * (i ? -0.5 : 0.5);
      }, 0),
    0,
  );
}

// Bisect occupied area, leaving circulation space on each cut. Holes stay empty.
function divide(geometry: MultiPolygon, count: number, gap: number): MultiPolygon[] {
  if (!count) return [];
  if (count === 1) return [geometry];
  const { x, y, w, h } = bounds(geometry);
  const horizontal = w >= h;
  const length = horizontal ? w : h;
  const leftCount = Math.floor(count / 2);
  const wanted = (area(geometry) * leftCount) / count;
  const slice = (a: number, b: number) =>
    clipping.intersection(
      geometry,
      horizontal ? rectangle(x + a, y - 1, b - a, h + 2) : rectangle(x - 1, y + a, w + 2, b - a),
    );
  let lo = 0,
    hi = length;
  for (let i = 0; i < 13; i++) {
    const middle = (lo + hi) / 2;
    if (area(slice(-1, middle)) < wanted) lo = middle;
    else hi = middle;
  }
  const split = (lo + hi) / 2;
  const aisle = Math.min(gap, split * 0.15, (length - split) * 0.15);
  return [
    ...divide(slice(-1, split - aisle), leftCount, gap),
    ...divide(slice(split + aisle, length + 1), count - leftCount, gap),
  ];
}

function roomCenter(geometry: MultiPolygon): Pair {
  const largest = geometry.reduce((a, b) => (area([a]) > area([b]) ? a : b));
  const box = bounds([largest]);
  // Use the widest interior chord near the centre, even for concave rooms.
  let best = -1,
    point = box.center;
  for (const fraction of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const y = box.y + box.h * fraction;
    const xs: number[] = [];
    for (const ring of largest)
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1], ring[i]];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2) {
      const score = (xs[i] - xs[i - 1]) * (1 - Math.abs(0.5 - fraction));
      if (score > best) {
        best = score;
        point = [(xs[i] + xs[i - 1]) / 2, y];
      }
    }
  }
  return point;
}

// Wing and courtyard outlines in the coordinate systems of the published sheets.
function publishedShell(fourth: boolean): MultiPolygon {
  const sections = fourth
    ? [
        [55, 15, 100, 620],
        [55, 10, 490, 80],
        [455, 32, 93, 365],
        [540, 345, 277, 125],
        [811, 35, 88, 365],
        [812, 12, 460, 85],
        [1195, 15, 90, 625],
        [72, 570, 304, 82],
        [973, 570, 320, 82],
      ]
    : [
        [74, 110, 110, 480],
        [76, 110, 319, 87],
        [345, 166, 123, 98],
        [455, 255, 68, 295],
        [452, 205, 510, 84],
        [885, 265, 68, 285],
        [949, 174, 122, 98],
        [1000, 111, 312, 87],
        [1212, 111, 100, 288],
        [152, 514, 385, 90],
        [880, 510, 306, 81],
        [525, 315, 345, 53],
        [536, 360, 48, 140],
        [814, 360, 53, 140],
        [535, 456, 333, 51],
      ];
  const pieces = sections.map(([x, y, w, h]) => rectangle(x, y, w, h));
  if (fourth) {
    for (const side of [-1, 1]) {
      const cx = side === -1 ? 462 : 890;
      const ring: Pair[] = [];
      for (const [radius, reverse] of [
        [152, 0],
        [113, 1],
      ]) {
        for (let i = 0; i <= 24; i++) {
          const a = ((reverse ? 24 - i : i) * Math.PI) / 48;
          ring.push([cx + side * radius * Math.sin(a), 550 - radius * Math.cos(a)]);
        }
      }
      pieces.push([ring]);
    }
  }
  return clipping.union(pieces[0], ...pieces.slice(1));
}

export function makeFloor(building: AtlasBuilding, floor: string): FloorModel {
  const footprint = footprints.get(building.code)!;
  const exterior: Polygon = footprint.rings.map((r) => r.map(([x, y]) => [x, y]));
  const site = bounds([exterior]);
  const source = building.code === "A1" ? gukPlans[floor] : undefined;
  const rooms = roomNumbers(building, floor);
  const named = new Map<string, Polygon>();
  let shell: MultiPolygon = [exterior];
  if (source) {
    const fourth = floor === "4";
    const scale = site.span / 1320;
    const toWorld = (polygon: Polygon): Polygon =>
      polygon.map((r) =>
        r.map(([x, y]) => [site.center[0] + (x - 660) * scale, site.center[1] + (y - 350) * scale]),
      );
    for (const [number, x, y] of source.rooms) {
      const ring = fourthFloorOutlines[number];
      const poly =
        fourth && ring
          ? [ring.split(" ").map((p) => p.split(",").map(Number) as Pair)]
          : rectangle(x - 16, y - 11, 32, 22);
      if (fourth && ring) poly[0].push([...poly[0][0]]);
      named.set(number, toWorld(poly));
    }
    const parts = [...publishedShell(fourth).map(toWorld), ...named.values()];
    shell = clipping.union(parts[0], ...parts.slice(1));
  }
  const free = named.size ? clipping.difference(shell, ...named.values()) : shell;
  const capacity = building.code === "G" ? 4 : 8;
  const labels = [...rooms, ...Array.from({ length: Math.max(0, capacity - rooms.length) }, () => "")];
  const extra = divide(free, labels.filter((n) => !named.has(n)).length, site.span * 0.0035);
  const models = labels.map((number, i) => {
    const known = named.get(number);
    const geometry = known ? [known] : extra.shift()!;
    return {
      id: number || `@${i + 1}`,
      number,
      geometry,
      center: roomCenter(geometry),
      span: bounds(geometry).span,
    };
  });
  return {
    rooms: models,
    shell,
    center: bounds(shell).center,
    span: bounds(shell).span,
    elevation: (Number(floor) - 1) * 3.2,
  };
}
