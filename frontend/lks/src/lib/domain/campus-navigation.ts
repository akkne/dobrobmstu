import { TIMETABLE_ROOMS } from "./campus-room-directory";

type CampusBuildingKind = "academic" | "public";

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
  floors: number[];
  roomCounts: readonly number[];
  roomSuffix?: string;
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

const buildingDirectory: Omit<CampusBuilding, "floors">[] = [
  {
    id: "guk", code: "A1", nameRu: "Главный учебный корпус", nameEn: "Main Academic Building", kind: "academic", zone: "A", x: 763, y: 358,
    addressRu: "2-я Бауманская улица, 5с1", addressEn: "5 bldg. 1, 2nd Baumanskaya Street", roomCounts: [26, 26, 38, 34, 25, 6, 6, 6, 6, 6, 6],
    officialRooms: [
      { floor: 1, number: "189а" }, { floor: 1, number: "191" },
      { floor: 2, number: "219" }, { floor: 2, number: "225" }, { floor: 2, number: "278" },
      { floor: 2, number: "281" }, { floor: 2, number: "291" },
      { floor: 3, number: "345" }, { floor: 3, number: "384" }, { floor: 3, number: "386" },
      { floor: 3, number: "388" }, { floor: 3, number: "390" }, { floor: 3, number: "393" }, { floor: 3, number: "397" },
      { floor: 4, number: "406ю" }, { floor: 4, number: "413ю" }, { floor: 4, number: "417ю" },
      { floor: 4, number: "419ю" }, { floor: 4, number: "423ю" }, { floor: 4, number: "424ю" },
      { floor: 4, number: "425ю" }, { floor: 4, number: "427ю" }, { floor: 4, number: "429ю" },
      { floor: 4, number: "420" }, { floor: 4, number: "422" }, { floor: 4, number: "424" },
      { floor: 4, number: "426" }, { floor: 4, number: "428" }, { floor: 4, number: "430" },
      { floor: 4, number: "432" },
      { floor: 5, number: "501ю" },
    ],
  },
  {
    id: "mt", code: "A2", nameRu: "Машиностроительные технологии", nameEn: "Mechanical Engineering Technologies", kind: "academic", zone: "A", x: 874, y: 380,
    addressRu: "2-я Бауманская улица, 5/10", addressEn: "5/10, 2nd Baumanskaya Street", roomCounts: [8, 10, 12, 16, 18], roomSuffix: "т",
    officialRooms: [{ floor: 1, number: "120т" }, { floor: 5, number: "522т" }],
  },
  {
    id: "ibm", code: "A3", nameRu: "Инженерный бизнес и менеджмент", nameEn: "Engineering Business and Management", kind: "academic", zone: "A", x: 942, y: 431,
    addressRu: "2-я Бауманская улица, 7", addressEn: "7, 2nd Baumanskaya Street", roomCounts: [9, 11, 12, 10, 7], officialRooms: [],
  },
  {
    id: "himlab", code: "B1", nameRu: "Химическая лаборатория", nameEn: "Chemistry Laboratory", kind: "academic", zone: "B", x: 586, y: 455,
    addressRu: "Бригадирский переулок, 13с1", addressEn: "13 bldg. 1, Brigadirskiy Lane", roomCounts: [9, 13, 11], roomSuffix: "х",
    officialRooms: [{ floor: 2, number: "213х" }],
  },
  {
    id: "quantum", code: "B2", nameRu: "Квантум-парк", nameEn: "Quantum Park", kind: "academic", zone: "B", x: 659, y: 445,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [8, 10, 11, 8, 7], officialRooms: [],
  },
  {
    id: "congress", code: "B4", nameRu: "Конгресс-центр", nameEn: "Congress Center", kind: "public", zone: "B", x: 743, y: 481,
    addressRu: "Бригадирский переулок, 13", addressEn: "13, Brigadirskiy Lane", roomCounts: [4, 2, 1, 1, 3, 3], roomSuffix: "к",
    officialRooms: [
      { floor: 1, number: "Инженер", nameRu: "Зал «Инженер»", nameEn: "Engineer Hall" },
      { floor: 2, number: "Материя", nameRu: "Зал «Материя»", nameEn: "Matter Hall" },
      { floor: 2, number: "Исследователь", nameRu: "Зал «Исследователь»", nameEn: "Research Hall" },
      { floor: 5, number: "521к" }, { floor: 5, number: "532к" }, { floor: 6, number: "618к" },
    ],
  },
  {
    id: "nature", code: "B5", nameRu: "Технологии защиты природы", nameEn: "Environmental Protection Technologies", kind: "academic", zone: "B", x: 819, y: 487,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [8, 12, 9, 7], officialRooms: [],
  },
  {
    id: "materials", code: "B6", nameRu: "Цифровое материаловедение", nameEn: "Digital Materials Science", kind: "academic", zone: "B", x: 888, y: 504,
    addressRu: "Бригадирский переулок, 13", addressEn: "13, Brigadirskiy Lane", roomCounts: [8, 10, 10, 7], officialRooms: [],
  },
  {
    id: "test-center", code: "B8", nameRu: "Федеральный испытательный центр", nameEn: "Federal Testing Center", kind: "academic", zone: "B", x: 944, y: 562,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [8, 6, 6], officialRooms: [],
  },
  {
    id: "pish", code: "B9", nameRu: "Передовая инженерная школа", nameEn: "Advanced Engineering School", kind: "academic", zone: "B", x: 738, y: 556,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [8, 10, 12, 8], officialRooms: [],
  },
  {
    id: "bmt", code: "C2", nameRu: "Центр биомедицинских систем и технологий", nameEn: "Biomedical Systems and Technologies Center", kind: "academic", zone: "C", x: 592, y: 551,
    addressRu: "Бригадирский переулок", addressEn: "Brigadirskiy Lane", roomCounts: [8, 9, 11, 10, 7], roomSuffix: "бм", officialRooms: [],
  },
  {
    id: "robotics", code: "C3", nameRu: "Роботоцентр", nameEn: "Robotics Center", kind: "academic", zone: "C", x: 664, y: 519,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [8, 9, 10, 8], officialRooms: [],
  },
  {
    id: "lipgart", code: "C5", nameRu: "Липгарт", nameEn: "Lipgart Building", kind: "academic", zone: "C", x: 519, y: 519,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [6, 8, 9, 7], officialRooms: [],
  },
  {
    id: "nts", code: "C6", nameRu: "НТС", nameEn: "Scientific and Technical Center", kind: "academic", zone: "C", x: 857, y: 566,
    addressRu: "Кампус на Яузе", addressEn: "Yauza Campus", roomCounts: [7, 9, 10, 8], officialRooms: [],
  },
  {
    id: "energy", code: "D1", nameRu: "Энергомашиностроение", nameEn: "Power Engineering Building", kind: "academic", zone: "D", x: 462, y: 308,
    addressRu: "Лефортовская набережная, 1", addressEn: "1, Lefortovskaya Embankment", roomCounts: [8, 11, 10, 11, 8], roomSuffix: "э", officialRooms: [],
  },
  {
    id: "sm", code: "D2", nameRu: "Специальное машиностроение", nameEn: "Special Engineering Building", kind: "academic", zone: "D", x: 362, y: 284,
    addressRu: "Госпитальный переулок, 10", addressEn: "10, Gospitalny Lane", roomCounts: [9, 10, 11, 10, 8, 8], roomSuffix: "м", officialRooms: [],
  },
  {
    id: "ulc", code: "E1", nameRu: "Учебно-лабораторный корпус", nameEn: "Academic Laboratory Building", kind: "academic", zone: "E", x: 214, y: 246,
    addressRu: "Рубцовская набережная, 2/18", addressEn: "2/18, Rubtsovskaya Embankment", roomCounts: [9, 18, 14, 16, 15, 22, 18, 16, 14, 13, 22], roomSuffix: "л",
    officialRooms: [
      { floor: 2, number: "212л" }, { floor: 2, number: "220л", nameRu: "Конференц-зал", nameEn: "Conference Hall" },
      { floor: 2, number: "222л" }, { floor: 5, number: "544л" }, { floor: 6, number: "617л" },
    ],
  },
];

export const CAMPUS_BUILDINGS: CampusBuilding[] = buildingDirectory.map((building) => ({
  ...building,
  floors: building.roomCounts.map((_, index) => index + 1),
}));

export const INITIAL_BUILDING_ID = "guk";

export function getCampusBuilding(id: string): CampusBuilding {
  return CAMPUS_BUILDINGS.find((building) => building.id === id) ?? CAMPUS_BUILDINGS[0];
}

export const CAMPUS_CORRIDOR_Y = 320;
export const CAMPUS_ROOM_WIDTH = 66;
export const CAMPUS_ROOM_HEIGHT = 54;

export function getCampusFloorLayout(building: CampusBuilding, floor: number) {
  const congress = building.id === "congress";
  let outline = "M68 100H932V540H68Z";
  if (congress) {
    outline = "M38 213H164V181H836V213H962V427H836V459H164V427H38Z";
  } else if (building.id === "guk") {
    outline = floor >= 6
      ? "M130 204H295V185H705V204H920V436H705V455H295V436H130Z"
      : "M55 108H336V88H664V108H945V546H664V563H336V546H55Z";
  }

  return {
    outline,
    corridorLeft: congress ? 46 : 136,
    corridorRight: congress ? 954 : 908,
    stairsX: congress ? 102 : 156,
    elevatorX: congress ? 500 : 875,
    hallX: congress ? 500 : 520,
    entranceX: 500,
    entranceY: congress ? 480 : 570,
  };
}

export function getCampusRooms(building: CampusBuilding, floor: number): CampusRoom[] {
  const targetCount = building.roomCounts[floor - 1];
  if (!targetCount) return [];

  const official = building.officialRooms.filter((room) => (
    room.floor === floor && /^\d/.test(room.number)
  ));
  const officialByNumber = new Map(official.map((room) => [room.number, room]));
  const timetableNumbers = TIMETABLE_ROOMS[building.id]?.[floor] ?? [];
  const numbers = new Set([...officialByNumber.keys(), ...timetableNumbers]);
  let ordinal = 1;
  while (numbers.size < targetCount) {
    const number = `${floor}${String(ordinal).padStart(2, "0")}${building.roomSuffix ?? ""}`;
    numbers.add(number);
    ordinal += 1;
  }

  const sortedNumbers = [...numbers].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
  const rows = sortedNumbers.length <= 20 ? [242, 398] : [242, 398, 155, 485];
  const roomsPerRow = Math.ceil(sortedNumbers.length / rows.length);

  return sortedNumbers.map((number, index) => {
    const room = officialByNumber.get(number);
    const column = index % roomsPerRow;
    return {
      id: `${building.id}-${number}`,
      buildingId: building.id,
      floor,
      number,
      nameRu: room?.nameRu ?? `Аудитория ${number}`,
      nameEn: room?.nameEn ?? `Room ${number}`,
      x: 149 + Math.round((column + 0.5) * 10 / roomsPerRow - 0.5) * 78,
      y: rows[Math.floor(index / roomsPerRow)],
    };
  });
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
    const layout = getCampusFloorLayout(building, floor);
    nodes.push(
      { id: `hall-${floor}`, floor, x: layout.hallX, y: CAMPUS_CORRIDOR_Y, kind: "corridor" },
      { id: `lift-${floor}`, floor, x: layout.elevatorX, y: CAMPUS_CORRIDOR_Y, kind: "elevator" },
      { id: `stairs-${floor}`, floor, x: layout.stairsX, y: CAMPUS_CORRIDOR_Y, kind: "stairs" },
    );
    edges.push(
      { from: `hall-${floor}`, to: `lift-${floor}`, meters: Math.round(Math.abs(layout.hallX - layout.elevatorX) / 22), mode: "walk" },
      { from: `hall-${floor}`, to: `stairs-${floor}`, meters: Math.round(Math.abs(layout.hallX - layout.stairsX) / 26), mode: "walk" },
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
    const { hallX } = getCampusFloorLayout(building, room.floor);
    nodes.push({ id, floor: room.floor, x: room.x, y: room.y, kind: "room", room });
    edges.push({ from: id, to: `hall-${room.floor}`, meters: Math.max(5, Math.round((Math.abs(room.x - hallX) + Math.abs(room.y - CAMPUS_CORRIDOR_Y)) / 12)), mode: "walk" });
  }

  const entranceFloor = floorLevels[0];
  const entrance = getCampusFloorLayout(building, entranceFloor);
  nodes.push({ id: "entrance", floor: entranceFloor, x: entrance.entranceX, y: entrance.entranceY, kind: "entrance" });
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
    if (edge.mode === "walk") continue;
    const from = byId.get(edge.from)!;
    const target = byId.get(edge.to)!;
    const direction = target.floor > from.floor ? "Поднимитесь" : "Спуститесь";
    const byLift = edge.mode === "elevator";
    steps.push({
      kind: edge.mode,
      floor: target.floor,
      titleRu: `${direction}${byLift ? "" : " по лестнице"} на ${target.floor} этаж`,
      titleEn: `Take the ${byLift ? "lift" : "stairs"} to floor ${target.floor}`,
      detailRu: byLift ? "Лифт соединяет этажи по прямому маршруту" : "Следуйте указателям на этаже",
      detailEn: byLift ? "The lift connects the floors directly" : "Follow the floor signs",
    });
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
