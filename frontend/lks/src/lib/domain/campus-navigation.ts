export type CampusBuildingKind = "academic" | "public" | "residence" | "sport";
export type MapDataStatus = "official" | "generated" | "partial";

export interface CampusBuilding {
  id: string;
  code: string;
  nameRu: string;
  nameEn: string;
  kind: CampusBuildingKind;
  zone: string;
  x: number;
  y: number;
  addressRu: string;
  addressEn: string;
  roomSuffix: string;
  floors: number[];
  floorStatus: MapDataStatus;
  officialRooms: Array<{ floor: number; number: string; nameRu?: string; nameEn?: string }>;
}

export interface CampusRoom {
  id: string;
  buildingId: string;
  floor: number;
  number: string;
  nameRu: string;
  nameEn: string;
  x: number;
  y: number;
  status: MapDataStatus;
}

export interface RouteStep {
  kind: "corridor" | "elevator" | "stairs" | "arrival";
  floor: number;
  titleRu: string;
  titleEn: string;
  detailRu: string;
  detailEn: string;
}

export interface IndoorRoute {
  distanceMeters: number;
  durationMinutes: number;
  steps: RouteStep[];
  pointsByFloor: Record<number, Array<{ x: number; y: number }>>;
}

const floors = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  {
    id: "guk", code: "A1", nameRu: "Главный учебный корпус", nameEn: "Main Academic Building", kind: "academic", zone: "A", x: 16, y: 22,
    addressRu: "2-я Бауманская улица, 5с1", addressEn: "5 bldg. 1, 2nd Baumanskaya Street", roomSuffix: "ю", floors: [1, 2, 3, 4, 5], floorStatus: "official",
    officialRooms: [
      { floor: 1, number: "189а" }, { floor: 1, number: "191" }, { floor: 2, number: "278" },
      { floor: 2, number: "281" }, { floor: 2, number: "291" }, { floor: 3, number: "397" },
      { floor: 3, number: "393" }, { floor: 5, number: "501ю" },
    ],
  },
  {
    id: "mt", code: "A2", nameRu: "Машиностроительные технологии", nameEn: "Mechanical Engineering Technologies", kind: "academic", zone: "A", x: 32, y: 15,
    addressRu: "2-я Бауманская улица, 5/10", addressEn: "5/10, 2nd Baumanskaya Street", roomSuffix: "т", floors: floors(5), floorStatus: "partial",
    officialRooms: [{ floor: 1, number: "120т" }, { floor: 5, number: "522т" }],
  },
  {
    id: "ibm", code: "A3", nameRu: "Инженерный бизнес и менеджмент", nameEn: "Engineering Business and Management", kind: "academic", zone: "A", x: 45, y: 29,
    addressRu: "2-я Бауманская улица, 7", addressEn: "7, 2nd Baumanskaya Street", roomSuffix: "", floors: floors(5), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "himlab", code: "B1", nameRu: "Химическая лаборатория", nameEn: "Chemistry Laboratory", kind: "academic", zone: "B", x: 19, y: 46,
    addressRu: "Бригадирский переулок, 13с1", addressEn: "13 bldg. 1, Brigadirskiy Lane", roomSuffix: "х", floors: floors(4), floorStatus: "partial",
    officialRooms: [{ floor: 2, number: "213х" }],
  },
  {
    id: "quantum", code: "B2", nameRu: "Квантум-парк", nameEn: "Quantum Park", kind: "academic", zone: "B", x: 34, y: 43,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(5), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "fenagoria", code: "B3", nameRu: "Фанагорийский дворец", nameEn: "Fanagoriysky Palace", kind: "public", zone: "B", x: 48, y: 53,
    addressRu: "Бригадирский переулок", addressEn: "Brigadirskiy Lane", roomSuffix: "", floors: [1, 2], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "congress", code: "B4", nameRu: "Конгресс-центр", nameEn: "Congress Center", kind: "public", zone: "B", x: 61, y: 44,
    addressRu: "Бригадирский переулок, 13", addressEn: "13, Brigadirskiy Lane", roomSuffix: "к", floors: [1, 2], floorStatus: "partial",
    officialRooms: [
      { floor: 1, number: "Инженер", nameRu: "Зал «Инженер»", nameEn: "Engineer Hall" },
      { floor: 2, number: "Материя", nameRu: "Зал «Материя»", nameEn: "Matter Hall" },
      { floor: 2, number: "Исследователь", nameRu: "Зал «Исследователь»", nameEn: "Research Hall" },
    ],
  },
  {
    id: "nature", code: "B5", nameRu: "Технологии защиты природы", nameEn: "Environmental Protection Technologies", kind: "academic", zone: "B", x: 76, y: 50,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "materials", code: "B6", nameRu: "Цифровое материаловедение", nameEn: "Digital Materials Science", kind: "academic", zone: "B", x: 88, y: 38,
    addressRu: "Бригадирский переулок, 13", addressEn: "13, Brigadirskiy Lane", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "test-center", code: "B8", nameRu: "Федеральный испытательный центр", nameEn: "Federal Testing Center", kind: "academic", zone: "B", x: 91, y: 59,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(3), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "pish", code: "B9", nameRu: "Передовая инженерная школа", nameEn: "Advanced Engineering School", kind: "academic", zone: "B", x: 68, y: 65,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "medical", code: "C1", nameRu: "Медицинский центр", nameEn: "Medical Center", kind: "public", zone: "C", x: 20, y: 57,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(3), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "bmt", code: "C2", nameRu: "Центр биомедицинских систем и технологий", nameEn: "Biomedical Systems and Technologies Center", kind: "academic", zone: "C", x: 36, y: 74,
    addressRu: "Бригадирский переулок", addressEn: "Brigadirskiy Lane", roomSuffix: "бм", floors: floors(5), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "robotics", code: "C3", nameRu: "Роботоцентр", nameEn: "Robotics Center", kind: "academic", zone: "C", x: 52, y: 72,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "lipgart", code: "C5", nameRu: "Липгарт", nameEn: "Lipgart Building", kind: "academic", zone: "C", x: 69, y: 80,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "nts", code: "C6", nameRu: "НТС", nameEn: "Scientific and Technical Center", kind: "academic", zone: "C", x: 85, y: 74,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: floors(4), floorStatus: "generated", officialRooms: [],
  },
  {
    id: "energy", code: "D1", nameRu: "Энергомашиностроение", nameEn: "Power Engineering Building", kind: "academic", zone: "D", x: 34, y: 24,
    addressRu: "Лефортовская набережная, 1", addressEn: "1, Lefortovskaya Embankment", roomSuffix: "э", floors: floors(5), floorStatus: "partial", officialRooms: [],
  },
  {
    id: "sm", code: "D2", nameRu: "Специальное машиностроение", nameEn: "Special Engineering Building", kind: "academic", zone: "D", x: 65, y: 21,
    addressRu: "Госпитальный переулок, 10", addressEn: "10, Gospitalny Lane", roomSuffix: "м", floors: floors(5), floorStatus: "partial", officialRooms: [],
  },
  {
    id: "ulc", code: "E1", nameRu: "Учебно-лабораторный корпус", nameEn: "Academic Laboratory Building", kind: "academic", zone: "E", x: 46, y: 39,
    addressRu: "Рубцовская набережная, 2/18", addressEn: "2/18, Rubtsovskaya Embankment", roomSuffix: "л", floors: floors(11), floorStatus: "partial",
    officialRooms: [
      { floor: 2, number: "212л" }, { floor: 2, number: "220л", nameRu: "Конференц-зал", nameEn: "Conference Hall" },
      { floor: 2, number: "222л" }, { floor: 5, number: "544л" }, { floor: 6, number: "617л" },
    ],
  },
  {
    id: "dorm-1", code: "C4", nameRu: "Общежитие № 1", nameEn: "Dormitory No. 1", kind: "residence", zone: "C", x: 22, y: 86,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-10", code: "D3", nameRu: "Общежитие № 10", nameEn: "Dormitory No. 10", kind: "residence", zone: "D", x: 83, y: 27,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-11", code: "D4", nameRu: "Общежитие № 11", nameEn: "Dormitory No. 11", kind: "residence", zone: "D", x: 15, y: 36,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-16", code: "E2", nameRu: "Общежитие № 16", nameEn: "Dormitory No. 16", kind: "residence", zone: "E", x: 70, y: 47,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-17", code: "E3", nameRu: "Общежитие № 17", nameEn: "Dormitory No. 17", kind: "residence", zone: "E", x: 83, y: 25,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-18", code: "E4", nameRu: "Общежитие № 18", nameEn: "Dormitory No. 18", kind: "residence", zone: "E", x: 18, y: 75,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "spectrum", code: "F1", nameRu: "Общежитие «Спектр»", nameEn: "Spectrum Dormitory", kind: "residence", zone: "F", x: 20, y: 34,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "strelka", code: "F2", nameRu: "Общежитие «Стрела»", nameEn: "Strelka Dormitory", kind: "residence", zone: "F", x: 40, y: 29,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "sports", code: "F3", nameRu: "Спортивный комплекс", nameEn: "Sports Complex", kind: "sport", zone: "F", x: 63, y: 40,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "dorm-2", code: "F4", nameRu: "Общежитие № 2", nameEn: "Dormitory No. 2", kind: "residence", zone: "F", x: 79, y: 60,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
  {
    id: "stadium", code: "G", nameRu: "Стадион «Металлург»", nameEn: "Metallurg Stadium", kind: "sport", zone: "G", x: 54, y: 68,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomSuffix: "", floors: [], floorStatus: "generated", officialRooms: [],
  },
];

export const NAVIGABLE_BUILDINGS = CAMPUS_BUILDINGS.filter(
  (building) => building.kind === "academic" || building.kind === "public",
);

export const INITIAL_BUILDING_ID = "guk";

export function getCampusBuilding(id: string): CampusBuilding {
  return CAMPUS_BUILDINGS.find((building) => building.id === id) ?? CAMPUS_BUILDINGS[0];
}

export function getCampusRooms(building: CampusBuilding, floor: number): CampusRoom[] {
  const actual = building.officialRooms
    .filter((room) => room.floor === floor)
    .map((room, index): CampusRoom => ({
      id: `${building.id}-${room.number}`,
      buildingId: building.id,
      floor,
      number: room.number,
      nameRu: room.nameRu ?? `Аудитория ${room.number}`,
      nameEn: room.nameEn ?? `Room ${room.number}`,
      x: 230 + (index % 6) * 102,
      y: index < 6 ? 150 : 470,
      status: "official",
    }));

  const roomSuffix = building.roomSuffix;
  const generated = Array.from({ length: 10 }, (_, index): CampusRoom => {
    const row = index < 5 ? 0 : 1;
    const column = index % 5;
    const number = `${floor}${String(index + 1).padStart(2, "0")}${roomSuffix}`;
    return {
      id: `${building.id}-${number}`,
      buildingId: building.id,
      floor,
      number,
      nameRu: `Аудитория ${number}`,
      nameEn: `Room ${number}`,
      x: 215 + column * 120,
      y: row === 0 ? 150 : 470,
      status: "generated",
    };
  });

  const knownIds = new Set(actual.map((room) => room.id));
  return [...actual, ...generated.filter((room) => !knownIds.has(room.id))];
}

interface RouteNode {
  id: string;
  floor: number;
  x: number;
  y: number;
  kind: "room" | "corridor" | "elevator" | "stairs" | "entrance";
  room?: CampusRoom;
}

interface RouteEdge {
  from: string;
  to: string;
  meters: number;
  mode: "walk" | "elevator" | "stairs";
}

export function findIndoorRoute(
  building: CampusBuilding,
  floorRooms: CampusRoom[],
  fromRoomId: string | null,
  toRoomId: string,
  stepFree: boolean,
): IndoorRoute | null {
  if (!building.floors.length) return null;
  const nodes: RouteNode[] = [];
  const edges: RouteEdge[] = [];
  const floorLevels = building.floors;

  for (const floor of floorLevels) {
    nodes.push(
      { id: `hall-${floor}`, floor, x: 520, y: 320, kind: "corridor" },
      { id: `lift-${floor}`, floor, x: 855, y: 320, kind: "elevator" },
      { id: `stairs-${floor}`, floor, x: 170, y: 320, kind: "stairs" },
    );
    edges.push(
      { from: `hall-${floor}`, to: `lift-${floor}`, meters: 16, mode: "walk" },
      { from: `hall-${floor}`, to: `stairs-${floor}`, meters: 13, mode: "walk" },
    );
  }

  for (let index = 0; index < floorLevels.length - 1; index += 1) {
    const floor = floorLevels[index];
    const nextFloor = floorLevels[index + 1];
    edges.push(
      { from: `lift-${floor}`, to: `lift-${nextFloor}`, meters: 21, mode: "elevator" },
      { from: `stairs-${floor}`, to: `stairs-${nextFloor}`, meters: 14, mode: "stairs" },
    );
  }

  for (const room of floorRooms) {
    const id = `room-${room.id}`;
    nodes.push({ id, floor: room.floor, x: room.x, y: room.y, kind: "room", room });
    edges.push({ from: id, to: `hall-${room.floor}`, meters: Math.max(5, Math.round((Math.abs(room.x - 520) + Math.abs(room.y - 320)) / 12)), mode: "walk" });
  }

  const entranceFloor = floorLevels[0];
  nodes.push({ id: "entrance", floor: entranceFloor, x: 520, y: 570, kind: "entrance" });
  edges.push(
    { from: "entrance", to: `hall-${entranceFloor}`, meters: 18, mode: "walk" },
    { from: "entrance", to: `lift-${entranceFloor}`, meters: 25, mode: "walk" },
    { from: "entrance", to: `stairs-${entranceFloor}`, meters: 20, mode: "walk" },
  );

  const startId = fromRoomId ? `room-${fromRoomId}` : "entrance";
  const destinationId = `room-${toRoomId}`;
  if (!nodes.some((node) => node.id === startId) || !nodes.some((node) => node.id === destinationId)) return null;

  const adjacency = new Map<string, RouteEdge[]>();
  for (const edge of edges) {
    if (stepFree && edge.mode === "stairs") continue;
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), edge]);
    adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), { ...edge, from: edge.to, to: edge.from }]);
  }

  const distances = new Map<string, number>([[startId, 0]]);
  const previous = new Map<string, { nodeId: string; edge: RouteEdge }>();
  const pending = new Set(nodes.map((node) => node.id));
  while (pending.size) {
    let current: string | undefined;
    for (const id of pending) {
      if (distances.has(id) && (current === undefined || distances.get(id)! < distances.get(current)!)) current = id;
    }
    if (!current || current === destinationId) break;
    pending.delete(current);
    for (const edge of adjacency.get(current) ?? []) {
      const nextDistance = distances.get(current)! + edge.meters;
      if (nextDistance < (distances.get(edge.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(edge.to, nextDistance);
        previous.set(edge.to, { nodeId: current, edge });
      }
    }
  }

  if (!distances.has(destinationId)) return null;
  const pathEdges: RouteEdge[] = [];
  const pathNodeIds = [destinationId];
  let cursor = destinationId;
  while (cursor !== startId) {
    const entry = previous.get(cursor);
    if (!entry) return null;
    pathEdges.unshift(entry.edge);
    pathNodeIds.unshift(entry.nodeId);
    cursor = entry.nodeId;
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const pointsByFloor: IndoorRoute["pointsByFloor"] = {};
  for (const id of pathNodeIds) {
    const node = byId.get(id)!;
    const points = pointsByFloor[node.floor] ?? [];
    if (!points.some((point) => point.x === node.x && point.y === node.y)) points.push({ x: node.x, y: node.y });
    pointsByFloor[node.floor] = points;
  }

  const steps: RouteStep[] = [];
  const firstRoom = fromRoomId ? floorRooms.find((room) => room.id === fromRoomId) : undefined;
  steps.push({
    kind: "corridor", floor: firstRoom?.floor ?? entranceFloor,
    titleRu: firstRoom ? `Выйдите из аудитории ${firstRoom.number}` : "Начните от главного входа",
    titleEn: firstRoom ? `Leave room ${firstRoom.number}` : "Start at the main entrance",
    detailRu: firstRoom ? "Идите к центральному коридору" : "Пройдите в центральный холл",
    detailEn: firstRoom ? "Head to the central corridor" : "Walk into the central hall",
  });

  for (const edge of pathEdges) {
    if (edge.mode === "elevator") {
      const target = byId.get(edge.to)!;
      steps.push({ kind: "elevator", floor: target.floor, titleRu: `Поднимитесь на ${target.floor} этаж`, titleEn: `Take the lift to floor ${target.floor}`, detailRu: "Лифт соединяет этажи по прямому маршруту", detailEn: "The lift connects the floors directly" });
    } else if (edge.mode === "stairs") {
      const target = byId.get(edge.to)!;
      steps.push({ kind: "stairs", floor: target.floor, titleRu: `Поднимитесь по лестнице на ${target.floor} этаж`, titleEn: `Take the stairs to floor ${target.floor}`, detailRu: "Следуйте указателям на этаже", detailEn: "Follow the floor signs" });
    }
  }

  const destination = floorRooms.find((room) => room.id === toRoomId)!;
  steps.push({
    kind: "arrival", floor: destination.floor,
    titleRu: `Аудитория ${destination.number}`, titleEn: `Room ${destination.number}`,
    detailRu: `Идите по коридору к двери «${destination.number}»`, detailEn: `Follow the corridor to door “${destination.number}”`,
  });

  const distanceMeters = distances.get(destinationId)!;
  return { distanceMeters, durationMinutes: Math.max(1, Math.ceil(distanceMeters / 55)), steps, pointsByFloor };
}
