import directory from "./directory.json";

export interface AtlasBuilding {
  code: string;
  ru: string;
  en: string;
  levels?: number;
  rooms: Partial<Record<string, string[]>>;
}

export const buildings: AtlasBuilding[] = directory;

// Centres of numbered rooms on the two composite plans published by IBM3.
// Source sheets were scaled to 1320px and cropped 98px from the top.
type PlanLabel = [number: string, x: number, y: number];
export const gukPlans: Record<string, { sheet: string; height: number; rooms: PlanLabel[] }> = {
  "1": { sheet: "1-2", height: 562, rooms: [["189а",884,270],["191",917,275]] },
  "2": { sheet: "1-2", height: 562, rooms: [
    ["281",89,161],["285",162,129],["287",195,129],["276",225,129],["291",258,129],
    ["278",255,180],["297в",1238,129],
  ] },
  "3": { sheet: "3-5", height: 512, rooms: [
    ["380",379,115],["371",114,179],["372а",301,177],["355",111,260],["353",114,305],
    ["397а",657,234],["397",701,235],["393",780,232],["391а",837,233],["395",498,361],
    ["398б",641,266],["341а",449,579],
  ] },
  "4": { sheet: "4", height: 686, rooms: [
    ["406ю",85,430],["413ю",260,586],["417ю",327,553],["419ю",341,517],
    ["421ю",358,486],["423ю",376,464],["425ю",395,449],["427ю",418,433],
    ["429ю",443,422],["424ю",325,635],["432",923,426],["430",955,449],
    ["428",979,467],["426",991,488],["424",1006,511],["422",1015,536],
    ["420",1017,558],["425",1144,634],["405",1267,440],
  ] },
  "5": { sheet: "3-5", height: 512, rooms: [["515а",163,151]] },
};

// Outlines of the numbered rooms on the fourth-floor admissions sheet.
export const fourthFloorOutlines: Readonly<Record<string, string>> = {
  "406ю": "69,410 98,408 100,447 71,449",
  "413ю": "242,571 278,571 278,600 242,600",
  "417ю": "315,529 344,536 339,571 311,571",
  "419ю": "329,492 371,507 359,536 316,528",
  "421ю": "345,467 383,490 373,507 329,491",
  "423ю": "359,450 392,475 382,488 346,466",
  "425ю": "390,427 408,463 394,474 362,449",
  "427ю": "424,411 436,448 411,461 393,425",
  "429ю": "455,400 458,442 438,447 426,410",
  "424ю": "298,620 351,620 351,649 298,649",
  "432": "896,400 951,423 934,454 896,439",
  "430": "954,425 976,443 951,466 936,455",
  "428": "978,444 998,466 965,485 953,468",
  "426": "1000,468 1014,491 978,505 968,486",
  "424": "1016,493 1026,520 989,531 979,507",
  "422": "1027,522 1032,545 996,549 991,533",
  "420": "1033,547 1035,569 998,569 997,551",
  "425": "1117,619 1173,619 1173,649 1117,649",
  "405": "1251,421 1280,420 1282,456 1253,458",
};

export function floorNumbers(building: AtlasBuilding): string[] {
  const count = building.code === "G" ? 1 : building.levels ?? 4;
  return [...new Set([...Array.from({ length: count }, (_, i) => String(i + 1)), ...Object.keys(building.rooms)])]
    .sort((a, b) => Number(a) - Number(b));
}

export function roomNumbers(building: AtlasBuilding, floor: string): string[] {
  const published = building.code === "A1" ? gukPlans[floor]?.rooms.map(([number]) => number) : [];
  return [...new Set([...(building.rooms[floor] ?? []), ...(published ?? [])])]
    .sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
}
