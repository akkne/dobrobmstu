"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { buildings, fourthFloorOutlines, gukPlans, type AtlasBuilding } from "@/lib/campus/atlas";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
import firstSheet from "@/lib/campus/guk-1-2.webp";
import fourthSheet from "@/lib/campus/guk-4.webp";
import upperSheet from "@/lib/campus/guk-3-5.webp";
import { FloorSketch } from "./FloorSketch";
import { DistrictMap } from "./DistrictMap";

interface Selection { code: string; floor: string; number: string }

function levels(building: AtlasBuilding): string[] {
  const floors = Array.from({ length: building.levels ?? 1 }, (_, index) => String(index + 1));
  return [...new Set([...floors, ...Object.keys(building.rooms), ...(building.code === "A1" ? Object.keys(gukPlans) : [])])]
    .sort((a,b) => Number(a)-Number(b));
}

function numbers(building: AtlasBuilding, floor: string): string[] {
  const mapped = building.code === "A1" ? gukPlans[floor]?.rooms.map(([number]) => number) : [];
  return [...new Set([...(building.rooms[floor] ?? []), ...(mapped ?? [])])].sort((a,b) => a.localeCompare(b,"ru",{ numeric: true }));
}

export function CampusAtlas({ lang }: { lang: Language }) {
  const [selection, setSelection] = useState<Selection>({ code: "", floor: "", number: "" });
  const [sketch, setSketch] = useState(false);
  const [query, setQuery] = useState("");
  const building = buildings.find(b => b.code === selection.code);
  const plan = building?.code === "A1" ? gukPlans[selection.floor] : undefined;
  const choose = (code: string, floor?: string, number = "") => {
    const next = buildings.find(b => b.code === code);
    setSelection({ code, floor: floor ?? (next && levels(next)[0]) ?? "", number });
    const source = code === "A1" && floor ? gukPlans[floor] : undefined;
    setSketch(Boolean(number && source && !source.rooms.some(([n]) => n === number)));
    setQuery("");
  };
  const rooms = building ? numbers(building, selection.floor) : [];
  const search = query.trim().toLowerCase();
  const matches = search ? buildings.flatMap(b => levels(b).flatMap(floor =>
    numbers(b,floor).filter(n => n.toLowerCase().includes(search)).map(number => ({code:b.code, floor, number})))) : [];
  const offsetY = plan?.sheet === "4" ? 0 : 98;
  const mapped = plan?.rooms.some(([n]) => n === selection.number);
  return <section className="grid min-w-0 gap-4">
    <PageHeader title={tr(lang,"Навигация по кампусу","Campus navigation")} />
    <GlassPanel className="grid min-w-0 gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">{tr(lang,"Корпус","Building")}
          <select className="glass-inset min-h-11 w-full rounded-xl px-3" value={selection.code} onChange={event => choose(event.target.value)}>
            <option value="">{tr(lang,"Бауманский кампус · Москва","Bauman campus · Moscow")}</option>
            {buildings.map(b => <option key={b.code} value={b.code}>{b.code} · {b[lang]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">{tr(lang,"Номер аудитории","Room number")}
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={tr(lang,"Например, 212л","For example, 212л")} className="glass-inset min-h-11 rounded-xl px-3" />
        </label>
      </div>
      {search && <div className="flex max-h-40 flex-wrap gap-2 overflow-auto" aria-live="polite">
        {matches.map(m => <button key={m.code+m.floor+m.number} type="button" className="btn-glass-pill" onClick={() => choose(m.code,m.floor,m.number)}>{m.code} · {m.number}</button>)}
        {!matches.length && <span>{tr(lang,"Аудитория не найдена в каталоге.","No matching room in the directory.")}</span>}
      </div>}
      {building ? <>
        <button type="button" className="btn-glass-pill justify-self-start" onClick={() => choose("")}><ArrowLeft size={16}/>{tr(lang,"К карте кампуса","Back to campus map")}</button>
        <h2 className="text-xl font-semibold">{building.code} · {building[lang]}</h2>
        {building.code !== "G" && <label className="flex items-center gap-3 text-sm font-semibold">{tr(lang,"Этаж","Floor")}
          <select className="glass-inset min-h-11 rounded-xl px-3" value={selection.floor} onChange={event => choose(building.code,event.target.value)}>
            {levels(building).map(f => <option key={f}>{f}</option>)}
          </select>
        </label>}
        {plan && <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-glass-pill aria-pressed:bg-selected" aria-pressed={!sketch} onClick={() => setSketch(false)}>{tr(lang,"План МГТУ","BMSTU plan")}</button>
          <button type="button" className="btn-glass-pill aria-pressed:bg-selected" aria-pressed={sketch} onClick={() => setSketch(true)}>{tr(lang,"Эскиз этажа","Floor sketch")}</button>
        </div>}
        {plan && !sketch ? <figure className="grid gap-2">
          <div className="overflow-auto rounded-xl border border-hairline bg-white">
            <svg role="group" aria-label={tr(lang,"План помещений ГУК","Main building floor plan")} viewBox={`0 0 1320 ${plan.height}`} className="block w-full min-w-[690px]">
              <image href={plan.sheet === "1-2" ? firstSheet.src : plan.sheet === "4" ? fourthSheet.src : upperSheet.src} width="1320" height={plan.height} />
              {Object.entries(gukPlans).filter(([,p]) => p.sheet === plan.sheet).flatMap(([floor,p]) => p.rooms.map(([number,x,y]) =>
                <g key={number} role="button" tabIndex={0} aria-label={tr(lang,`Кабинет ${number}`,`Room ${number}`)}
                  aria-pressed={number === selection.number} className="group cursor-pointer" onClick={() => choose(building.code,floor,number)}
                  onKeyDown={e => { if (["Enter"," "].includes(e.key)) { e.preventDefault(); choose(building.code,floor,number); } }}>
                  {plan.sheet === "4" ? <polygon points={fourthFloorOutlines[number]} fill={number === selection.number ? "#d7741d" : "#388b98"}
                    fillOpacity={number === selection.number ? .78 : .4} stroke="#326f79" className="group-hover:fill-orange-400 group-focus-visible:stroke-black" /> : <rect x={x-17} y={y-offsetY-12} width="34" height="24" rx="3" fill={number === selection.number ? "#b75b17" : "#076caa"} stroke="#fff" className="group-hover:fill-[#17536e] group-focus-visible:stroke-black" />}
                  <text pointerEvents="none" style={plan.sheet === "4" ? { paintOrder: "stroke", stroke: "#255268", strokeWidth: 3 } : undefined} x={x} y={y-offsetY+1} dominantBaseline="middle" textAnchor="middle" fontSize="13" fontWeight="bold" fill="white">{number}</text>
                </g>))}
            </svg>
          </div>
          <figcaption className="text-xs text-ink-secondary">{plan.sheet === "4" ? tr(lang,"План приёмной комиссии, 2020 г. ","Admissions plan, 2020. ") : tr(lang,`Совмещённая схема этажей ${plan.sheet}. `,`Combined plan of floors ${plan.sheet}. `)}
            <a className="underline" href={plan.sheet === "4" ? "https://co8a.ru/wp-content/uploads/2020/07/Rules-p2_4.pdf#page=4" : "https://ibm3.bmstu.ru/student/poleznoe"}>{tr(lang,"Источник МГТУ","BMSTU source")}</a>
          </figcaption>
        </figure> : <FloorSketch key={building.code + "/" + selection.floor} code={building.code} floor={selection.floor}
          rooms={rooms} selected={selection.number} lang={lang}
          onRoom={number => setSelection({ ...selection, number })} />}
        {selection.number && <div role="status" className="rounded-xl border border-hairline p-3">
          <strong>{tr(lang,`Аудитория ${selection.number}`,`Room ${selection.number}`)}</strong>
          <p className="text-sm">{building.code} · {tr(lang,`Этаж ${selection.floor}`,`Floor ${selection.floor}`)}
            {!mapped && tr(lang," · Положение кабинета не подтверждено"," · Room location unverified")}</p>
        </div>}
        {rooms.length > 0 && <div>
          <h3 className="mb-2 text-sm font-semibold">{tr(lang,"Кабинеты на этаже","Rooms on this floor")}</h3>
          <div className="flex flex-wrap gap-1.5">{rooms.map(number => <button key={number} type="button" aria-pressed={selection.number === number} className="btn-glass-pill aria-pressed:bg-selected" onClick={() => choose(building.code,selection.floor,number)}>{number}</button>)}</div>
        </div>}
      </> : <DistrictMap lang={lang} onChoose={choose} />}
    </GlassPanel>
  </section>;
}
