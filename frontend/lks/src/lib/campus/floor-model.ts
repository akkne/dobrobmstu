import clipping, { type MultiPolygon, type Pair, type Polygon } from "polygon-clipping";
import { fourthFloorOutlines, gukPlans, roomNumbers, type AtlasBuilding } from "./atlas";
import district from "./district.json";

export interface RoomModel {
  id: string;
  door?: { ring: number; edge: number; at: number };
  geometry: MultiPolygon;
  center: Pair;
  span: number;
}
export interface FloorModel {
  rooms: RoomModel[];
  shell: MultiPolygon;
  corridors: MultiPolygon;
  pitch?: Polygon;
  furnishing: "classroom" | "bedroom" | "changing";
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

function contains(geometry: MultiPolygon, x: number, y: number) {
  return geometry.some((polygon) => {
    let inside = false;
    for (const ring of polygon)
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1], ring[i]];
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
          inside = !inside;
      }
    return inside;
  });
}

// Sample the hallway side of each wall to place the opening on a usable landing.
function corridorDoor(polygon: Polygon, corridor: MultiPolygon): RoomModel["door"] {
  let best = 0,
    door: RoomModel["door"];
  for (const [ring, vertices] of polygon.entries())
    for (let edge = 1; edge < vertices.length; edge++) {
      const [a, b] = [vertices[edge - 1], vertices[edge]];
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy);
      if (length < 1.6) continue;
      for (const at of [0.42, 0.65, 0.25, 0.5]) {
        const x = a[0] + dx * at,
          y = a[1] + dy * at;
        if (Math.min(at, 1 - at) * length < 0.72) continue;
        for (const sign of [-1, 1]) {
          const nx = (sign * dy) / length,
            ny = (-sign * dx) / length;
          if (!contains(corridor, x + nx * 0.18, y + ny * 0.18)) continue;
          const clearance = [0.55, 1, 1.7].filter((d) => contains(corridor, x + nx * d, y + ny * d)).length;
          const score = 1 + clearance + Math.min(length, 12) / 40;
          if (score > best) {
            best = score;
            door = { ring, edge, at };
          }
        }
      }
    }
  return door;
}

function rotate(polygon: Polygon, origin: Pair, angle: number): Polygon {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return polygon.map((r) =>
    r.map(([x, y]) => [
      origin[0] + (x - origin[0]) * c - (y - origin[1]) * s,
      origin[1] + (x - origin[0]) * s + (y - origin[1]) * c,
    ]),
  );
}

// Lay paired banks of rooms along the building's longest facade. The wider
// longitudinal passages are joined by cross passages between groups of bays.
function roomBays(shell: MultiPolygon, free: MultiPolygon, minimum: number, stadium: boolean) {
  const { center } = bounds(shell);
  const border = shell.flatMap((p) => p[0].slice(1).map((b, i) => ({ a: p[0][i], b })));
  const longest = border.reduce((best, e) =>
    Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1])
      ? e
      : best,
  );
  const angle = Math.atan2(longest.b[1] - longest.a[1], longest.b[0] - longest.a[0]);
  const local = free.map((p) => rotate(p, center, -angle));
  const { x, y, w, h } = bounds(local);
  const size = Math.max(6, Math.sqrt(area(free) / 60));
  let width = Math.max(7.5, size),
    depth = Math.max(7, size * 0.93);
  const pitch = stadium
    ? rotate(rectangle(x + w * 0.16, y + h * 0.24, w * 0.68, h * 0.52), center, angle)
    : undefined;
  for (let attempt = 0; ; attempt++) {
    const cols = Math.max(2, Math.round(w / width)),
      rows = Math.max(2, Math.round(h / depth));
    const dx = w / cols,
      dy = h / rows;
    const bays: Polygon[] = [];
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        if (stadium && row !== 0 && row !== rows - 1) continue;
        const left = col === 0 ? 0 : col % 3 === 0 ? 1.1 : 0.1;
        const right = col === cols - 1 ? 0 : (col + 1) % 3 === 0 ? 1.1 : 0.1;
        const top = row === 0 ? 0 : row % 2 === 1 ? 1.55 : 0.75;
        const bottom = row === rows - 1 ? 0 : (row + 1) % 2 === 1 ? 1.55 : 0.75;
        const bay = rectangle(x + col * dx + left, y + row * dy + top, dx - left - right, dy - top - bottom);
        for (const polygon of clipping.intersection(local, bay)) {
          if (area([polygon]) >= Math.min(11, dx * dy * 0.18))
            bays.push(
              rotate(polygon, center, angle).map((r) =>
                r.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]),
              ),
            );
        }
      }
    if (bays.length >= Math.max(minimum, 6)) return { bays, pitch };
    if (attempt === 6) throw Error("Floor footprint cannot accommodate the room directory");
    width *= 0.82;
    depth *= 0.82;
  }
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
  const reserved = [...named.values()].map((p) => {
    const { x, y, w, h } = bounds([p]);
    return rectangle(x - 1.3, y - 1.3, w + 2.6, h + 2.6);
  });
  const free = reserved.length ? clipping.difference(shell, ...reserved) : shell;
  const remaining = rooms.filter((number) => !named.has(number));
  const { bays, pitch } = roomBays(shell, free, remaining.length, building.code === "G");
  const corridors = clipping.difference(shell, ...named.values(), ...bays, ...(pitch ? [pitch] : []));
  const ids = new Set(rooms);
  let sequence = 1;
  for (const [index, bay] of bays.entries()) {
    let number = remaining[index];
    if (!number) {
      do {
        number = floor + String(sequence++).padStart(2, "0");
      } while (ids.has(number));
      ids.add(number);
    }
    named.set(number, bay);
  }
  const models = [...named].map(([id, polygon]) => {
    const geometry = [polygon];
    return {
      id,
      geometry,
      center: roomCenter(geometry),
      span: bounds(geometry).span,
      door: corridorDoor(polygon, corridors),
    };
  });
  return {
    rooms: models,
    shell,
    corridors,
    pitch,
    furnishing:
      building.code === "G" || building.code === "F3"
        ? "changing"
        : building.en.includes("Dormitory")
          ? "bedroom"
          : "classroom",
    center: bounds(shell).center,
    span: bounds(shell).span,
    elevation: (Number(floor) - 1) * 3.2,
  };
}
