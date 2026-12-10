"use client";

import React, { useState } from "react";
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
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { Chip } from "@/components/ui/Badges";
import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { StateBlock } from "@/components/ui/StateBlock";
import {
  CAMPUS_BUILDINGS,
  CAMPUS_CORRIDOR_Y,
  CAMPUS_ROOM_HEIGHT,
  CAMPUS_ROOM_WIDTH,
  findIndoorRoute,
  getCampusBuilding,
  getCampusFloorLayout,
  getCampusRooms,
  INITIAL_BUILDING_ID,
  type CampusBuilding,
  type CampusRoom,
  type IndoorRoute,
} from "@/lib/domain/campus-navigation";
import { tr } from "@/lib/i18n/dictionaries";
import { usePortal } from "@/lib/store/PortalContext";

const GUIDE_URL =
  "https://s3-oris.bmstu.ru/cms-form-uploads/rk5/%D0%B4%D0%BB%D1%8F_%D1%81%D0%BE%D1%82%D1%80%D1%83%D0%B4%D0%BD%D0%B8%D0%BA%D0%BE%D0%B2/gid-sotrudnika.pdf#page=9";
const CAMPUS_ROOM_INDEX = CAMPUS_BUILDINGS.flatMap((building) =>
  building.floors.flatMap((level) => getCampusRooms(building, level)),
);
const MAP_LABELS: Record<string, readonly [string, string]> = {
  guk: ["ГЗ", "Main"],
  ulc: ["УЛК", "ULB"],
  sm: ["СМ", "SM"],
  energy: ["Э", "PE"],
  mt: ["МТ", "MT"],
  ibm: ["ИБМ", "IBM"],
};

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
        fontSize={label.length > 5 ? 16 : 19}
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
  const layout = getCampusFloorLayout(building, floor);
  const routePoints = route?.pointsByFloor[floor] ?? [];
  // Lead from each room into the gap between columns, then along the central hall.
  const path = routePoints.flatMap(({ x, y }, index) => {
    if (rooms.some((room) => room.x === x && room.y === y)) {
      const gapX = x + CAMPUS_ROOM_WIDTH / 2 + 6;
      const roomExit = [{ x, y }, { x: gapX, y }, { x: gapX, y: CAMPUS_CORRIDOR_Y }];
      return index === 0 ? roomExit : roomExit.reverse();
    }
    if (x === layout.entranceX && y === layout.entranceY) {
      return [{ x, y }, { x, y: CAMPUS_CORRIDOR_Y }];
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
            d={layout.outline}
            fill="var(--surface-glass)"
            stroke="var(--border-glass-outer)"
            strokeWidth="2"
          />
          <path
            d={`M${layout.corridorLeft} 283H${layout.corridorRight}V357H${layout.corridorLeft}Z`}
            fill="var(--surface-glass-strong)"
            stroke="var(--border-hairline)"
            strokeWidth="2"
          />
          {floor === building.floors[0] && (
            <path
              d={`M${layout.entranceX - 18} ${layout.entranceY - 24}v28h36v-28Z`}
              fill="var(--surface-glass-strong)"
              stroke="var(--border-hairline)"
            />
          )}
          <g transform={`translate(${layout.stairsX} ${CAMPUS_CORRIDOR_Y})`}>
            <rect x="-18" y="-21" width="36" height="42" rx="6" fill="var(--surface-inset)" />
            <path d="M-11 -11h22m-22 7h22m-22 7h22m-22 7h22" stroke="var(--text-muted)" strokeWidth="2" />
          </g>
          <g transform={`translate(${layout.elevatorX} ${CAMPUS_CORRIDOR_Y})`}>
            <rect x="-20" y="-21" width="40" height="42" rx="6" fill="var(--surface-inset)" />
            <path d="M-9 -8h18v16h-18Zm9 0v16" fill="none" stroke="var(--text-muted)" strokeWidth="2" />
          </g>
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
            width={CAMPUS_ROOM_WIDTH}
            height={CAMPUS_ROOM_HEIGHT}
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
        aria-label={tr(lang, "Схема учебных корпусов Бауманки", "Map of BMSTU academic buildings")}
        viewBox="0 130 1000 482"
        className="block h-auto w-full min-w-[490px]"
      >
        <g aria-hidden="true">
          <path
            d="M494 85Q625 80 716 139T1000 154V305Q837 314 721 266T494 173Z"
            className="fill-success-bg"
          />
          <path
            d="M-20 142C137 150 252 185 360 224S565 288 699 296 893 306 1020 342"
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity=".27"
            strokeWidth="34"
          />
          <path
            d="M-20 167C137 175 252 210 360 249S565 313 699 321 893 331 1020 367M32 612L97 547 131 419 275 348 386 283 452 160M353 612L456 456 641 390 1000 462M504 612L541 568 615 501 741 510 995 597"
            fill="none"
            stroke="var(--border-glass-outer)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <text x="591" y="292" fontSize="16" fontWeight="600" fill="var(--text-secondary)">
            {tr(lang, "Яуза", "Yauza River")}
          </text>
          <text x="694" y="402" transform="rotate(11, 694, 402)" fontSize="14" fontWeight="600" fill="var(--text-secondary)">
            {tr(lang, "2-я Бауманская улица", "2nd Baumanskaya Street")}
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
            label={MAP_LABELS[building.id]?.[lang === "en" ? 1 : 0] ?? building.code}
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
  const [selectedBuildingId, setBuildingId] = useState(INITIAL_BUILDING_ID);
  const [selectedFloor, setFloor] = useState(2);
  const [destinationId, setDestinationId] = useState("guk-225");
  const [originId, setOriginId] = useState("");
  const [query, setQuery] = useState("");
  const [stepFree, setStepFree] = useState(false);
  const [mapView, setMapView] = useState<"campus" | "floor">("floor");
  const [navigationStarted, setNavigationStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const selectedBuilding = getCampusBuilding(selectedBuildingId);
  const buildingId = selectedBuilding.id;
  const floors = selectedBuilding.floors;
  const floor = floors.includes(selectedFloor) ? selectedFloor : floors[0];
  const allRooms = CAMPUS_ROOM_INDEX.filter((room) => room.buildingId === buildingId);
  const hasRooms = allRooms.length > 0;
  const currentFloorRooms = allRooms.filter((room) => room.floor === floor);
  const roomOptions = floors.map((level) => {
    const rooms = allRooms.filter((room) => room.floor === level);
    if (!rooms.length) return null;
    return (
      <optgroup key={level} label={tr(lang, `Этаж ${level}`, `Floor ${level}`)}>
        {rooms.map((room) => (
          <option key={room.id} value={room.id}>{room.number}</option>
        ))}
      </optgroup>
    );
  });
  const destination = allRooms.find((room) => room.id === destinationId) ?? allRooms[0];
  const originRoom = allRooms.find((room) => room.id === originId);
  const route = destination
    ? findIndoorRoute(selectedBuilding, allRooms, originId || null, destination.id, stepFree)
    : null;
  const currentStep = route?.steps[Math.min(stepIndex, Math.max(0, (route?.steps.length ?? 1) - 1))];
  const floorRoute = navigationStarted && (route?.pointsByFloor[floor]?.length ?? 0) > 1 ? route : null;

  const searchTerm = query.trim().toLowerCase();
  const filteredBuildings = CAMPUS_BUILDINGS.filter((building) => {
    const haystack = `${building.code} ${building.nameRu} ${building.nameEn} ${building.addressRu}`.toLowerCase();
    return haystack.includes(searchTerm);
  });
  const roomMatches = searchTerm
    ? CAMPUS_ROOM_INDEX.filter((room) => `${room.number} ${room.nameRu} ${room.nameEn}`.toLowerCase().includes(searchTerm))
    : [];

  const chooseBuilding = (id: string) => {
    const nextRoom = id === INITIAL_BUILDING_ID
      ? CAMPUS_ROOM_INDEX.find((room) => room.id === "guk-225")
      : CAMPUS_ROOM_INDEX.find((room) => room.buildingId === id);
    setBuildingId(id);
    setFloor(nextRoom?.floor ?? 0);
    setDestinationId(nextRoom?.id ?? "");
    setOriginId("");
    setNavigationStarted(false);
    setStepIndex(0);
    setMapView(nextRoom ? "floor" : "campus");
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

      <p className="text-sm text-ink-secondary">
        {tr(lang, "Демонстрационная карта. Планы и маршруты схематичны.", "Demo map. Floor plans and routes are schematic.")}
      </p>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[226px_minmax(0,1fr)_276px]">
        <GlassPanel as="aside" className="order-2 lg:order-1 grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 xl:h-[min(760px,calc(100dvh-120px))] xl:grid-rows-[auto_minmax(0,1fr)_auto]">
          <div className="grid min-w-0 gap-2">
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
                className="glass-inset min-h-[42px] w-full min-w-0 rounded-[13px] pl-9 pr-9 text-[13px] text-ink placeholder:text-placeholder focus-visible:outline-2 focus-visible:outline-focus"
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

          <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-bold uppercase tracking-[.12em] text-ink-muted">{tr(lang, "Основные корпуса", "Main buildings")}</h2>
              <span className="text-[11px] tabular-nums text-ink-muted">{filteredBuildings.length}</span>
            </div>
            <div className="grid max-h-48 min-h-0 min-w-0 auto-rows-max grid-cols-[minmax(0,1fr)] gap-1 overflow-x-hidden overflow-y-auto overscroll-contain p-0.5 [scrollbar-gutter:stable] xl:max-h-none" aria-label={tr(lang, "Список корпусов кампуса", "Campus buildings")}>
              {filteredBuildings.map((building) => {
                const selected = building.id === buildingId;
                return (
                  <button
                    key={building.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chooseBuilding(building.id)}
                    className={`grid min-h-10 w-full min-w-0 grid-cols-[28px_minmax(0,1fr)] items-center gap-2 rounded-[10px] border px-1.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${selected ? "border-accent bg-selected" : "border-transparent hover:border-glass-border hover:bg-hover"}`}
                  >
                    <span className={`grid size-7 place-items-center rounded-[8px] text-[10px] font-bold ${selected ? "bg-accent-cta text-accent-cta-ink" : "bg-inset text-ink-muted"}`}>{building.code}</span>
                    <span className="grid min-w-0 [overflow-wrap:anywhere]">
                      <span className="text-[11px] font-semibold leading-snug text-ink">{localizedBuilding(building, language)}</span>
                      <span className="text-[10px] leading-snug text-ink-muted">{language === "en" ? building.addressEn : building.addressRu}</span>
                    </span>
                  </button>
                );
              })}
              {filteredBuildings.length === 0 && roomMatches.length === 0 && (
                <p className="rounded-[12px] bg-inset px-3 py-4 text-[12px] text-ink-muted">
                  {tr(lang, "Корпуса и аудитории не найдены.", "No buildings or rooms found.")}
                </p>
              )}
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

        <GlassPanel as="section" className="order-1 lg:order-2 grid min-w-0 content-start gap-3" aria-label={tr(lang, "Карта кампуса и планы этажей", "Campus map and floor plans")}>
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
              <button type="button" aria-pressed={mapView === "floor"} onClick={() => setMapView("floor")} disabled={!hasRooms} className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45 ${mapView === "floor" ? "bg-accent-cta text-accent-cta-ink shadow-cta" : "text-ink-muted hover:bg-hover"}`}>
                <Layers3 className="h-3.5 w-3.5" aria-hidden="true" />{tr(lang, "Этаж", "Floor")}
              </button>
            </div>
          </div>

          {hasRooms && (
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
          ) : currentFloorRooms.length > 0 || floorRoute ? (
            <FloorPlan
              building={selectedBuilding}
              floor={floor}
              rooms={currentFloorRooms}
              destinationId={destination?.id ?? ""}
              route={floorRoute}
              onChooseRoom={chooseDestination}
              lang={language}
            />
          ) : (
            <StateBlock
              variant="empty"
              message={tr(lang, "Для этого этажа нет подтверждённых номеров аудиторий.", "There are no verified room numbers for this floor.")}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
            <p className="text-[11px] text-ink-muted">
              {tr(lang, "Расположение на схеме приблизительное.", "Positions on the map are approximate.")}
            </p>
            <a href={GUIDE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-focus">
              {tr(lang, "Гид кампуса МГТУ", "BMSTU campus guide")}<ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </GlassPanel>

        <GlassPanel as="aside" className="order-3 lg:col-span-2 xl:col-span-1 grid min-w-0 content-start gap-4" aria-label={tr(lang, "Настройка маршрута", "Route planner")}>
          <div className="grid gap-1">
            <h2 className="text-[17px] font-bold text-ink">{tr(lang, "Маршрут по корпусу", "Route inside the building")}</h2>
            {hasRooms && (
              <p className="text-[12px] text-ink-muted">{tr(lang, "Выберите начало и аудиторию назначения.", "Choose a starting point and destination room.")}</p>
            )}
          </div>

          {hasRooms ? (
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
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${index === route.steps.length - 1 ? "bg-success-bg text-success" : "bg-inset text-accent-text"}`}>
                        {step.kind === "elevator" ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> : step.kind === "stairs" ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : step.kind === "arrival" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Footprints className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                      <span className="grid gap-0.5"><span className="text-[11px] font-semibold leading-snug text-ink">{language === "en" ? step.titleEn : step.titleRu}</span><span className="text-[10px] leading-snug text-ink-muted">{language === "en" ? step.detailEn : step.detailRu}</span></span>
                    </li>
                  ))}
                </ol>
              )}

              <div className="rounded-[13px] border border-warning-border/50 bg-warning-bg/30 p-3 text-[10px] leading-relaxed text-ink-muted">
                {tr(lang, "Маршрут и расстояния приблизительные. В корпусе сверяйтесь с указателями.", "The route and distances are approximate. Follow the signs inside the building.")}
              </div>
            </>
          ) : (
            <div className="grid gap-3 rounded-[16px] border border-hairline bg-inset p-4">
              <p className="text-[13px] font-semibold text-ink">{tr(lang, "Внутренний маршрут недоступен", "Indoor routing is unavailable")}</p>
              <p className="text-[12px] leading-relaxed text-ink-muted">{tr(lang, "Для этого корпуса нет подтверждённых номеров аудиторий.", "There are no verified room numbers for this building.")}</p>
              <button type="button" onClick={() => setMapView("campus")} className="btn-glass-pill w-full justify-center"><MapPin className="h-4 w-4" aria-hidden="true" />{tr(lang, "Выбрать другой корпус", "Choose another building")}</button>
            </div>
          )}

          {originRoom && <p className="sr-only">{tr(lang, `Начало маршрута: аудитория ${originRoom.number}`, `Route starts at room ${originRoom.number}`)}</p>}
        </GlassPanel>
      </div>
    </div>
  );
}
