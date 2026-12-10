"use client";

import { useEffect, useState } from "react";
import { DoorOpen, Search } from "lucide-react";
import { findRoutingPlaces, routingError, type RoutingOverview, type RoutingPlace } from "@/lib/api/routing";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

interface Props {
  campus: RoutingOverview;
  lang: Language;
  onPlace: (place: RoutingPlace) => void;
  onRefresh: () => void;
}

export function RoutingSearch({ campus, lang, onPlace, onRefresh }: Props) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [buildingId, setBuilding] = useState("");
  const [floorId, setFloor] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const normalized = query.trim().normalize().toUpperCase();
  useEffect(() => {
    const timer = setTimeout(() => setTerm(normalized), 200);
    return () => clearTimeout(timer);
  }, [normalized]);
  const building = campus.buildings.find((b) => b.id === buildingId);
  const scopeReady = normalized === term && Boolean(term || buildingId);
  const cursor = pages.at(-1);
  const places = useRoutingQuery(
    scopeReady ? JSON.stringify([campus.revisionId, term, buildingId, floorId, cursor]) : null,
    (signal) => findRoutingPlaces(campus, { query: term, buildingId, floorId, cursor }, signal),
  );
  const chooseBuilding = (id: string) => {
    setBuilding(id);
    setFloor("");
    setQuery("");
    setTerm("");
    setPages([]);
  };
  const matches =
    normalized && !buildingId
      ? campus.buildings.filter((b) =>
          [b.code, b.name.ru, b.name.en].some((s) => s.toUpperCase().includes(normalized)),
        )
      : [];
  const entrance = building?.mainEntrance;
  const quickEntrance =
    entrance && !normalized && (!floorId || entrance.floorId === floorId) && !cursor ? entrance : undefined;
  const field =
    "glass-inset min-h-11 w-full min-w-0 rounded-xl px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus";
  return (
    <section className="grid gap-3 rounded-2xl border border-hairline bg-inset p-3">
      <label className="grid gap-1 text-sm font-semibold">
        {tr(lang, "Корпус или аудитория", "Building or room")}
        <span className="relative">
          <Search
            aria-hidden="true"
            size={16}
            className="pointer-events-none absolute left-3 top-3.5 text-ink-muted"
          />
          <input
            type="search"
            value={query}
            maxLength={180}
            placeholder={tr(lang, "Например, 212л", "For example, 212л")}
            className={field + " pl-9"}
            onChange={(e) => {
              setQuery(e.target.value);
              setPages([]);
            }}
          />
        </span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs font-semibold">
          {tr(lang, "Корпус", "Building")}
          <select className={field} value={buildingId} onChange={(e) => chooseBuilding(e.target.value)}>
            <option value="">{tr(lang, "Все корпуса", "All buildings")}</option>
            {campus.buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} · {b.name[lang]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          {tr(lang, "Этаж", "Floor")}
          <select
            className={field}
            value={floorId}
            disabled={!building?.floors.length}
            onChange={(e) => {
              setFloor(e.target.value);
              setPages([]);
            }}
          >
            <option value="">{tr(lang, "Все этажи", "All floors")}</option>
            {building?.floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label[lang]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {matches.map((b) => (
            <button type="button" className="btn-glass-pill" key={b.id} onClick={() => chooseBuilding(b.id)}>
              {b.code} · {b.name[lang]}
            </button>
          ))}
        </div>
      )}
      {quickEntrance && (
        <button
          className="btn-glass-pill justify-self-start"
          type="button"
          onClick={() => onPlace(quickEntrance)}
        >
          <DoorOpen aria-hidden="true" size={16} />
          {quickEntrance.name[lang]}
        </button>
      )}
      {scopeReady && places.status === "loading" && (
        <p role="status" className="text-sm text-ink-muted">
          {tr(lang, "Ищем помещения…", "Finding rooms…")}
        </p>
      )}
      {scopeReady && places.status === "error" && (
        <div role="alert" className="text-sm">
          {routingError(places.error, lang)}{" "}
          <button type="button" className="btn-glass-pill" onClick={onRefresh}>
            {tr(lang, "Обновить", "Reload")}
          </button>
        </div>
      )}
      {scopeReady && places.status === "ready" && (
        <>
          {!places.value.items.length && !quickEntrance && !matches.length && (
            <p role="status" className="text-sm">
              {tr(lang, "Помещения не найдены.", "No rooms found.")}
            </p>
          )}
          <ul className="grid max-h-60 gap-1 overflow-y-auto">
            {places.value.items
              .filter((p) => p.id !== quickEntrance?.id)
              .map((place) => {
                const b = campus.buildings.find((item) => item.id === place.buildingId);
                return (
                  <li key={place.id}>
                    <button
                      className="grid w-full gap-0.5 rounded-lg px-3 py-2 text-left hover:bg-selected focus-visible:outline-focus"
                      type="button"
                      onClick={() => onPlace(place)}
                    >
                      <span className="text-sm font-semibold">
                        {b?.code} · {place.name[lang]}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {b?.floors.find((f) => f.id === place.floorId)?.label[lang]}
                        {!place.canRoute && tr(lang, " · Только на карте", " · Map only")}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
          {(pages.length > 0 || places.value.nextCursor) && (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-glass-pill"
                disabled={!pages.length}
                onClick={() => setPages((p) => p.slice(0, -1))}
              >
                {tr(lang, "Назад", "Previous")}
              </button>
              <button
                type="button"
                className="btn-glass-pill"
                disabled={!places.value.nextCursor}
                onClick={() => {
                  if (places.value.nextCursor) setPages([...pages, places.value.nextCursor]);
                }}
              >
                {tr(lang, "Далее", "Next")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
