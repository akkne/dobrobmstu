import district from "./district.json";

type Point = { x: number; y: number };
type Sample = Point & { clearance: number };
interface Bounds { x: number; y: number; width: number; height: number }
export interface SketchCell extends Bounds { anchor: Point }

function bounds(points: Point[]): Bounds {
  const x = Math.min(...points.map(p => p.x));
  const y = Math.min(...points.map(p => p.y));
  return { x, y, width: Math.max(...points.map(p => p.x)) - x, height: Math.max(...points.map(p => p.y)) - y };
}

function contains(ring: Point[], point: Point): boolean {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y)) {
      inside = !inside;
    }
  }
  return inside;
}

function edgeDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

function partition(samples: Sample[], box: Bounds, count: number): SketchCell[] {
  if (count === 1) {
    const center = samples.reduce((sum, p) => ({ x: sum.x + p.x / samples.length, y: sum.y + p.y / samples.length }), { x: 0, y: 0 });
    const space = (p: Sample) => Math.min(p.clearance, p.x - box.x, p.y - box.y,
      box.x + box.width - p.x, box.y + box.height - p.y) - .08 * Math.hypot(p.x - center.x, p.y - center.y);
    const anchor = samples.reduce((best, p) => space(p) > space(best) ? p : best);
    return [{ ...box, anchor }];
  }
  // Divide by occupied area so a courtyard never gets assigned a room of its own.
  const extent = bounds(samples);
  const axis = extent.width >= extent.height ? "x" : "y";
  const length = axis === "x" ? "width" : "height";
  const sorted = samples.toSorted((a, b) => a[axis] - b[axis]);
  const first = Math.floor(count / 2);
  const target = sorted.length * first / count;
  let index = -1;
  for (let i = first; i <= sorted.length - (count - first); i++) {
    if (sorted[i - 1][axis] === sorted[i][axis]) continue;
    if (index < 0 || Math.abs(target - i) < Math.abs(target - index)) index = i;
  }
  if (index < 0) throw new Error("Insufficient floor samples for subdivision");
  const cut = (sorted[index - 1][axis] + sorted[index][axis]) / 2;
  return [
    ...partition(sorted.slice(0, index), { ...box, [length]: cut - box[axis] }, first),
    ...partition(sorted.slice(index), { ...box, [axis]: cut, [length]: box[axis] + box[length] - cut }, count - first),
  ];
}

const footprints = new Map(district.buildings.filter(b => b.code).map(b => [b.code, b.rings]));

export function floorSketch(code: string, count: number): { outline: string; cells: SketchCell[]; box: Bounds } {
  const rings = footprints.get(code)!;
  // Orient the longest facade horizontally for a readable sheet on a narrow screen.
  const edges = rings[0].slice(1).map(([x, y], i) => ({ x: x - rings[0][i][0], y: y - rings[0][i][1] }));
  const edge = edges.reduce((a, b) => Math.hypot(a.x, a.y) >= Math.hypot(b.x, b.y) ? a : b);
  const angle = -Math.atan2(edge.y, edge.x);
  const rotated = rings.map(ring => ring.map(([x, y]) => ({
    x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle),
  })));
  const extent = bounds(rotated[0]);
  const scale = Math.min(880 / extent.width, 500 / extent.height);
  const local = rotated.map(ring => ring.map(p => ({ x: (p.x - extent.x) * scale, y: (p.y - extent.y) * scale })));
  const box = bounds(local[0]);
  const holes = local.slice(1);
  const edgesOfRings = local.flatMap(ring => ring.slice(1).map((b, i) => ({ a: ring[i], b })));
  const samples: Sample[] = [];
  for (let x = box.width / 240; x < box.width; x += box.width / 120) {
    for (let y = box.height / 180; y < box.height; y += box.height / 90) {
      const point = { x, y };
      if (!contains(local[0], point) || holes.some(hole => contains(hole, point))) continue;
      const clearance = edgesOfRings.reduce((distance, edge) => Math.min(distance, edgeDistance(point, edge.a, edge.b)), Infinity);
      samples.push({ ...point, clearance });
    }
  }
  const outline = local.map(ring => "M" + ring.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("L") + "Z").join("");
  return { outline, cells: partition(samples, box, count), box };
}
