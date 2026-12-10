"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Minus, Plus, Scan, SquareStack, View } from "lucide-react";
import type { AtlasCamera, SceneView } from "@/lib/campus/atlas-camera";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import "./atlas.css";

interface Props {
  lang: Language;
  view: SceneView;
  levels?: string[];
  allowed?: string[];
  onSelect: (id: string) => void;
  onFloor?: (floor: string) => void;
  onBack?: () => void;
}

export function OrbitMap({ lang, view, levels, allowed, onSelect, onFloor, onBack }: Props) {
  const host = useRef<HTMLDivElement>(null),
    layer = useRef<HTMLDivElement>(null),
    veil = useRef<HTMLDivElement>(null);
  const camera = useRef<AtlasCamera | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const filter = allowed?.join("/");
  const select = useEffectEvent((id: string) => {
    if (!view.code || view.model) onSelect(id);
  });
  const syncView = useEffectEvent(() => camera.current?.setView(view, lang));
  useEffect(() => {
    let disposed = false;
    const viewport = host.current!;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void (async () => {
        const { AtlasCamera } = await import("@/lib/campus/atlas-camera");
        if (disposed) return;
        const renderer = await AtlasCamera.rendererForMap();
        if (disposed) {
          if ("dispose" in renderer) renderer.dispose();
          return;
        }
        camera.current = new AtlasCamera(
          viewport,
          layer.current!,
          veil.current!,
          (id) => select(id),
          renderer,
          filter?.split("/"),
        );
        syncView();
      })().catch(() => {
        if (!disposed) setFailed(true);
      });
    });
    observer.observe(viewport);
    return () => {
      disposed = true;
      observer.disconnect();
      camera.current?.dispose();
      camera.current = null;
    };
  }, [filter, attempt]);
  useEffect(() => {
    syncView();
  }, [view, lang]);
  const controls = [
    ["left", ChevronLeft, "Повернуть влево", "Rotate left"],
    ["right", ChevronRight, "Повернуть вправо", "Rotate right"],
    ["in", Plus, "Приблизить", "Zoom in"],
    ["out", Minus, "Отдалить", "Zoom out"],
    ["top", View, "Вид сверху", "Top view"],
    ["reset", Scan, "Весь план", "Fit view"],
  ] as const;
  return (
    <div className="atlas-stage">
      <div ref={host} className="atlas-viewport" />
      <div
        ref={layer}
        className="atlas-labels"
        role="group"
        aria-label={
          view.code
            ? tr(lang, "3D-план этажа", "3D floor plan")
            : tr(lang, "Карта корпусов Москвы", "Moscow campus map")
        }
      />
      {failed && (
        <button
          className="atlas-return"
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          {tr(lang, "Повторить загрузку карты", "Retry loading map")}
        </button>
      )}
      <div ref={veil} className="atlas-veil" />
      {onBack && view.code && (
        <button type="button" className="atlas-return" onClick={onBack}>
          <ArrowLeft size={16} />
          {tr(lang, "К карте кампуса", "Back to campus map")}
        </button>
      )}
      {levels && levels.length > 0 && (
        <nav className="atlas-floors" aria-label={tr(lang, "Этажи", "Floors")}>
          <SquareStack size={16} aria-hidden="true" />
          {levels.map((floor) => (
            <button
              type="button"
              key={floor}
              aria-label={tr(lang, `Этаж ${floor}`, `Floor ${floor}`)}
              aria-pressed={floor === view.floor}
              onClick={() => onFloor?.(floor)}
            >
              {floor}
            </button>
          ))}
        </nav>
      )}
      <div
        className="atlas-tools"
        role="group"
        aria-label={tr(lang, "Управление камерой", "Camera controls")}
      >
        {controls.map(([action, Icon, ru, en]) => (
          <button
            type="button"
            key={action}
            aria-label={tr(lang, ru, en)}
            title={tr(lang, ru, en)}
            onClick={() => camera.current?.action(action)}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
      {!view.code && (
        <a className="atlas-credit" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap
        </a>
      )}
    </div>
  );
}
