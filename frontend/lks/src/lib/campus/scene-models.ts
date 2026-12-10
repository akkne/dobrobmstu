import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Polygon } from "polygon-clipping";
import district from "./district.json";
import trees from "./trees.json";
import { type FloorModel, type RoomModel } from "./floor-model";

export interface SceneLabel {
  id: string;
  anchor: T.Vector3;
}
export interface Model {
  group: T.Group;
  labels: SceneLabel[];
  setDetail?: (metresPerPixel: number) => void;
}

function solid(rings: number[][][], depth: number, base = 0): T.BufferGeometry {
  const paths = rings.map((ring) => ring.map(([x, z]) => new T.Vector2(x, -z)));
  const shape = new T.Shape(paths[0]);
  shape.holes = paths.slice(1).map((points) => new T.Path(points));
  const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, base, 0);
  return g;
}

function box(x: number, y: number, z: number, w: number, h: number, d: number) {
  const g = new T.BoxGeometry(w, h, d).toNonIndexed();
  return g.translate(x, y, z);
}

function mesh(geometries: T.BufferGeometry[], color: string, id = "") {
  const geometry = mergeGeometries(geometries)!;
  for (const g of geometries) g.dispose();
  const m = new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
  m.userData.id = id;
  return m;
}

// Keep fine geometry out of both the initial build and distant frames.
function detailLayer(parent: T.Group, threshold: number, build: (group: T.Group) => void) {
  let detail: T.Group | undefined;
  return (metresPerPixel: number) => {
    if (!detail && metresPerPixel < threshold) {
      detail = new T.Group();
      build(detail);
      parent.add(detail);
    }
    if (detail) detail.visible = metresPerPixel < threshold * (detail.visible ? 1.2 : 1);
  };
}

export function cityModel(allowed?: readonly string[]): Model {
  const group = new T.Group(),
    labels: SceneLabel[] = [];
  const surroundings: T.BufferGeometry[] = [];
  for (const block of district.buildings) {
    const shapes = (block.parts ?? [block]).map((part) => solid(part.rings, Math.max(1, part.height)));
    if (!block.code || (allowed && !allowed.includes(block.code))) {
      surroundings.push(...shapes);
      continue;
    }
    const model = mesh(shapes, "#5998ed", block.code);
    group.add(model);
    const center = new T.Box3().setFromObject(model).getCenter(new T.Vector3());
    center.y = Math.max(...(block.parts ?? [block]).map((p) => p.height)) + 4;
    labels.push({ id: block.code, anchor: center });
  }
  group.add(mesh(surroundings, "#929aa6"));
  const terrain = (polygons: number[][][], color: string, height: number, order: number) => {
    const surface = mesh(
      polygons.map((ring) => solid([ring], 0.08, height)),
      color,
    );
    surface.renderOrder = order;
    group.add(surface);
  };
  terrain(district.green, "#a1aaa5", -0.9, -6);
  terrain(district.river, "#8595a3", -0.72, -5);
  const surfaces: number[] = [],
    pavements: number[] = [],
    markings: number[] = [];
  for (const road of district.roads)
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1],
        [u, v] = road.points[i];
      const length = Math.hypot(u - x, v - z);
      if (!length) continue;
      const strip = (target: number[], width: number, height: number) => {
        const dx = (-(v - z) * width) / (2 * length),
          dz = ((u - x) * width) / (2 * length);
        target.push(
          x + dx,
          height,
          z + dz,
          u + dx,
          height,
          v + dz,
          x - dx,
          height,
          z - dz,
          u + dx,
          height,
          v + dz,
          u - dx,
          height,
          v - dz,
          x - dx,
          height,
          z - dz,
        );
      };
      strip(surfaces, road.width, -0.19);
      if (road.width >= 7) strip(pavements, road.width + 3, -0.36);
      if (road.width >= 11) strip(markings, 0.4, -0.08);
    }
  const roadLayer = (positions: number[], color: string, order: number) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const layer = new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
    layer.renderOrder = order;
    group.add(layer);
  };
  roadLayer(pavements, "#d4d7db", -4);
  roadLayer(surfaces, "#a1a7b0", -3);
  roadLayer(markings, "#e7e9ed", -2);
  const crowns: T.BufferGeometry[] = [],
    trunks: T.BufferGeometry[] = [];
  for (const [x, z] of trees) {
    const r = 2.2 + (Math.abs(x + z) % 4) * 0.3;
    trunks.push(box(x, 1.3, z, 0.5, 2.7, 0.5));
    crowns.push(new T.IcosahedronGeometry(r, 0).scale(1, 1.2, 1).translate(x, r + 1.6, z));
  }
  group.add(mesh(trunks, "#999c9b"), mesh(crowns, "#96a39d"));
  const ground = new T.Mesh(
    new T.PlaneGeometry(12000, 12000),
    new T.MeshLambertMaterial({ color: "#c8cdd3" }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.3;
  ground.renderOrder = -7;
  group.add(ground);

  // The Baumanskaya station node in the district's local metre coordinates.
  const metro = new T.Group();
  metro.position.set(34, 0, 218);
  metro.add(
    mesh(
      [
        box(0, 1.3, 0, 37, 2.6, 22),
        box(0, 11, -4, 34, 2, 16),
        box(-14, 6, -3, 2, 10, 2),
        box(14, 6, -3, 2, 10, 2),
        box(-14, 6, -10, 2, 10, 2),
        box(14, 6, -10, 2, 10, 2),
      ],
      "#656e7a",
    ),
  );
  group.add(metro);
  labels.push({ id: "metro", anchor: new T.Vector3(34, 18, 218) });
  const setDetail = detailLayer(group, 0.8, (group) => {
    for (const block of district.buildings) {
      if (!block.code || (allowed && !allowed.includes(block.code))) continue;
      const trim: T.BufferGeometry[] = [];
      for (const part of block.parts ?? [block]) {
        const ring = part.rings[0];
        if (part.height < 4) continue;
        for (let i = 1; i < ring.length; i++) {
          const [x, z] = ring[i - 1],
            [u, v] = ring[i];
          const length = Math.hypot(u - x, v - z);
          if (length < 3) continue;
          const angle = -Math.atan2(v - z, u - x);
          trim.push(
            box(0, 0, 0, length, 0.65, 0.42)
              .rotateY(angle)
              .translate((x + u) / 2, part.height, (z + v) / 2),
          );
          if (length < 12) continue;
          for (let level = 3; level < part.height - 1; level += 5) {
            const panes = Math.floor(length / 9);
            for (let pane = 0; pane < panes; pane++) {
              const t = (pane + 0.5) / panes;
              trim.push(
                box(0, 0, 0, (length / panes) * 0.74, 0.85, 0.25)
                  .rotateY(angle)
                  .translate(x + (u - x) * t, level, z + (v - z) * t),
              );
            }
          }
        }
      }
      if (trim.length) group.add(mesh(trim, "#88a6cc", block.code));
    }
  });
  return { group, labels, setDetail };
}

function walls(room: RoomModel, h: number, base: number): T.BufferGeometry[] {
  const result: T.BufferGeometry[] = [];
  for (const polygon of room.geometry)
    for (const [ring, vertices] of polygon.entries()) {
      for (let edge = 1; edge < vertices.length; edge++) {
        const [x, z] = vertices[edge - 1],
          [u, v] = vertices[edge];
        const length = Math.hypot(u - x, v - z);
        if (length < 0.04) continue;
        const segment = (start: number, end: number) => {
          if (end - start < 0.02) return;
          const t = (start + end) / (2 * length);
          const g = box(0, h / 2, 0, end - start, h, 0.17);
          g.rotateY(-Math.atan2(v - z, u - x)).translate(x + (u - x) * t, base, z + (v - z) * t);
          result.push(g);
        };
        if (room.door?.ring === ring && room.door.edge === edge) {
          const at = length * room.door.at;
          segment(0, at - 0.68);
          segment(at + 0.68, length);
        } else segment(0, length);
      }
    }
  return result;
}

function pitchMarkings(pitch: Polygon, base: number) {
  const [a, b, c, d] = pitch[0];
  const geometry: T.BufferGeometry[] = [];
  const stripe = (x: number, z: number, u: number, v: number) => {
    const g = box(0, 0.01, 0, Math.hypot(u - x, v - z), 0.02, 0.32);
    geometry.push(g.rotateY(-Math.atan2(v - z, u - x)).translate((x + u) / 2, base, (z + v) / 2));
  };
  for (let i = 1; i < pitch[0].length; i++) stripe(...pitch[0][i - 1], ...pitch[0][i]);
  stripe((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
  const cx = (a[0] + c[0]) / 2,
    cz = (a[1] + c[1]) / 2,
    r = Math.hypot(b[0] - c[0], b[1] - c[1]) * 0.16;
  for (let i = 0; i < 32; i++) {
    const t = (i * Math.PI) / 16,
      u = ((i + 1) * Math.PI) / 16;
    stripe(cx + r * Math.cos(t), cz + r * Math.sin(t), cx + r * Math.cos(u), cz + r * Math.sin(u));
  }
  return mesh(geometry, "#f0f2f4");
}

function insideRoom(room: RoomModel, x: number, z: number) {
  return room.geometry.some((polygon) => {
    let inside = false;
    for (const ring of polygon)
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1], ring[i]];
        if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0])
          inside = !inside;
      }
    return inside;
  });
}

function furniture(room: RoomModel, base: number, kind: FloorModel["furnishing"]) {
  const desks: T.BufferGeometry[] = [];
  const [cx, cz] = room.center;
  if (kind !== "classroom") {
    for (const offset of [-1.65, 1.65]) {
      const x = cx + offset;
      if (![-0.58, 0.58].every((s) => [-1.2, 1.2].every((t) => insideRoom(room, x + s, cz + t)))) continue;
      if (kind === "bedroom") {
        desks.push(box(x, base + 0.32, cz, 1.05, 0.5, 2.1), box(x, base + 0.62, cz - 0.68, 0.75, 0.15, 0.4));
      } else {
        desks.push(box(x, base + 0.5, cz, 0.55, 0.18, 2.3), box(x, base + 0.24, cz, 0.36, 0.38, 1.6));
      }
    }
    return desks;
  }
  for (const dx of [-2.4, 0, 2.4])
    for (const dz of [-1.6, 1.1]) {
      const x = cx + dx,
        z = cz + dz;
      if (![-0.9, 0.9].every((s) => [-0.65, 1.1].every((t) => insideRoom(room, x + s, z + t)))) continue;
      desks.push(
        box(x, base + 0.82, z, 1.55, 0.14, 0.72),
        box(x, base + 0.5, z, 0.82, 0.52, 0.33),
        box(x, base + 0.5, z + 0.76, 0.52, 0.14, 0.56),
        box(x, base + 0.71, z + 0.99, 0.52, 0.45, 0.1),
      );
    }
  return desks;
}

export function interiorModel(floor: FloorModel): Model {
  const group = new T.Group(),
    labels: SceneLabel[] = [];
  const base = floor.elevation;
  group.add(
    mesh(
      floor.shell.map((p) => solid(p, 1, base - 1)),
      "#959ba3",
    ),
  );
  if (floor.pitch) {
    group.add(mesh([solid(floor.pitch, 0.1, base)], "#9caea8"), pitchMarkings(floor.pitch, base + 0.12));
  }
  for (const room of floor.rooms) {
    const wallHeight = Math.min(1.55, Math.max(0.85, room.span * 0.1));
    const surfaces = room.geometry.map((p) => solid(p, 0.26, base + 0.02));
    const slab = mesh(surfaces, "#adcefb", room.id);
    group.add(slab);
    const sides = walls(room, wallHeight, base + 0.26);
    if (sides.length) group.add(mesh(sides, "#4f91e2", room.id));
    labels.push({
      id: room.id,
      anchor: new T.Vector3(room.center[0], base + wallHeight + 0.7, room.center[1]),
    });
  }
  const setDetail = detailLayer(group, 0.5, (layer) => {
    const fittings = floor.rooms.flatMap((room) => furniture(room, base + 0.3, floor.furnishing));
    if (fittings.length) layer.add(mesh(fittings, "#818996"));
  });
  return { group, labels, setDetail };
}

export function disposeModel(group: T.Object3D) {
  group.traverse((object) => {
    if (object instanceof T.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const m of materials) m.dispose();
    }
  });
}
