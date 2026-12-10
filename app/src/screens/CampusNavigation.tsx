import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Path, Polyline, Text as SvgText } from "react-native-svg";
import { ApiError } from "../api/client";
import {
  calculateRoutingPath, loadRoutingCampuses, loadRoutingMap, loadRoutingOverview, loadRoutingPlaces,
  type RoutingMap, type RoutingPath, type RoutingPlace,
} from "../api/routing";
import { useResource, useSettings } from "../state";
import { Button, Card, Data, Entry, ErrorState, Field, Label, Page, Row, Toggle, usePalette } from "../ui";

type Directions =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; path: RoutingPath; step: number }
  | { status: "error"; error: unknown };

export function CampusNavigation() {
  const { api, t, lang } = useSettings();
  const campuses = useResource(() => loadRoutingCampuses(api), lang);
  const [campusId, setCampusId] = useState("");
  const selected = campuses.data?.find((item) => item.id === campusId) ?? campuses.data?.[0];

  useEffect(() => {
    if (!campusId && campuses.data?.length) setCampusId(campuses.data[0].id);
  }, [campusId, campuses.data]);

  return <Page>
    <Label kind="title">{t("Навигация по кампусу", "Campus navigation")}</Label>
    <Card title={t("Кампус", "Campus")}>
      <Data resource={campuses} empty={t("Карты кампусов пока не опубликованы.", "Campus maps have not been published yet.")}>
        {(list) => <Row>{list.map((item) => <Button key={item.id} label={item.name[lang]}
          selected={item.id === selected?.id} onPress={() => setCampusId(item.id)} />)}</Row>}
      </Data>
    </Card>
    {Boolean(selected) && selected && <CampusWorkspace key={selected.id} campusId={selected.id} />}
  </Page>;
}

function CampusWorkspace({ campusId }: { campusId: string }) {
  const { api, t, lang } = useSettings();
  const overview = useResource(() => loadRoutingOverview(api, campusId), `${campusId}:${lang}`);
  const [buildingId, setBuildingId] = useState("");
  const [floorId, setFloorId] = useState("");
  const [mapOverride, setMapOverride] = useState("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<RoutingPlace>();
  const [from, setFrom] = useState<RoutingPlace>();
  const [to, setTo] = useState<RoutingPlace>();
  const [stepFree, setStepFree] = useState(false);
  const [directions, setDirections] = useState<Directions>({ status: "idle" });

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim().normalize().toUpperCase()), 250);
    return () => clearTimeout(timer);
  }, [queryInput]);

  const campus = overview.data;
  const building = campus?.buildings.find((item) => item.id === buildingId);
  const floor = building?.floors.find((item) => item.id === floorId);
  const mapId = mapOverride || floor?.mapId || campus?.mapId || "";
  const map = useResource(() => loadRoutingMap(api, { id: campus!.id, revisionId: campus!.revisionId }, mapId),
    `${campus?.revisionId ?? ""}:${mapId}:${lang}`, Boolean(campus && mapId));
  const cursor = cursorStack.at(-1);
  const places = useResource(() => loadRoutingPlaces(api, {
    id: campus!.id,
    revisionId: campus!.revisionId,
  }, {
    query: query || undefined,
    buildingId: buildingId || undefined,
    floorId: floorId || undefined,
    cursor,
  }),
  `${campus?.revisionId ?? ""}:${query}:${buildingId}:${floorId}:${cursor ?? ""}:${lang}`,
  Boolean(campus));

  const campusRoute = useMemo(() => directions.status === "ready" ? directions.path : undefined, [directions]);
  const currentStep = directions.status === "ready" ? directions.path.steps[directions.step] : undefined;

  function resetRoute() {
    setDirections({ status: "idle" });
  }

  function reloadSnapshot() {
    setDirections({ status: "idle" });
    setMapOverride("");
    setBuildingId("");
    setFloorId("");
    setSelectedPlace(undefined);
    setFrom(undefined);
    setTo(undefined);
    overview.retry();
  }

  function showBuilding(id: string) {
    setBuildingId(id);
    setFloorId("");
    setMapOverride("");
    setSelectedPlace(undefined);
    setCursorStack([]);
    resetRoute();
  }

  function showFloor(id: string) {
    setFloorId(id);
    setMapOverride("");
    setSelectedPlace(undefined);
    setCursorStack([]);
    resetRoute();
  }

  function showMap(id: string) {
    if (!campus) return;
    if (id === campus.mapId) {
      setBuildingId("");
      setFloorId("");
      setMapOverride(id);
      return;
    }
    const owner = campus.buildings.find((item) => item.floors.some((itemFloor) => itemFloor.mapId === id));
    if (owner) {
      setBuildingId(owner.id);
      setFloorId(owner.floors.find((itemFloor) => itemFloor.mapId === id)?.id ?? "");
      setMapOverride(id);
    }
  }

  function choosePlace(place: RoutingPlace) {
    const owner = campus?.buildings.find((item) => item.id === place.buildingId);
    const placeFloor = owner?.floors.find((item) => item.id === place.floorId);
    setSelectedPlace(place);
    setBuildingId(place.buildingId);
    setFloorId(place.floorId);
    setMapOverride(placeFloor?.mapId ?? "");
    resetRoute();
  }

  async function calculate() {
    if (!campus || !from || !to) return;
    setDirections({ status: "loading" });
    try {
      const path = await calculateRoutingPath(api, { id: campus.id, revisionId: campus.revisionId }, from.id, to.id, stepFree);
      setDirections({ status: "ready", path, step: 0 });
      if (path.steps[0]) showMap(path.steps[0].mapId);
    } catch (error) {
      setDirections({ status: "error", error });
    }
  }

  function nextStep() {
    if (directions.status !== "ready") return;
    const next = directions.step + 1;
    const step = directions.path.steps[next];
    if (!step) return;
    setDirections({ ...directions, step: next });
    showMap(step.targetMapId ?? step.mapId);
  }

  function selectDestination(place: RoutingPlace) {
    setTo(place);
    setSelectedPlace(place);
    if (!from) {
      const entrance = campus?.buildings.find((item) => item.id === place.buildingId)?.mainEntrance;
      if (entrance?.canRoute) setFrom(entrance);
    }
    resetRoute();
  }

  const routingMessage = (error: unknown) => {
    if (error instanceof ApiError) {
      if (error.code === "map_revision_changed" || error.status === 409)
        return t("Карта обновилась. Загрузите новую версию.", "The map has changed. Load the latest version.");
      if (error.code === "route_unavailable" || error.status === 422)
        return t("Для этих точек по выбранному профилю нет проверенного маршрута.", "There is no verified route for these points and this profile.");
      if (error.code === "authentication_required" || error.code === "unauthorized")
        return t("Войдите в личный кабинет, чтобы открыть карты кампуса.", "Sign in to the portal to open campus maps.");
      if (error.status === 404)
        return t("Опубликованная карта не найдена.", "The published map could not be found.");
    }
    return t("Навигация временно недоступна. Повторите попытку.", "Navigation is temporarily unavailable. Try again.");
  };

  if (overview.loading || overview.error) return <View style={{ gap: 8 }}>
    {overview.loading && <Label kind="muted">{t("Загружаем карту кампуса…", "Loading the campus map…")}</Label>}
    {overview.error != null && <>
      <ErrorState error={routingMessage(overview.error)} />
      <Button label={t("Обновить", "Reload")} onPress={overview.retry} />
    </>}
  </View>;
  if (!campus) return <Label kind="muted">{t("Карта не опубликована.", "No campus map is published.")}</Label>;

  return <View style={{ gap: 12 }}>
    <Label kind="heading">{campus.name[lang]}</Label>
    <Card title={t("Где искать", "Find a place")}>
      <Field label={t("Корпус или аудитория", "Building or room")} value={queryInput} onChangeText={(value) => {
        setQueryInput(value);
        setCursorStack([]);
      }} maxLength={180} />
      <Label kind="muted">{t("Корпуса", "Buildings")}</Label>
      <Row>
        <Button label={t("Весь кампус", "All campus")} selected={!buildingId}
          onPress={() => showBuilding("")} />
        {campus.buildings.map((item) => <Button key={item.id} label={item.code || item.name[lang]}
          selected={item.id === buildingId} onPress={() => showBuilding(item.id)} />)}
      </Row>
      {Boolean(building?.floors.length) && building && <>
        <Label kind="muted">{t("Этаж", "Floor")}</Label>
        <Row>{building.floors.map((item) => <Button key={item.id} label={item.label[lang]}
          selected={item.id === floorId} onPress={() => showFloor(item.id)} />)}</Row>
      </>}
      <Data resource={places} empty={t("Помещения не найдены.", "No rooms found.")}>
        {(page) => <>
          {page.items.map((place) => {
            const owner = campus.buildings.find((item) => item.id === place.buildingId);
            return <Entry key={place.id} title={place.name[lang]}
              detail={`${owner?.code ?? ""}${place.code ? ` · ${place.code}` : ""}`}
              onPress={() => choosePlace(place)} />;
          })}
          {(cursorStack.length > 0 || page.nextCursor) && <Row>
            <Button label={t("Назад", "Previous")} disabled={!cursorStack.length}
              onPress={() => setCursorStack((current) => current.slice(0, -1))} />
            <Button label={t("Далее", "Next")} disabled={!page.nextCursor}
              onPress={() => { if (page.nextCursor) setCursorStack((current) => [...current, page.nextCursor!]); }} />
          </Row>}
        </>}</Data>
    </Card>

    {Boolean(selectedPlace) && selectedPlace && <Card title={selectedPlace.name[lang]}>
      {selectedPlace.canRoute ? <Row>
        <Button label={t("Начать отсюда", "Start here")} onPress={() => {
          setFrom(selectedPlace);
          resetRoute();
        }} />
        <Button primary label={t("Проложить сюда", "Set as destination")} onPress={() => selectDestination(selectedPlace)} />
      </Row> : <Label kind="muted">{t("Помещение есть в каталоге. Проходы ещё проверяются.", "This place is listed. Its routes are awaiting verification.")}</Label>}
    </Card>}

    <Card title={t("План кампуса", "Campus map")}>
      {!!building && Boolean(building.address) && building.address && <Label kind="muted">{building.address[lang]}</Label>}
      {!!building && !building.hasRoutes && <Label kind="muted">{t("Для этого корпуса пока нет проверенных маршрутов.", "Verified routes for this building have not been published yet.")}</Label>}
      {!mapId && <Label kind="muted">{t("План пока не опубликован.", "This map has not been published yet.")}</Label>}
      {!!mapId && map.loading && <Label kind="muted">{t("Загружаем план…", "Loading the map…")}</Label>}
      {!!mapId && map.error != null && <ErrorState error={routingMessage(map.error)} retry={() => {
        if (map.error instanceof ApiError && map.error.code === "map_revision_changed") reloadSnapshot();
        else map.retry();
      }} />}
      {!!mapId && Boolean(map.data) && map.data && <RoutingMapView map={map.data} path={campusRoute}
          segmentIndex={currentStep?.segmentIndex ?? null} buildingId={buildingId}
          placeId={selectedPlace?.id} lang={lang} onBuilding={showBuilding} onPlace={choosePlace} />}
    </Card>

    <Card title={t("Маршрут", "Route")}>
      <Entry title={t("Откуда", "From")} detail={from?.name[lang] ?? t("Выберите точку старта", "Choose a starting point")} />
      <Entry title={t("Куда", "To")} detail={to?.name[lang] ?? t("Выберите место назначения", "Choose a destination")} />
      {Boolean(from && to) && from && to && <Button label={t("Поменять местами", "Swap points")} onPress={() => {
        setFrom(to);
        setTo(from);
        resetRoute();
      }} />}
      <Toggle label={t("Без лестниц", "Step-free route")} value={stepFree} onChange={(value) => {
        setStepFree(value);
        resetRoute();
      }} />
      <Button primary label={t("Построить маршрут", "Calculate route")}
        disabled={!from || !to || directions.status === "loading"}
        onPress={() => void calculate()} />
      {directions.status === "loading" && <Label kind="muted">{t("Строим маршрут…", "Calculating route…")}</Label>}
      {directions.status === "error" && <>
        <ErrorState error={routingMessage(directions.error)} />
        {directions.error instanceof ApiError && directions.error.code === "map_revision_changed" &&
          <Button label={t("Обновить карту", "Reload map")} onPress={reloadSnapshot} />}
      </>}
      {directions.status === "ready" && Boolean(currentStep) && currentStep && <>
        <Label kind="accent">{`${Math.round(directions.path.distanceMeters)} ${t("м", "m")} · ${Math.max(1, Math.round(directions.path.durationSeconds / 60))} ${t("мин", "min")}`}</Label>
        <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
          <Label kind="muted">{t("Следующий шаг", "Next step")} · {directions.step + 1}/{directions.path.steps.length}</Label>
          <Label kind="heading">{stepText(currentStep, lang, t)}</Label>
        </View>
        {directions.step < directions.path.steps.length - 1 && <Button label={t("Следующий шаг", "Next step")}
          onPress={nextStep} />}
        {directions.step === directions.path.steps.length - 1 && <Label kind="accent">{t("Маршрут завершён", "Route complete")}</Label>}
      </>}
    </Card>
  </View>;
}

function stepText(step: RoutingPath["steps"][number], lang: "ru" | "en", t: (ru: string, en: string) => string) {
  const floor = step.targetFloor?.[lang];
  const place = step.place?.[lang] ?? "";
  switch (step.kind) {
    case "start": return t(`Начните отсюда: ${place}`, `Start here: ${place}`);
    case "continue": return t("Следуйте по линии на плане.", "Follow the marked path.");
    case "stairs": return t(`Поднимитесь по лестнице${floor ? ` → ${floor}` : ""}`, `Take the stairs${floor ? ` → ${floor}` : ""}`);
    case "elevator": return t(`Поднимитесь на лифте${floor ? ` → ${floor}` : ""}`, `Take the lift${floor ? ` → ${floor}` : ""}`);
    case "entrance": return floor
      ? t(`Войдите в корпус → ${floor}`, `Enter the building → ${floor}`)
      : t("Выйдите из корпуса.", "Exit the building.");
    case "passage": return t(`Пройдите в соседний корпус${floor ? ` → ${floor}` : ""}`, `Cross to the other building${floor ? ` → ${floor}` : ""}`);
    case "arrive": return t(`Вы на месте: ${place}`, `You have arrived: ${place}`);
  }
}

function RoutingMapView({ map, path, segmentIndex, buildingId, placeId, lang, onBuilding, onPlace }: {
  map: RoutingMap;
  path?: RoutingPath;
  segmentIndex: number | null;
  buildingId: string;
  placeId?: string;
  lang: "ru" | "en";
  onBuilding: (id: string) => void;
  onPlace: (place: RoutingPlace) => void;
}) {
  const p = usePalette();
  const radius = Math.max(map.width, map.height) / 55;
  const height = Math.min(380, Math.max(220, 320 * map.height / map.width));
  return <View style={{ gap: 8 }}>
    {map.quality === "schematic" && <Label kind="muted">{lang === "ru" ? "Схема без масштаба" : "Schematic map"}</Label>}
    <View style={{ overflow: "hidden", borderRadius: 18, borderWidth: 1, borderColor: p.edge, backgroundColor: p.inset }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${map.width} ${map.height}`}
        accessibilityRole="image" accessibilityLabel={map.kind === "campus"
          ? lang === "ru" ? "Карта кампуса" : "Campus map"
          : lang === "ru" ? "План этажа" : "Floor plan"}>
        {map.features.map((feature) => {
          const selected = feature.buildingId === buildingId || feature.place?.id === placeId;
          const fill = selected ? p.selected : p.glass;
          const stroke = selected ? p.cta : p.edge;
          const onPress = feature.place ? () => onPlace(feature.place!)
            : feature.buildingId ? () => onBuilding(feature.buildingId!) : undefined;
          return <G key={feature.id} onPress={onPress} accessibilityRole={onPress ? "button" : undefined}
            accessibilityLabel={feature.place?.name[lang] ?? feature.label?.[lang] ?? undefined}>
            {feature.geometry.type === "point" ? <Circle cx={feature.geometry.coordinates[0]} cy={feature.geometry.coordinates[1]}
              r={radius} fill={fill} stroke={stroke} strokeWidth={radius / 7} />
              : feature.geometry.type === "line" ? <Polyline points={feature.geometry.coordinates.map((point) => point.join(",")).join(" ")}
                fill="none" stroke={stroke} strokeWidth={radius / 7} />
                : <Path d={feature.geometry.coordinates.map((ring) => `M${ring.map((point) => point.join(" ")).join("L")}Z`).join("")}
                  fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth={radius / 7} />}
            {feature.label !== null && feature.labelPoint !== null && <SvgText x={feature.labelPoint.x} y={feature.labelPoint.y}
              textAnchor="middle" alignmentBaseline="central" fill={p.ink} fontSize={radius * 0.88} fontWeight="700">
              {feature.label[lang]}
            </SvgText>}
          </G>;
        })}
        {path?.segments.map((segment, index) => segment.kind === "line" && segment.mapId === map.id
          ? <Polyline key={`route-${index}`} pointerEvents="none"
              points={segment.points.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none" stroke={p.cta} strokeWidth={index === segmentIndex ? 5 : 3}
              strokeLinecap="round" strokeLinejoin="round" />
          : null)}
      </Svg>
    </View>
  </View>;
}
