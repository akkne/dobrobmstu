"use client";

import { OrbitMap } from "./OrbitMap";
import type { Language } from "@/lib/schemas/portal";

export function DistrictMap({
  lang,
  onChoose,
  selectableCodes,
}: {
  lang: Language;
  onChoose: (code: string) => void;
  selectableCodes?: string[];
}) {
  return (
    <OrbitMap
      lang={lang}
      view={{ code: "", floor: "", room: "" }}
      allowed={selectableCodes}
      onSelect={onChoose}
    />
  );
}
