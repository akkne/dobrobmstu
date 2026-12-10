import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { cityModel, disposeModel, interiorModel, type Model } from "./scene-models";
import type { FloorModel } from "./floor-model";
import type { Language } from "@/lib/schemas/portal";
import { buildings, gukPlans } from "./atlas";

export interface SceneView {
  code: string;
  floor: string;
  room: string;
  model?: FloorModel;
  focus?: number;
}

export type CameraAction = "in" | "out" | "left" | "right" | "top" | "reset";
type Pose = { target: T.Vector3; radius: number; pitch: number; heading: number };
const mix = T.MathUtils.lerp;

export class AtlasCamera {
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(42, 1, 0.15, 22000);
  private renderer: T.WebGLRenderer | SVGRenderer;
  private controls: OrbitControls;
  private observer: ResizeObserver;
  private city: Model;
  private interior?: Model;
  private active: Model;
  private view: SceneView = { code: "", floor: "", room: "" };
  private lang: Language = "ru";
  private labels: HTMLElement[] = [];
  private fly?: {
    start: number;
    from: Pose;
    to: Pose;
    duration: number;
    swap?: () => void;
    crossing: boolean;
  };
  private frame = 0;
  private pointer?: { x: number; y: number; id: number };
  private multiTouch = false;
  private pointers = new Set<number>();
  private ray = new T.Raycaster();
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private displayedKey = "";
  private dirty = true;

  static async rendererForMap() {
    try {
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      return renderer;
    } catch {
      const { SVGRenderer } = await import("three/addons/renderers/SVGRenderer.js");
      return new SVGRenderer();
    }
  }

  constructor(
    private host: HTMLDivElement,
    private layer: HTMLDivElement,
    private veil: HTMLDivElement,
    private choose: (id: string) => void,
    renderer: T.WebGLRenderer | SVGRenderer,
    allowed?: readonly string[],
  ) {
    this.renderer = renderer;
    const surface = this.renderer.domElement;
    surface.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    surface.setAttribute("aria-hidden", "true");
    host.appendChild(surface);
    this.scene.background = new T.Color("#e7e9ed");
    const webgl = renderer instanceof T.WebGLRenderer;
    this.scene.add(webgl ? new T.HemisphereLight(0xffffff, 0xb6bbc7, 1.8) : new T.AmbientLight(0x9299a2));

    const key = new T.DirectionalLight(0xffffff, webgl ? 1.65 : 0.95);
    key.position.set(-500, 850, 410);
    this.scene.add(key);
    this.city = cityModel(allowed);
    this.active = this.city;
    this.scene.add(this.city.group);
    this.controls = new OrbitControls(this.camera, surface);
    this.controls.enableDamping = false;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 6200;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 1.05;
    this.controls.addEventListener("change", this.invalidate);
    this.controls.addEventListener("start", this.interrupt);
    host.addEventListener("pointerdown", this.down, true);
    host.addEventListener("pointerup", this.up, true);
    host.addEventListener("pointercancel", this.cancel, true);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
    this.pose(this.destination());
    this.makeLabels();
    this.invalidate();
  }

  private resize = () => {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    const previous = this.camera.aspect;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (previous !== this.camera.aspect && !this.view.room) this.pose(this.destination());
    this.invalidate();
  };
  private pose(p: Pose) {
    this.controls.target.copy(p.target);
    this.camera.position.setFromSpherical(new T.Spherical(p.radius, p.pitch, p.heading)).add(p.target);
    this.controls.update();
  }
  private current(): Pose {
    const s = new T.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    return { target: this.controls.target.clone(), radius: s.radius, pitch: s.phi, heading: s.theta };
  }
  private destination(): Pose {
    const { model, room, floor } = this.view;
    const selected = model?.rooms.find((r) => r.id === room);
    const anchor = selected?.center ?? model?.center;
    const cityPoints = this.city.labels.map((label) => label.anchor);
    const target = anchor
      ? new T.Vector3(anchor[0], model!.elevation, anchor[1])
      : new T.Box3().setFromPoints(cityPoints).getCenter(new T.Vector3());
    const pitch = selected ? 0.73 : model ? 0.56 : 0.62;
    const heading = model ? -0.14 + Number(floor) * 0.035 : 0.5;
    const offset = new T.Vector3().setFromSpherical(new T.Spherical(1, pitch, heading));
    const right = new T.Vector3(Math.cos(heading), 0, -Math.sin(heading));
    const up = new T.Vector3().crossVectors(offset, right);
    const points = model
      ? (selected?.geometry ?? model.shell).flatMap((p) =>
          p[0].map(([x, z]) => new T.Vector3(x, model.elevation + 1.5, z)),
        )
      : cityPoints;
    const slope = Math.tan(T.MathUtils.degToRad(this.camera.fov / 2));
    const padding = model ? 1.28 : 1.24;
    const radius = points.reduce(
      (distance, point) => {
        const delta = point.clone().sub(target);
        const screenSpan = Math.max(Math.abs(delta.dot(up)), Math.abs(delta.dot(right)) / this.camera.aspect);
        return Math.max(distance, delta.dot(offset) + (padding * screenSpan) / slope);
      },
      selected ? 12 : 28,
    );
    return { target, radius, pitch, heading };
  }
  private interrupt = () => {
    if (this.fly?.swap) this.fly.swap();
    this.fly = undefined;
    this.layer.inert = false;
    this.veil.style.opacity = "0";
    this.invalidate();
  };
  private animate(to: Pose, swap?: () => void) {
    const from = this.current();
    to.heading =
      from.heading + Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading));
    this.layer.inert = !!swap;
    this.fly = { from, to, swap, crossing: !!swap, start: performance.now(), duration: swap ? 1080 : 650 };
    if (this.reduced.matches) {
      swap?.();
      this.layer.inert = false;
      this.fly = undefined;
      this.pose(to);
      this.veil.style.opacity = "0";
    }
    this.invalidate();
  }
  setView(view: SceneView, lang: Language) {
    if (view.code && !view.model) return;
    const changed =
      this.view.code !== view.code ||
      this.view.floor !== view.floor ||
      this.view.room !== view.room ||
      this.view.focus !== view.focus;
    const languageChanged = lang !== this.lang;
    this.lang = lang;
    this.view = view;
    if (languageChanged) this.makeLabels();
    if (!changed) return;
    const key = view.code ? view.code + "/" + view.floor : "";
    const swap = () => {
      if (this.interior) {
        this.scene.remove(this.interior.group);
        disposeModel(this.interior.group);
        this.interior = undefined;
      }
      this.city.group.visible = !view.model;
      if (view.model) {
        this.interior = interiorModel(view.model);
        this.scene.add(this.interior.group);
      }
      this.active = this.interior ?? this.city;
      this.displayedKey = key;
      this.makeLabels();
    };
    this.animate(this.destination(), key !== this.displayedKey ? swap : undefined);
    this.updateSelection();
  }
  action(action: CameraAction) {
    this.interrupt();
    const p = this.current();
    if (action === "reset") {
      this.animate(this.destination());
      return;
    }
    if (action === "left" || action === "right") p.heading += ((action === "left" ? -1 : 1) * Math.PI) / 6;
    if (action === "in" || action === "out")
      p.radius = T.MathUtils.clamp(p.radius * (action === "in" ? 0.66 : 1.52), 3, 6200);
    if (action === "top") p.pitch = p.pitch < 0.1 ? 0.63 : 0.012;
    this.animate(p);
  }
  private updateSelection() {
    if (this.interior)
      for (const child of this.interior.group.children) {
        if (child instanceof T.Mesh && child.userData.id) {
          const material = child.material as T.MeshLambertMaterial;
          if (!material.userData.base) material.userData.base = material.color.clone();
          material.color.copy(material.userData.base);
          if (child.userData.id === this.view.room) material.color.lerp(new T.Color("#246bcd"), 0.52);
        }
      }
    for (const button of this.labels) {
      if (button.tagName === "BUTTON")
        button.setAttribute("aria-pressed", String(this.view.room === button.dataset.key));
    }
  }
  private makeLabels() {
    this.layer.replaceChildren();
    this.labels = this.active.labels.map(({ id }) => {
      const city = this.active === this.city;
      const station = city && id === "metro";
      const el = document.createElement(station ? "span" : "button");
      el.className = station ? "atlas-station" : "atlas-pin";
      el.dataset.key = id;
      if (station) {
        el.textContent = "М";
        el.setAttribute("role", "img");
        el.setAttribute("aria-label", this.lang === "ru" ? "Метро Бауманская" : "Baumanskaya metro");
        el.title = this.lang === "ru" ? "Бауманская" : "Baumanskaya";
      } else {
        const name = city ? buildings.find((b) => b.code === id)?.[this.lang] : undefined;
        el.textContent = id;
        el.setAttribute(
          "aria-label",
          city ? `${id} · ${name}` : `${this.lang === "ru" ? "Кабинет" : "Room"} ${id}`,
        );
        el.setAttribute("type", "button");
        el.onclick = () => this.choose(id);
      }
      this.layer.appendChild(el);
      return el;
    });
    this.updateSelection();
    this.invalidate();
  }
  private invalidate = () => {
    this.dirty = true;
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  };
  private draw = (now: number) => {
    const f = this.fly;
    if (f) {
      const t = Math.min(1, (now - f.start) / f.duration);
      const e = t * t * (3 - 2 * t);
      if (t >= 0.5 && f.swap) {
        f.swap();
        f.swap = undefined;
        this.layer.inert = false;
      }
      const arc = Math.sin(t * Math.PI);
      const radius =
        Math.exp(mix(Math.log(f.from.radius), Math.log(f.to.radius), e)) *
        (1 + (f.crossing ? 0.22 : 0.03) * arc);
      this.pose({
        target: f.from.target.clone().lerp(f.to.target, e),
        radius,
        pitch: mix(f.from.pitch, f.to.pitch, e) - (f.crossing ? 0.17 : 0) * arc,
        heading: mix(f.from.heading, f.to.heading, e) + (f.crossing ? 0.18 : 0) * arc,
      });
      this.veil.style.opacity = String(f.crossing ? Math.max(0, 1 - Math.abs(t - 0.5) * 5) : 0);
      if (t === 1) this.fly = undefined;
    }
    if (this.dirty || f) {
      this.dirty = false;
      const distance = this.camera.position.distanceTo(this.controls.target);
      // A city overview needs metres of near clearance; a room needs centimetres.
      // Moving the near plane with scale keeps adjacent road and floor surfaces distinguishable.
      const near = Math.max(0.08, distance / 80);
      if (this.camera.near !== near) {
        this.camera.near = near;
        this.camera.far = distance + 12000;
        this.camera.updateProjectionMatrix();
      }
      this.active.setDetail?.(
        (2 * distance * Math.tan(T.MathUtils.degToRad(this.camera.fov / 2))) /
          Math.max(1, this.host.clientHeight),
      );
      this.renderer.render(this.scene, this.camera);
      const point = new T.Vector3(),
        w = this.host.clientWidth,
        h = this.host.clientHeight;
      const occupied: { x: number; y: number; width: number }[] = [];
      const interior = this.active !== this.city;
      const published = this.view.code === "A1" ? gukPlans[this.view.floor]?.rooms : undefined;
      const labelOffsets = [0];
      for (let d = 22; d < h; d += 22) labelOffsets.push(-d, d);
      // Source-plan rooms come first in the model. Reserve space for their labels,
      // then fill the remaining screen space with the other room numbers.
      this.active.labels.forEach(({ anchor, id }, i) => {
        point.copy(anchor).project(this.camera);
        const el = this.labels[i];
        if (!el) return;
        const x = ((point.x + 1) * w) / 2;
        let y = ((1 - point.y) * h) / 2;
        let visible = Math.abs(point.x) <= 1.03 && Math.abs(point.y) <= 1.03 && Math.abs(point.z) <= 1;
        if (visible && interior) {
          const width = 10 + id.length * 7;
          const preferred = published?.some(([n]) => n === id) || id === this.view.room;
          const offsets = preferred ? labelOffsets : [0];
          const offset = offsets.find(
            (d) =>
              y + d >= 18 &&
              y + d < h - 8 &&
              occupied.every(
                (p) => Math.abs(p.y - y - d) > 19 || Math.abs(p.x - x) > (width + p.width) / 2 + 1,
              ),
          );
          if (offset === undefined) visible = false;
          else {
            occupied.push({ x, y: y + offset, width });
            el.style.setProperty("--atlas-leader", Math.abs(offset) + "px");
            el.dataset.leader = offset > 0 ? "up" : "down";
            y += offset;
          }
        }
        el.style.visibility = visible ? "visible" : "hidden";
        el.style.left = x + "px";
        el.style.top = y + "px";
      });
    }
    this.frame = this.fly ? requestAnimationFrame(this.draw) : 0;
  };
  private down = (e: PointerEvent) => {
    this.pointers.add(e.pointerId);
    if (this.pointers.size > 1) this.multiTouch = true;
    this.pointer = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.pointer = undefined;
    if (!this.pointers.size) this.multiTouch = false;
  };
  private up = (e: PointerEvent) => {
    const tap =
      !this.multiTouch &&
      this.pointer?.id === e.pointerId &&
      e.button === 0 &&
      Math.hypot(e.clientX - this.pointer.x, e.clientY - this.pointer.y) < 5;
    this.cancel(e);
    if (!tap || this.fly?.swap) return;
    const b = this.host.getBoundingClientRect();
    this.ray.setFromCamera(
      new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2),
      this.camera,
    );
    const hits = this.ray.intersectObject(this.active.group, true);
    const hit = this.active === this.city ? hits[0] : hits.find((entry) => entry.object.userData.id);
    if (hit?.object.userData.id) this.choose(hit.object.userData.id);
  };
  dispose() {
    this.observer.disconnect();
    this.controls.dispose();
    this.host.removeEventListener("pointerdown", this.down, true);
    this.host.removeEventListener("pointerup", this.up, true);
    this.host.removeEventListener("pointercancel", this.cancel, true);
    cancelAnimationFrame(this.frame);
    disposeModel(this.scene);
    if (this.renderer instanceof T.WebGLRenderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
    this.renderer.domElement.remove();
    this.layer.replaceChildren();
  }
}
