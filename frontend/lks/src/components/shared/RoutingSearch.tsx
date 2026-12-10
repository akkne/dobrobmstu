"use client";

import { useState } from "react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { findRoutingPlaces, routingError, type RoutingOverview, type RoutingPlace } from "@/lib/api/routing";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

interface Props {
  campus: RoutingOverview;
  buildingId: string;
  lang: Language;
  onBuilding: (id: string) => void;
  onPlace: (place: RoutingPlace) => void;
  onRefresh: () => void;
}

export function RoutingSearch({ campus, buildingId, lang, onBuilding, onPlace, onRefresh }: Props) {
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState<{ scope: string; cursors: string[] }>();
  const normalized = query.trim().normalize().toUpperCase();
  const scope = normalized ? undefined : buildingId || undefined;
  const searchKey = normalized || scope || "";
  const cursors = pages?.scope === searchKey ? pages.cursors : [];
  const cursor = cursors.at(-1);
  const setCursors = (next: string[]) => setPages({ scope: searchKey, cursors: next });
  const places = useRoutingQuery(JSON.stringify([campus.revisionId, normalized, cursor, scope]), (signal) =>
    findRoutingPlaces(campus, { query: normalized, cursor, buildingId: scope }, signal));
  const buildings = campus.buildings.filter((building) =>
    `${building.code} ${building.name.ru} ${building.name.en}`.normalize().toUpperCase().includes(normalized));

  const chooseBuilding = (id: string) => {
    setCursors([]);
    setQuery("");
    onBuilding(id);
  };
  return (
    <GlassPanel as="aside" className="grid min-w-0 content-start gap-4">
      <label htmlFor="routing-search" className="text-sm font-semibold">{tr(lang, "Корпус или аудитория", "Building or room")}</label>
      <input id="routing-search" type="search" value={query} maxLength={180}
        className="glass-inset min-h-11 w-full rounded-xl px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus"
        onChange={(event) => { setCursors([]); setQuery(event.target.value); }} />
      <label htmlFor="routing-building" className="text-sm font-semibold">{tr(lang, "Корпус", "Building")}</label>
      <select id="routing-building" value={buildingId}
        className="glass-inset min-h-11 w-full rounded-xl px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus"
        onChange={(event) => chooseBuilding(event.target.value)}>
        <option value="">{tr(lang, "Все корпуса", "All buildings")}</option>
        {campus.buildings.map((building) => <option key={building.id} value={building.id}>{building.code} · {building.name[lang]}</option>)}
      </select>
      {normalized && buildings.length > 0 && (
        <ul className="grid gap-1">
          {buildings.map((building) => (
            <li key={building.id} className="min-w-0"><button className="btn-glass-pill w-full min-w-0 max-w-full justify-start text-left" type="button" onClick={() => chooseBuilding(building.id)}>
              <span className="truncate">{building.code} · {building.name[lang]}</span>
            </button></li>
          ))}
        </ul>
      )}
      {places.status === "loading" && <p role="status" className="text-sm text-ink-muted">{tr(lang, "Загружаем помещения…", "Loading rooms…")}</p>}
      {places.status === "error" && (
        <div role="alert" className="grid gap-2 text-sm">
          <p>{routingError(places.error, lang)}</p>
          <button type="button" className="btn-glass-pill" onClick={onRefresh}>{tr(lang, "Обновить", "Reload")}</button>
        </div>
      )}
      {places.status === "ready" && (
        <>
          {places.value.items.length === 0 && <p className="text-sm text-ink-muted">{tr(lang, "Помещения не найдены.", "No rooms found.")}</p>}
          <ul className="grid max-h-60 gap-1 overflow-y-auto">
            {places.value.items.map((place) => {
              const building = campus.buildings.find((item) => item.id === place.buildingId);
              return <li key={place.id} className="min-w-0"><button type="button" className="btn-glass-pill w-full min-w-0 max-w-full justify-start text-left"
                onClick={() => onPlace(place)}><span className="truncate">{building?.code} · {place.name[lang]}</span></button></li>;
            })}
          </ul>
          {(cursors.length > 0 || places.value.nextCursor) && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-glass-pill" disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
                {tr(lang, "Назад", "Previous")}
              </button>
              <button type="button" className="btn-glass-pill" disabled={!places.value.nextCursor}
                onClick={() => { if (places.value.nextCursor) setCursors([...cursors, places.value.nextCursor]); }}>
                {tr(lang, "Далее", "Next")}
              </button>
            </div>
          )}
        </>
      )}
    </GlassPanel>
  );
}
