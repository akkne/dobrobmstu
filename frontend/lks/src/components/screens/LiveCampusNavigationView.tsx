"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Map as MapIcon } from "lucide-react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { RoutingDirections, type Directions } from "@/components/shared/RoutingDirections";
import { DistrictMap } from "@/components/campus/DistrictMap";
import { RoutingMapView } from "@/components/shared/RoutingMapView";
import { RoutingSearch } from "@/components/shared/RoutingSearch";
import {
  getRoutingCampus,
  getRoutingCampuses,
  getRoutingMap,
  getRoutingPath,
  routingError,
  type RoutingOverview,
  type RoutingPlace,
} from "@/lib/api/routing";
import { useRoutingQuery } from "@/lib/api/useRoutingQuery";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export function LiveCampusNavigationView({ lang, checking }: { lang: Language; checking: boolean }) {
  const [campusId, setCampusId] = useState("");
  const [reload, setReload] = useState(0);
  const campuses = useRoutingQuery(checking ? null : String(reload), getRoutingCampuses);
  const available = campuses.status === "ready" ? campuses.value : [];
  const selected = available.find((item) => item.id === campusId) ?? available[0];
  const refresh = () => setReload((value) => value + 1);

  return (
    <div className="grid gap-4">
      <PageHeader
        title={tr(lang, "Навигация по кампусу", "Campus navigation")}
        actions={
          <Link href="/rooms" className="btn-glass-pill">
            {tr(lang, "Аудитории", "Rooms")}
          </Link>
        }
      />
      {campuses.status === "loading" && (
        <GlassPanel>
          <p role="status">{tr(lang, "Загружаем кампусы…", "Loading campuses…")}</p>
        </GlassPanel>
      )}
      {campuses.status === "error" && <RoutingAlert error={campuses.error} lang={lang} onRefresh={refresh} />}
      {campuses.status === "ready" && !selected && (
        <GlassPanel>
          <p role="status">
            {tr(lang, "Карты кампусов пока не опубликованы.", "Campus maps have not been published yet.")}
          </p>
        </GlassPanel>
      )}
      {selected && (
        <>
          {available.length > 1 && (
            <label className="flex flex-wrap items-center gap-2 text-sm font-semibold min-w-0">
              {tr(lang, "Кампус", "Campus")}
              <select
                className="glass-inset min-h-11 max-w-full min-w-0 rounded-xl px-3 focus-visible:outline-2 focus-visible:outline-focus"
                value={selected.id}
                onChange={(event) => setCampusId(event.target.value)}
              >
                {available.map((campus) => (
                  <option key={campus.id} value={campus.id}>
                    {campus.name[lang]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <CampusLoader key={`${selected.id}/${reload}`} id={selected.id} lang={lang} onRefresh={refresh} />
        </>
      )}
    </div>
  );
}

function CampusLoader({ id, lang, onRefresh }: { id: string; lang: Language; onRefresh: () => void }) {
  const campus = useRoutingQuery(id, (signal) => getRoutingCampus(id, signal));
  if (campus.status === "loading")
    return (
      <GlassPanel>
        <p role="status">{tr(lang, "Загружаем карту кампуса…", "Loading the campus map…")}</p>
      </GlassPanel>
    );
  if (campus.status === "error")
    return <RoutingAlert error={campus.error} lang={lang} onRefresh={onRefresh} />;
  return (
    <CampusWorkspace key={campus.value.revisionId} campus={campus.value} lang={lang} onRefresh={onRefresh} />
  );
}

function RoutingAlert({ error, lang, onRefresh }: { error: unknown; lang: Language; onRefresh: () => void }) {
  return (
    <GlassPanel className="grid gap-3">
      <p role="alert">{routingError(error, lang)}</p>
      <button className="btn-glass-pill justify-self-start" type="button" onClick={onRefresh}>
        {tr(lang, "Обновить", "Reload")}
      </button>
    </GlassPanel>
  );
}

function CampusWorkspace({
  campus,
  lang,
  onRefresh,
}: {
  campus: RoutingOverview;
  lang: Language;
  onRefresh: () => void;
}) {
  const [buildingId, setBuildingId] = useState("");
  const [floorId, setFloorId] = useState("");
  const [place, setPlace] = useState<RoutingPlace>();
  const [from, setFrom] = useState<RoutingPlace>();
  const [to, setTo] = useState<RoutingPlace>();
  const [editing, setEditing] = useState<"from" | "to" | null>("to");
  const [mapOpen, setMapOpen] = useState(false);
  const [stepFree, setStepFree] = useState(false);
  const [directions, setDirections] = useState<Directions>({ status: "idle" });
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const building = campus.buildings.find((item) => item.id === buildingId);
  const floor = building?.floors.find((item) => item.id === floorId);
  const mapId = floor ? floor.mapId : campus.mapId;
  const map = useRoutingQuery(mapOpen ? mapId : null, (signal, id) => getRoutingMap(campus, id, signal));

  const geographicOverview =
    campus.slug === "bauman" &&
    !floor &&
    map.status === "ready" &&
    map.value.kind === "campus" &&
    map.value.quality === "schematic" &&
    !(
      directions.status === "ready" &&
      directions.path.segments.some((segment) => segment.kind === "line" && segment.mapId === mapId)
    );

  const showBuilding = (id: string) => {
    setBuildingId(id);
    setFloorId("");
    setPlace(undefined);
  };
  const showPlace = (item: RoutingPlace) => {
    setBuildingId(item.buildingId);
    setFloorId(item.floorId);
    setPlace(item);
    setMapOpen(true);
  };
  const showMap = (id: string) => {
    if (id === campus.mapId) {
      setFloorId("");
      return;
    }
    const owner = campus.buildings.find((item) => item.floors.some((level) => level.mapId === id));
    if (owner) {
      setBuildingId(owner.id);
      setFloorId(owner.floors.find((level) => level.mapId === id)?.id ?? "");
    }
  };
  const clearPath = () => {
    active.current?.abort();
    setDirections({ status: "idle" });
  };
  const choosePoint = (side: "from" | "to", item: RoutingPlace) => {
    if (!item.canRoute) {
      showPlace(item);
      return;
    }
    clearPath();
    setBuildingId(item.buildingId);
    setFloorId(item.floorId);
    setPlace(item);
    if (side === "from") {
      setFrom(item);
      setEditing(to && to.id !== item.id ? null : "to");
    } else {
      setTo(item);
      const entrance = campus.buildings.find((b) => b.id === item.buildingId)?.mainEntrance;
      const start = from ?? (entrance?.canRoute && entrance.id !== item.id ? entrance : undefined);
      setFrom(start);
      setEditing(start && start.id !== item.id ? null : "from");
    }
  };
  const calculate = async () => {
    if (!from || !to || from.id === to.id) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setDirections({ status: "loading" });
    try {
      const path = await getRoutingPath(campus, from.id, to.id, stepFree, controller.signal);
      if (controller.signal.aborted) return;
      setDirections({ status: "ready", path, step: 0 });
      setEditing(null);
      setMapOpen(true);
      showMap(path.steps[0].mapId);
    } catch (error) {
      if (!controller.signal.aborted) setDirections({ status: "error", error });
    }
  };
  const next = () => {
    if (directions.status !== "ready") return;
    const step = directions.path.steps[directions.step + 1];
    if (!step) return;
    setDirections({ ...directions, step: directions.step + 1 });
    showMap(step.targetMapId ?? step.mapId);
  };

  return (
    <div className={mapOpen?"grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(300px,2fr)_minmax(0,3fr)]":"mx-auto grid w-full max-w-2xl min-w-0 gap-3"}>
      <RoutingDirections
        lang={lang}
        from={from}
        to={to}
        directions={directions}
        stepFree={stepFree}
        editing={editing}
        onEdit={(side) => setEditing((current) => (current === side ? null : side))}
        describe={(item) =>
          [campus.buildings.find((b) => b.id === item.buildingId)?.code, item.name[lang]]
            .filter(Boolean)
            .join(" · ")
        }
        onStepFree={(checked) => {
          clearPath();
          setStepFree(checked);
        }}
        onSwap={() => {
          clearPath();
          setFrom(to);
          setTo(from);
          setEditing(!to ? "from" : !from ? "to" : null);
        }}
        onCalculate={() => void calculate()}
        onNext={next}
        onRefresh={onRefresh}
      >
        {editing && (
          <RoutingSearch
            key={editing}
            campus={campus}
            lang={lang}
            onPlace={(item) => choosePoint(editing, item)}
            onRefresh={onRefresh}
          />
        )}
        {from && to && from.id === to.id && (
          <p role="status" className="text-sm">
            {tr(lang, "Выберите две разные точки.", "Choose two different points.")}
          </p>
        )}
      </RoutingDirections>
      <GlassPanel interactive={false} className="grid min-w-0 content-start gap-3">
        <button
          type="button"
          className="flex min-h-11 items-center gap-2 text-left font-semibold"
          aria-expanded={mapOpen}
          onClick={() => setMapOpen((open) => !open)}
        >
          <MapIcon size={18} />
          {tr(lang, "Карта маршрута", "Route map")}
          <span className="ml-auto text-sm text-ink-secondary">
            {mapOpen ? tr(lang, "Свернуть", "Hide") : tr(lang, "Открыть", "Open")}
          </span>
        </button>
        {mapOpen && (
          <>
            <h2 className="text-lg font-semibold text-ink">{building?.name[lang] ?? campus.name[lang]}</h2>
            {building?.address && <p className="text-sm text-ink-secondary">{building.address[lang]}</p>}
            {building && !building.hasRoutes && (
              <p className="text-sm text-ink-muted">
                {tr(
                  lang,
                  "Проверенные маршруты для этого корпуса пока не опубликованы.",
                  "Verified routes for this building have not been published yet.",
                )}
              </p>
            )}
            <div className="flex min-w-0 items-start gap-2">
              {building && building.floors.length > 0 && (
                <nav
                  aria-label={tr(lang, "Этажи", "Floors")}
                  className="grid max-h-80 shrink-0 gap-1 overflow-y-auto"
                >
                  {[
                    { id: "", code: "⌂", label: { ru: "Обзор кампуса", en: "Campus overview" } },
                    ...building.floors,
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="btn-glass-pill aria-pressed:bg-selected"
                      aria-label={item.label[lang]}
                      title={item.label[lang]}
                      aria-pressed={floorId === item.id}
                      onClick={() => {
                        setPlace(undefined);
                        setFloorId(item.id);
                      }}
                    >
                      {item.code}
                    </button>
                  ))}
                </nav>
              )}
              <div className="min-w-0 flex-1">
                {!mapId && (
                  <p role="status" className="text-sm text-ink-muted">
                    {tr(lang, "План пока не опубликован.", "This map has not been published yet.")}
                  </p>
                )}
                {mapId && map.status === "loading" && (
                  <p role="status" className="text-sm text-ink-muted">
                    {tr(lang, "Загружаем план…", "Loading the map…")}
                  </p>
                )}
                {mapId && map.status === "error" && (
                  <RoutingAlert error={map.error} lang={lang} onRefresh={onRefresh} />
                )}
                {geographicOverview && (
                  <DistrictMap
                    lang={lang}
                    selectableCodes={campus.buildings.map((item) => item.code)}
                    onChoose={(code) => {
                      const item = campus.buildings.find((candidate) => candidate.code === code);
                      if (item) {
                        showBuilding(item.id);
                        setFloorId(item.floors[0]?.id ?? "");
                      }
                    }}
                  />
                )}
                {!geographicOverview && mapId && map.status === "ready" && (
                  <RoutingMapView
                    map={map.value}
                    lang={lang}
                    onBuilding={showBuilding}
                    onPlace={(item) => (editing ? choosePoint(editing, item) : showPlace(item))}
                    buildingId={buildingId}
                    placeId={place?.id}
                    path={directions.status === "ready" ? directions.path : undefined}
                    segmentIndex={
                      directions.status === "ready"
                        ? directions.path.steps[directions.step].segmentIndex
                        : null
                    }
                  />
                )}
              </div>
            </div>
            {place && (
              <div className="grid gap-2 rounded-xl border border-hairline p-3 text-sm">
                <h3 className="font-semibold">{place.name[lang]}</h3>
                {place.canRoute ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn-glass-pill"
                      type="button"
                      onClick={() => choosePoint("from", place)}
                    >
                      {tr(lang, "Начать отсюда", "Start here")}
                    </button>
                    <button className="btn-glass-pill" type="button" onClick={() => choosePoint("to", place)}>
                      {tr(lang, "Проложить сюда", "Set as destination")}
                    </button>
                  </div>
                ) : (
                  <p>
                    {tr(
                      lang,
                      "Помещение есть в каталоге. Проходы ещё проверяются.",
                      "This place is listed. Its routes are awaiting verification.",
                    )}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </GlassPanel>
    </div>
  );
}
