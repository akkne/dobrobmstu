"use client";

import type { KeyboardEvent } from "react";
import type { RoutingMap, RoutingPath, RoutingPlace } from "@/lib/api/routing";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

interface Props {
  map: RoutingMap;
  path?: RoutingPath;
  segmentIndex?: number | null;
  buildingId: string;
  placeId?: string;
  lang: Language;
  onBuilding: (id: string) => void;
  onPlace: (place: RoutingPlace) => void;
}

type Feature = RoutingMap["features"][number];

function drawing(feature: Feature, radius: number) {
  const shape = feature.geometry;
  if (shape.type === "point") return <circle cx={shape.coordinates[0]} cy={shape.coordinates[1]} r={radius} />;
  if (shape.type === "line") return <polyline fill="none" points={shape.coordinates.map((point) => point.join(",")).join(" ")} />;

  const path = shape.coordinates.map((ring) => `M${ring.map((point) => point.join(",")).join("L")}Z`).join("");
  return <path d={path} fillRule="evenodd" />;
}

export function RoutingMapView({ map, path, segmentIndex, buildingId, placeId, lang, onBuilding, onPlace }: Props) {
  const radius = Math.max(map.width, map.height) / 55;
  const layer = (feature: Feature) => {
    const place = feature.place;
    const targetBuilding = feature.buildingId;
    if (place) return () => onPlace(place);
    if (targetBuilding) return () => onBuilding(targetBuilding);
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-[20px] border border-hairline bg-inset">
      {map.quality === "schematic" && (
        <p className="px-3 pt-3 text-xs text-ink-secondary">{tr(lang, "Схема без масштаба", "Schematic map")}</p>
      )}
      <svg
        role="group"
        aria-label={map.kind === "campus" ? tr(lang, "Карта кампуса", "Campus map") : tr(lang, "План этажа", "Floor plan")}
        viewBox={`0 0 ${map.width} ${map.height}`}
        className="block h-auto max-h-[630px] min-h-48 w-full p-3"
      >
        {map.features.map((feature) => {
          const choose = layer(feature);
          const selected = feature.buildingId !== null && feature.buildingId === buildingId ||
            feature.place !== null && feature.place.id === placeId;
          const name = feature.place?.name[lang] ?? feature.label?.[lang];
          const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
            if (!choose || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            choose();
          };
          return (
            <g
              key={feature.id}
              role={choose ? "button" : undefined}
              tabIndex={choose ? 0 : undefined}
              aria-label={choose ? name : undefined}
              aria-pressed={choose ? selected : undefined}
              aria-hidden={choose ? undefined : true}
              onClick={choose}
              onKeyDown={choose ? onKeyDown : undefined}
              fill={selected ? "var(--surface-selected)" : "var(--surface-glass-strong)"}
              stroke={selected ? "var(--accent-primary)" : "var(--border-glass-outer)"}
              strokeWidth={radius / 7}
              className={choose ? "cursor-pointer focus-visible:stroke-focus" : undefined}
            >
              {drawing(feature, radius)}
              {feature.label && feature.labelPoint && (
                <text x={feature.labelPoint.x} y={feature.labelPoint.y} textAnchor="middle" dominantBaseline="central"
                  stroke="none" fill="var(--text-primary)" fontSize={radius * 0.88} fontWeight="700">
                  {feature.label[lang]}
                </text>
              )}
            </g>
          );
        })}
        {path?.segments.map((segment, index) => {
          if (segment.kind !== "line" || segment.mapId !== map.id) return null;
          return (
            <polyline key={index} aria-hidden="true" pointerEvents="none"
              points={segment.points.map(({ x, y }) => `${x},${y}`).join(" ")}
              stroke="var(--accent-primary)" strokeWidth={index === segmentIndex ? 5 : 3}
              vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          );
        })}
      </svg>
    </div>
  );
}
