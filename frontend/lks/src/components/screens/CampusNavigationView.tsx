"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Accessibility,
  ArrowDownUp,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  Compass,
  Footprints,
  Info,
  Layers3,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  CAMPUS_BUILDINGS,
  findIndoorRoute,
  getCampusBuilding,
  getCampusRooms,
  INITIAL_BUILDING_ID,
  NAVIGABLE_BUILDINGS,
  type CampusBuilding,
  type CampusRoom,
  type IndoorRoute,
} from "@/lib/domain/campus-navigation";
import { tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

const GUIDE_URL =
  "https://s3-oris.bmstu.ru/cms-form-uploads/rk5/%D0%B4%D0%BB%D1%8F_%D1%81%D0%BE%D1%82%D1%80%D1%83%D0%B4%D0%BD%D0%B8%D0%BA%D0%BE%D0%B2/gid-sotrudnika.pdf#page=9";
const CAMPUS_ROOM_INDEX = NAVIGABLE_BUILDINGS.flatMap((building) =>
  building.floors.flatMap((level) => getCampusRooms(building, level)),
);

function localizedBuilding(building: CampusBuilding, lang: "ru" | "en"): string {
  return lang === "en" ? building.nameEn : building.nameRu;
}

function MapBlock({
  x,
  y,
  width,
  height,
  label,
  accessibleName,
  selected,
  onChoose,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  accessibleName: string;
  selected: boolean;
  onChoose: () => void;
}) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={accessibleName}
      aria-pressed={selected}
      onClick={onChoose}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onChoose();
        }
      }}
      className="cursor-pointer outline-none focus-visible:[&>rect]:stroke-focus focus-visible:[&>rect]:stroke-[4px]"
    >
      <rect
        x={x - width / 2}
        y={y - height / 2}
        width={width}
        height={height}
        rx="10"
        className={selected
          ? "fill-accent-cta stroke-accent-cta transition-colors"
          : "fill-glass-strong stroke-glass-border stroke-2 transition-colors hover:fill-selected"}
      />
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="19"
        fontWeight="700"
        className={selected ? "pointer-events-none fill-accent-cta-ink" : "pointer-events-none fill-ink"}
        aria-hidden="true"
      >
        {label}
      </text>
    </g>
  );
}

function FloorPlan({
  building,
  floor,
  rooms,
  destinationId,
  route,
  onChooseRoom,
  lang,
}: {
  building: CampusBuilding;
  floor: number;
  rooms: CampusRoom[];
  destinationId: string;
  route: IndoorRoute | null;
  onChooseRoom: (room: CampusRoom) => void;
  lang: "ru" | "en";
}) {
  const routePoints = route?.pointsByFloor[floor] ?? [];
  // Lead from each room into the gap between columns, then along the central hall.
  const path = routePoints.flatMap(({ x, y }, index) => {
    if (rooms.some((room) => room.x === x && room.y === y)) {
      const roomExit = [{ x, y }, { x: x + 43, y }, { x: x + 43, y: 320 }];
      return index === 0 ? roomExit : roomExit.reverse();
    }
    if (y === 570) {
      return [{ x: 500, y }, { x: 500, y: 320 }];
    }
    return [{ x, y }];
  });

  return (
    <div className="min-w-0 overflow-x-auto rounded-[20px] border border-hairline bg-inset">
      <svg
        role="group"
        aria-label={tr(
          lang,
          `Схема ${localizedBuilding(building, lang)}, этаж ${floor}`,
          `${localizedBuilding(building, lang)} floor ${floor} plan`,
        )}
        viewBox="0 0 1000 612"
        className="block h-auto w-full min-w-[490px]"
      >
        <g aria-hidden="true">
          <path
            d={building.id === "guk"
              ? "M55 108H336V88H664V108H945V546H664V563H336V546H55Z"
              : "M68 100H932V540H68Z"}
            fill="var(--surface-glass)"
            stroke="var(--border-glass-outer)"
            strokeWidth="2"
          />
          <path
            d="M92 283H908V357H92ZM476 522H524V582H476Z"
            fill="var(--surface-glass-strong)"
            stroke="var(--border-hairline)"
            strokeWidth="2"
          />
          <rect x="134" y="299" width="36" height="42" rx="6" fill="var(--surface-inset)" />
          <path d="M141 309h22m-22 7h22m-22 7h22m-22 7h22" stroke="var(--text-muted)" strokeWidth="2" />
          <rect x="835" y="299" width="40" height="42" rx="6" fill="var(--surface-inset)" />
          <path d="M846 312h18v16h-18Zm9 0v16" fill="none" stroke="var(--text-muted)" strokeWidth="2" />
        </g>

        {path.length > 1 && (
          <polyline
            points={path.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="campus-route-path"
            aria-hidden="true"
          />
        )}

        {rooms.map((room) => (
          <MapBlock
            key={room.id}
            x={room.x}
            y={room.y}
            width={72}
            height={54}
            label={room.number}
            accessibleName={tr(lang, `Выбрать аудиторию ${room.number}`, `Choose room ${room.number}`)}
            selected={room.id === destinationId}
            onChoose={() => onChooseRoom(room)}
          />
        ))}
      </svg>
    </div>
  );
}

function CampusOverview({
  selectedBuildingId,
  onChooseBuilding,
  lang,
}: {
  selectedBuildingId: string;
  onChooseBuilding: (id: string) => void;
  lang: "ru" | "en";
}) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-[20px] border border-hairline bg-inset">
      <svg
        role="group"
        aria-label={tr(lang, "Схема корпусов Бауманского кампуса", "Bauman campus building map")}
        viewBox="0 0 1000 612"
        className="block h-auto w-full min-w-[490px]"
      >
        <g aria-hidden="true">
          <path
            d="M494 85Q625 80 716 139T1000 154V310Q837 314 721 266T494 173Z"
            className="fill-success-bg"
          />
          <path
            d="M-20 142C137 150 252 185 360 224S565 300 699 306 893 322 1020 358"
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity=".2"
            strokeWidth="34"
          />
          <path
            d="M-20 175C137 183 252 218 360 257S565 333 699 339 893 355 1020 391M32 612L97 547 131 419 275 348 386 283 452 160M358 612L497 439 660 391 1000 461"
            fill="none"
            stroke="var(--border-glass-outer)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <text x="605" y="311" fontSize="15" fontWeight="600" fill="var(--text-secondary)">
            {tr(lang, "Яуза", "Yauza River")}
          </text>
          <text x="62" y="537" fontSize="16" fontWeight="600" fill="var(--text-secondary)">
            {tr(lang, "К метро «Бауманская»", "To Baumanskaya metro")}
          </text>
        </g>
        {CAMPUS_BUILDINGS.map((building) => (
          <MapBlock
            key={building.id}
            x={building.x}
            y={building.y}
            width={58}
            height={40}
            label={building.code}
            accessibleName={`${building.code} · ${localizedBuilding(building, lang)}`}
            selected={building.id === selectedBuildingId}
            onChoose={() => onChooseBuilding(building.id)}
          />
        ))}
      </svg>
    </div>
  );
}

export function CampusNavigationView() {
  const { lang } = usePortal();
  const language = lang === "en" ? "en" : "ru";
  const [buildingId, setBuildingId] = useState(INITIAL_BUILDING_ID);
  const [floor, setFloor] = useState(2);
  const [destinationId, setDestinationId] = useState("guk-225");
  const [originId, setOriginId] = useState("");
  const [query, setQuery] = useState("");
  const [stepFree, setStepFree] = useState(false);
  const [mapView, setMapView] = useState<"campus" | "floor">("floor");
  const [navigationStarted, setNavigationStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const selectedBuilding = getCampusBuilding(buildingId);
  const floors = selectedBuilding.floors;
  const allRooms = useMemo(
    () => floors.flatMap((level) => getCampusRooms(selectedBuilding, level)),
    [selectedBuilding, floors],
  );
  const currentFloorRooms = allRooms.filter((room) => room.floor === floor);
  const roomOptions = floors.map((level) => (
    <optgroup key={level} label={tr(lang, `Этаж ${level}`, `Floor ${level}`)}>
      {allRooms.filter((room) => room.floor === level).map((room) => (
        <option key={room.id} value={room.id}>{room.number}</option>
      ))}
    </optgroup>
  ));
  const destination = allRooms.find((room) => room.id === destinationId) ?? allRooms[0];
  const originRoom = allRooms.find((room) => room.id === originId);
  const route = useMemo(
    () => (destination ? findIndoorRoute(selectedBuilding, allRooms, originId || null, destination.id, stepFree) : null),
    [selectedBuilding, allRooms, originId, destination, stepFree],
  );
  const currentStep = route?.steps[Math.min(stepIndex, Math.max(0, (route?.steps.length ?? 1) - 1))];

  const filteredBuildings = NAVIGABLE_BUILDINGS.filter((building) => {
    const haystack = `${building.code} ${building.nameRu} ${building.nameEn} ${building.addressRu}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });
  const roomMatches = query.trim()
    ? CAMPUS_ROOM_INDEX.filter((room) => `${room.number} ${room.nameRu} ${room.nameEn}`.toLowerCase().includes(query.trim().toLowerCase()))
    : [];

  const chooseBuilding = (id: string) => {
    const nextBuilding = getCampusBuilding(id);
    setBuildingId(id);
    if (!nextBuilding.floors.length) {
      setFloor(0);
      setDestinationId("");
      setOriginId("");
      setNavigationStarted(false);
      setStepIndex(0);
      setMapView("campus");
      return;
    }
    const nextFloor = nextBuilding.id === INITIAL_BUILDING_ID ? 2 : nextBuilding.floors[0];
    const nextRooms = getCampusRooms(nextBuilding, nextFloor);
    setFloor(nextFloor);
    setDestinationId(nextRooms[0]?.id ?? "");
    setOriginId("");
    setNavigationStarted(false);
    setStepIndex(0);
    setMapView("floor");
  };

  const chooseDestination = (room: CampusRoom) => {
    if (room.buildingId !== buildingId) {
      setBuildingId(room.buildingId);
      setOriginId("");
    }
    setDestinationId(room.id);
    setFloor(room.floor);
    setMapView("floor");
    setNavigationStarted(false);
    setStepIndex(0);
  };

  const switchOriginAndDestination = () => {
    if (!destination) return;
    const currentDestination = destination.id;
    setDestinationId(originId || allRooms[0]?.id || currentDestination);
    setOriginId(currentDestination);
    const nextFloor = allRooms.find((room) => room.id === (originId || allRooms[0]?.id))?.floor ?? destination.floor;
    setFloor(nextFloor);
    setNavigationStarted(false);
  };

  const startOrAdvanceNavigation = () => {
    if (!route) return;
    if (!navigationStarted) {
      setNavigationStarted(true);
      setStepIndex(0);
      setMapView("floor");
      setFloor(route.steps[0].floor);
      return;
    }
    if (stepIndex < route.steps.length - 1) {
      const nextIndex = stepIndex + 1;
      setStepIndex(nextIndex);
      const nextStep = route.steps[nextIndex];
      if (nextStep) setFloor(nextStep.floor);
      return;
    }
    setNavigationStarted(false);
    setStepIndex(0);
  };

  const routeStepTitle = currentStep ? (language === "en" ? currentStep.titleEn : currentStep.titleRu) : "";
  const routeStepDetail = currentStep ? (language === "en" ? currentStep.detailEn : currentStep.detailRu) : "";

  return (
    <div className="grid gap-4">
      <PageHeader
        title={tr(lang, "Навигация по кампусу", "Campus navigation")}
        subtitle={tr(
          lang,
          "Найдите корпус и аудиторию, выберите точку старта — карта построит маршрут по этажам.",
          "Find a building and room, choose a starting point, and get a floor-by-floor route.",
        )}
        actions={
          <Link href="/rooms" className="btn-glass-pill">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>{tr(lang, "Аудитории", "Rooms")}</span>
          </Link>
        }
      />

      <div className="grid min-w-0 gap-4 xl:grid-cols-[226px_minmax(0,1fr)_276px]">
        <GlassPanel as="aside" className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 xl:max-h-[760px] xl:overflow-y-auto">
          <div className="grid gap-2">
            <label htmlFor="campus-search" className="text-[13px] font-semibold text-ink-secondary">
              {tr(lang, "Корпус или аудитория", "Building or room")}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input
                id="campus-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tr(lang, "Например, 212л", "For example, 212l")}
                className="glass-inset min-h-[42px] w-full rounded-[13px] pl-9 pr-9 text-[13px] text-ink placeholder:text-placeholder focus-visible:outline-2 focus-visible:outline-focus"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label={tr(lang, "Очистить поиск", "Clear search")} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink-muted hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {query && roomMatches.length > 0 && (
              <div className="grid gap-1 rounded-[14px] border border-hairline bg-inset p-1.5" aria-label={tr(lang, "Найденные аудитории", "Matching rooms")}>
                {roomMatches.slice(0, 4).map((room) => (
                  <button key={room.id} type="button" onClick={() => chooseDestination(room)} className="flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[12px] text-ink hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus">
                    <span className="truncate"><strong>{room.number}</strong> · {localizedBuilding(getCampusBuilding(room.buildingId), language)}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-bold uppercase tracking-[.12em] text-ink-muted">{tr(lang, "Основные корпуса", "Main buildings")}</h2>
              <span className="text-[11px] tabular-nums text-ink-muted">{filteredBuildings.length}</span>
            </div>
            <div className="grid max-h-44 gap-1.5 overflow-y-auto overscroll-contain xl:max-h-none xl:overflow-visible" role="list" aria-label={tr(lang, "Список корпусов кампуса", "Campus buildings")}>
              {filteredBuildings.map((building) => {
                const selected = building.id === buildingId;
                return (
                  <button
                    key={building.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chooseBuilding(building.id)}
                    className={`group flex min-h-[52px] w-full items-center gap-2.5 rounded-[14px] border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-accent bg-selected shadow-glass" : "border-transparent hover:border-glass-border hover:bg-hover"}`}
                  >
                    <span className={`grid h-8 w-10 shrink-0 place-items-center rounded-[10px] text-[11px] font-extrabold ${selected ? "bg-accent-cta text-accent-cta-ink" : "bg-inset text-ink-muted"}`}>{building.code}</span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-[12px] font-semibold leading-snug text-ink">{localizedBuilding(building, language)}</span>
                      <span className="line-clamp-1 block text-[10px] text-ink-muted">{language === "en" ? building.addressEn : building.addressRu}</span>
                    </span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 -rotate-90 text-ink-muted transition-transform ${selected ? "text-accent" : "group-hover:translate-x-0.5"}`} aria-hidden="true" />
                  </button>
                );
              })}
              {filteredBuildings.length === 0 && <p className="rounded-[12px] bg-inset px-3 py-4 text-[12px] text-ink-muted">{tr(lang, "Корпуса не найдены.", "No buildings found.")}</p>}
            </div>
          </div>

          <div className="rounded-[15px] border border-hairline bg-inset p-3">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <p className="text-[11px] leading-relaxed text-ink-muted">
                {tr(lang, "Названия и коды взяты из гида МГТУ. Часть адресов и схем помещений требует подтверждения университета.", "Building names and codes come from the BMSTU guide. Some addresses and floor layouts still need university confirmation.")}
              </p>
            </div>
          </div>
        </GlassPanel>

        <GlassPanel as="section" className="grid min-w-0 content-start gap-3" aria-label={tr(lang, "Карта кампуса и планы этажей", "Campus map and floor plans")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid min-w-0 gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[18px] font-bold tracking-tight text-ink">{localizedBuilding(selectedBuilding, language)}</h2>
                <Chip neutral>{selectedBuilding.code}</Chip>
              </div>
              <p className="text-[12px] text-ink-muted">{language === "en" ? selectedBuilding.addressEn : selectedBuilding.addressRu}</p>
            </div>
            <div className="inline-flex rounded-full border border-glass-border bg-inset p-1" role="group" aria-label={tr(lang, "Режим карты", "Map mode")}>
              <button type="button" aria-pressed={mapView === "campus"} onClick={() => setMapView("campus")} className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-focus ${mapView === "campus" ? "bg-accent-cta text-accent-cta-ink shadow-cta" : "text-ink-muted hover:bg-hover"}`}>
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />{tr(lang, "Кампус", "Campus")}
              </button>
              <button type="button" aria-pressed={mapView === "floor"} onClick={() => setMapView("floor")} disabled={!selectedBuilding.floors.length} className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45 ${mapView === "floor" ? "bg-accent-cta text-accent-cta-ink shadow-cta" : "text-ink-muted hover:bg-hover"}`}>
                <Layers3 className="h-3.5 w-3.5" aria-hidden="true" />{tr(lang, "Этаж", "Floor")}
              </button>
            </div>
          </div>

          {selectedBuilding.floors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label={tr(lang, "Выбор этажа", "Choose floor")}>
              <span className="mr-1 text-[11px] font-semibold text-ink-muted">{tr(lang, "ЭТАЖ", "FLOOR")}</span>
              {floors.map((level) => (
                <button key={level} type="button" aria-pressed={floor === level} aria-label={tr(lang, `Этаж ${level}`, `Floor ${level}`)} onClick={() => { setFloor(level); setMapView("floor"); }} className={`grid h-8 min-w-8 place-items-center rounded-[10px] px-2 text-[12px] font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-focus ${floor === level ? "bg-accent-cta text-accent-cta-ink shadow-cta" : "bg-inset text-ink-muted hover:bg-hover"}`}>
                  {level}
                </button>
              ))}
            </div>
          )}

          {mapView === "campus" ? (
            <CampusOverview
              selectedBuildingId={buildingId}
              onChooseBuilding={chooseBuilding}
              lang={language}
            />
          ) : selectedBuilding.floors.length ? (
            <FloorPlan
              building={selectedBuilding}
              floor={floor}
              rooms={currentFloorRooms}
              destinationId={destination?.id ?? ""}
              route={navigationStarted ? route : null}
              onChooseRoom={chooseDestination}
              lang={language}
            />
          ) : (
            <div className="grid min-h-[360px] place-items-center rounded-[22px] border border-dashed border-glass-border bg-inset p-6 text-center">
              <div className="grid max-w-sm justify-items-center gap-3">
                <span className="grid h-14 w-14 place-items-center rounded-[18px] bg-selected text-accent-text"><Building2 className="h-7 w-7" aria-hidden="true" /></span>
                <h3 className="text-[17px] font-bold text-ink">{tr(lang, "Объект кампуса", "Campus location")}</h3>
                <p className="text-[13px] leading-relaxed text-ink-muted">{tr(lang, "Официальная карта отмечает этот объект как ориентир. Поэтажный план и помещения для него не опубликованы.", "The official campus guide marks this location as a landmark. An indoor floor plan and room directory are not published.")}</p>
                <button type="button" className="btn-glass-pill" onClick={() => setMapView("campus")}><MapIcon className="h-4 w-4" aria-hidden="true" />{tr(lang, "Показать на карте кампуса", "Show on campus map")}</button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
            <p className="text-[11px] text-ink-muted">
              {tr(lang, "Схема условная. Часть номеров демонстрационная.", "Schematic map. Some room numbers are for demonstration.")}
            </p>
            <a href={GUIDE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-focus">
              {tr(lang, "Гид кампуса МГТУ", "BMSTU campus guide")}<ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </GlassPanel>

        <GlassPanel as="aside" className="grid content-start gap-4" aria-label={tr(lang, "Настройка маршрута", "Route planner")}>
          <div className="grid gap-1">
            <h2 className="text-[17px] font-bold text-ink">{tr(lang, "Маршрут по корпусу", "Route inside the building")}</h2>
            <p className="text-[12px] text-ink-muted">{tr(lang, "Выберите начало и аудиторию назначения.", "Choose a starting point and destination room.")}</p>
          </div>

          {selectedBuilding.floors.length > 0 ? (
            <>
              <div className="grid gap-2">
                <label htmlFor="route-origin" className="text-[12px] font-semibold text-ink-secondary">{tr(lang, "Откуда", "From")}</label>
                <div className="relative">
                  <LocateFixed className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent" aria-hidden="true" />
                  <select id="route-origin" value={originId} onChange={(event) => { setOriginId(event.target.value); setNavigationStarted(false); setStepIndex(0); }} className="glass-inset min-h-[44px] w-full appearance-none rounded-[13px] pl-9 pr-9 text-[12px] text-ink focus-visible:outline-2 focus-visible:outline-focus">
                    <option value="">{tr(lang, "Главный вход", "Main entrance")}</option>
                    {roomOptions}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                </div>
              </div>

              <div className="flex justify-center -my-2">
                <button type="button" disabled={!originId} onClick={switchOriginAndDestination} aria-label={tr(lang, "Поменять начало и назначение местами", "Swap start and destination")} className="grid h-8 w-8 place-items-center rounded-full border border-glass-border bg-glass-strong text-ink-muted shadow-glass hover:bg-selected focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40">
                  <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-2">
                <label htmlFor="route-destination" className="text-[12px] font-semibold text-ink-secondary">{tr(lang, "Куда", "To")}</label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent" aria-hidden="true" />
                  <select id="route-destination" value={destination?.id ?? ""} onChange={(event) => { const room = allRooms.find((entry) => entry.id === event.target.value); if (room) chooseDestination(room); }} className="glass-inset min-h-[44px] w-full appearance-none rounded-[13px] pl-9 pr-9 text-[12px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-focus">
                    {roomOptions}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
                </div>
              </div>

              <button type="button" role="switch" aria-checked={stepFree} onClick={() => { setStepFree((value) => !value); setNavigationStarted(false); setStepIndex(0); }} className="flex items-center gap-2.5 rounded-[13px] border border-hairline bg-inset px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-focus">
                <span className={`relative h-[21px] w-[37px] shrink-0 rounded-full transition-colors ${stepFree ? "bg-accent-cta" : "bg-glass-border"}`}><span className={`absolute top-[3px] h-[15px] w-[15px] rounded-full bg-glass-strong shadow-glass transition-transform ${stepFree ? "translate-x-[19px]" : "translate-x-[3px]"}`} /></span>
                <span className="grid gap-0.5"><span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink"><Accessibility className="h-3.5 w-3.5 text-accent" aria-hidden="true" />{tr(lang, "Без лестниц", "Step-free route")}</span><span className="text-[10px] text-ink-muted">{tr(lang, "Маршрут через лифт, если он задан на плане", "Uses lifts where marked on the plan")}</span></span>
              </button>

              <div className="grid grid-cols-2 gap-2 rounded-[16px] border border-hairline bg-inset p-3">
                <div><p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{tr(lang, "Расстояние", "Distance")}</p><p className="mt-1 text-[19px] font-bold tabular-nums text-ink">{route?.distanceMeters ?? "—"} <span className="text-[11px] font-medium text-ink-muted">{tr(lang, "м", "m")}</span></p></div>
                <div><p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{tr(lang, "Время пешком", "Walking time")}</p><p className="mt-1 text-[19px] font-bold tabular-nums text-ink">{route?.durationMinutes ?? "—"} <span className="text-[11px] font-medium text-ink-muted">{tr(lang, "мин", "min")}</span></p></div>
              </div>

              <div className="rounded-[16px] border border-accent/20 bg-selected p-3.5" aria-live="polite">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-[.12em] text-accent-text">{tr(lang, "Следующий шаг", "Next step")}</span>{route && <span className="text-[10px] tabular-nums text-ink-muted">{Math.min(stepIndex + (navigationStarted ? 1 : 0), route.steps.length)}/{route.steps.length}</span>}</div>
                <p className="text-[14px] font-bold leading-snug text-ink">{navigationStarted && currentStep ? routeStepTitle : tr(lang, "Готово к построению", "Ready to plan")}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{navigationStarted && currentStep ? routeStepDetail : tr(lang, "После старта маршрут появится здесь с переходами между этажами.", "Start navigation to see directions, including floor changes.")}</p>
              </div>

              <PrimaryPill className="w-full justify-center" onClick={startOrAdvanceNavigation} disabled={!route}>
                {navigationStarted ? stepIndex < (route?.steps.length ?? 1) - 1 ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" /> : <Navigation className="h-4 w-4" aria-hidden="true" />}
                <span>{navigationStarted ? stepIndex < (route?.steps.length ?? 1) - 1 ? tr(lang, "Следующий шаг", "Next step") : tr(lang, "Завершить маршрут", "Finish route") : tr(lang, "Начать маршрут", "Start navigation")}</span>
              </PrimaryPill>

              {route && (
                <ol className="grid gap-2 border-t border-hairline pt-3" aria-label={tr(lang, "Все шаги маршрута", "All route steps")}>
                  {route.steps.map((step, index) => (
                    <li key={`${step.kind}-${step.floor}-${index}`} className={`flex gap-2.5 rounded-[12px] px-2.5 py-2 ${navigationStarted && index === stepIndex ? "bg-selected" : ""}`}>
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${index === route.steps.length - 1 ? "bg-status-success-bg text-status-success" : "bg-inset text-accent-text"}`}>
                        {step.kind === "elevator" ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> : step.kind === "stairs" ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : step.kind === "arrival" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Footprints className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span className="grid gap-0.5"><span className="text-[11px] font-semibold leading-snug text-ink">{language === "en" ? step.titleEn : step.titleRu}</span><span className="text-[10px] leading-snug text-ink-muted">{language === "en" ? step.detailEn : step.detailRu}</span></span>
                    </li>
                  ))}
                </ol>
              )}

              <div className="rounded-[13px] border border-status-warning-border/50 bg-status-warning-bg/30 p-3 text-[10px] leading-relaxed text-ink-muted">
                <strong className="font-semibold text-status-warning">{tr(lang, "Демонстрационные данные. ", "Demonstration data. ")}</strong>
                {tr(lang, "Схемы и расстояния созданы для макета. Перед навигацией на месте сверьтесь с указателями корпуса.", "Layouts and distances are schematic. Follow on-site signs when navigating in the building.")}
              </div>
            </>
          ) : (
            <div className="grid gap-3 rounded-[16px] border border-hairline bg-inset p-4">
              <p className="text-[13px] font-semibold text-ink">{tr(lang, "Внутренний маршрут недоступен", "Indoor routing is unavailable")}</p>
              <p className="text-[12px] leading-relaxed text-ink-muted">{tr(lang, "Для этой точки в открытых материалах нет поэтажного плана. Выберите учебный корпус, чтобы построить маршрут по этажам.", "No indoor floor plan is published for this location. Choose an academic building to plan a floor-by-floor route.")}</p>
              <button type="button" onClick={() => setMapView("campus")} className="btn-glass-pill w-full justify-center"><MapPin className="h-4 w-4" aria-hidden="true" />{tr(lang, "Выбрать другой корпус", "Choose another building")}</button>
            </div>
          )}

          {originRoom && <p className="sr-only">{tr(lang, `Начало маршрута: аудитория ${originRoom.number}`, `Route starts at room ${originRoom.number}`)}</p>}
        </GlassPanel>
      </div>
    </div>
  );
}
