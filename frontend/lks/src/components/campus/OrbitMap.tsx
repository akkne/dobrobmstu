"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Minus, Plus, Scan, SquareStack, View } from "lucide-react";
import { AtlasCamera, type SceneView } from "@/lib/campus/atlas-camera";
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
  const callback = useRef(onSelect);
  useEffect(() => {
    callback.current = onSelect;
  }, [onSelect]);
  const filter = allowed?.join("/");
  useEffect(() => {
    const instance = new AtlasCamera(
      host.current!,
      layer.current!,
      veil.current!,
      (id) => callback.current(id),
      filter?.split("/"),
    );
    camera.current = instance;
    return () => {
      instance.dispose();
      camera.current = null;
    };
  }, [filter]);
  useEffect(() => {
    camera.current?.setView(view, lang);
  }, [view, lang, filter]);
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
