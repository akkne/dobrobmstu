"use client";

import { memo, useRef, useState } from "react";
import district from "@/lib/campus/district.json";
import { buildings } from "@/lib/campus/atlas";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

const line = (points: number[][]) => "M" + points.map(p => p.join(",")).join("L");
const ringPath = (points: number[][]) => line(points) + "Z";
const roadWidths = [...new Set(district.roads.map(road => road.width))];
const roads = roadWidths.map(width => ({
  width, d: district.roads.filter(road => road.width === width).map(road => line(road.points)).join(""),
}));
const greenery = district.green.map(ringPath).join("");
const river = district.river.map(ringPath).join("");
function volume(block: { rings: number[][][]; height: number }) {
  const ring = block.rings[0];
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const walls = ["", ""];
  for (const boundary of block.rings) {
    for (let i = 1; i < boundary.length; i++) {
      const [x,y] = boundary[i-1], [u,v] = boundary[i];
      walls[(u-x)*(v-y) < 0 ? 0 : 1] += ringPath([[x,y],[u,v],[u,v-block.height],[x,y-block.height]]);
    }
  }
  return { height: block.height, roof: block.rings.map(ringPath).join(""), walls,
    x: (Math.min(...xs)+Math.max(...xs))/2, y: (Math.min(...ys)+Math.max(...ys))/2 };
}

const blocks = district.buildings.map(block => ({
  ...volume(block), code: block.code, osm: block.osm, parts: block.parts?.map(volume),
}));

type Props = { lang: Language; onChoose: (code: string) => void; selectableCodes?: string[] };

const District = memo(function District({ lang, onChoose, tilted, selectableCodes }: Props & { tilted: boolean }) {
  return <g className="motion-safe:transition-transform motion-safe:duration-300" transform={tilted ? "scale(1 .76)" : undefined}>
    <path d={greenery} fill="#b9d1ac" />
    <path d={river} fill="#8bc7d7" stroke="#77b4c6" strokeWidth="3" />
    {roads.map(road => <path key={road.width} d={road.d} fill="none" stroke="#fffaf0" strokeWidth={road.width} strokeLinejoin="round" />)}
    {blocks.map((block, index) => {
      const building = buildings.find(b => b.code === block.code && (!selectableCodes || selectableCodes.includes(b.code)));
      const name = building && (building.code + " · " + building[lang]);
      return <g key={block.osm + index} role={building ? "button" : undefined} tabIndex={building ? 0 : undefined}
        aria-label={name} onClick={building ? () => onChoose(block.code) : undefined}
        className={building ? "group cursor-pointer outline-offset-2 focus-visible:outline-2" : "pointer-events-none"}
        onKeyDown={building ? event => { if (["Enter"," "].includes(event.key)) { event.preventDefault(); onChoose(block.code); } } : undefined}>
        {name && <title>{name}</title>}
        {(tilted && block.parts ? block.parts : [block]).map((part, partIndex) => <g key={partIndex}>
          {tilted && <>
            <path d={part.roof} transform="translate(4 4)" fill="#405249" fillOpacity=".15" fillRule="evenodd" />
            <path d={part.walls[0]} fill={building ? "#286776" : "#b7b4a8"} />
            <path d={part.walls[1]} fill={building ? "#398591" : "#c8c4b8"} />
          </>}
          <path d={part.roof} transform={tilted ? `translate(0 ${-part.height})` : undefined}
            fillRule="evenodd" fill={building ? "#78bcb9" : "#e5e1d6"} stroke={building ? "#286573" : "#c6c3b8"}
            strokeWidth={building ? 1.6 : .8} className={building ? "motion-safe:transition-colors group-hover:fill-[#ffe19a] group-focus-visible:fill-[#ffe19a]" : undefined} />
        </g>)}
      </g>;
    })}
    {blocks.filter(b => b.code && (!selectableCodes || selectableCodes.includes(b.code))).map(b => <text key={b.code} className="cursor-pointer" onClick={() => onChoose(b.code)} aria-hidden="true"
      x={b.x} y={b.y-(tilted ? b.height : 0)} textAnchor="middle" dominantBaseline="middle" fontSize="17" fontWeight="800"
      fill="#173f50" stroke="#f4faf5" strokeWidth="3" paintOrder="stroke">{b.code}</text>)}
    <g pointerEvents="none" aria-hidden="true" fontSize="18" fontWeight="650" fill="#466068" stroke="#f6f7ed" strokeWidth="3" paintOrder="stroke">
      <text x="605" y="806" transform="rotate(-53 605 806)">{tr(lang,"Яуза","Yauza")}</text>
      <text x="144" y="1132" transform="rotate(-68 144 1132)">{tr(lang,"2-я Бауманская ул.","2nd Baumanskaya St.")}</text>
      <text x="34" y="218">{tr(lang,"м. Бауманская","Baumanskaya metro")}</text>
    </g>
  </g>;
});

export function DistrictMap({ lang, onChoose, selectableCodes }: Props) {
  const [tilted, setTilted] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState([690, 590]);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const moved = useRef(false);
  const width = 1710 / zoom, height = (tilted ? 1000 : 1320) / zoom;
  const scaleY = tilted ? .76 : 1;
  return <div className="relative overflow-hidden rounded-2xl border border-hairline bg-[#e8ecdf]">
    <svg role="group" aria-label={tr(lang,"Карта корпусов Москвы","Moscow campus map")} className="block h-[clamp(330px,55vh,620px)] w-full touch-none select-none"
      viewBox={`${center[0]-width/2} ${center[1]*scaleY-height/2} ${width} ${height}`}
      onPointerDown={event => {
        moved.current = false;
        drag.current = { x: event.clientX, y: event.clientY, cx: center[0], cy: center[1] };
      }}
      onPointerMove={event => {
        const start = drag.current, matrix = event.currentTarget.getScreenCTM();
        if (!start || !matrix) return;
        const dx = event.clientX-start.x, dy = event.clientY-start.y;
        if (!moved.current && Math.hypot(dx,dy)<5) return;
        moved.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        setCenter([Math.min(1550,Math.max(-80,start.cx-dx/matrix.a)),Math.min(1300,Math.max(-80,start.cy-dy/matrix.d/scaleY))]);
      }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onPointerLeave={() => { if (!moved.current) drag.current = null; }}
      onClickCapture={event => { if (moved.current && event.detail) event.stopPropagation(); }}>
      <District lang={lang} onChoose={onChoose} tilted={tilted} selectableCodes={selectableCodes} />
    </svg>
    <div className="absolute left-3 top-3 flex gap-1 rounded-xl bg-white p-1 text-sm font-bold text-slate-800 shadow">
      <button type="button" className="rounded-lg px-3 py-2 hover:bg-slate-100" onClick={() => setTilted(!tilted)}>{tilted ? tr(lang,"Вид сверху","Top view") : "3D"}</button>
      <button type="button" className="px-3 disabled:opacity-30" aria-label={tr(lang,"Приблизить","Zoom in")} disabled={zoom>=4} onClick={() => setZoom(Math.min(4,zoom*1.5))}>+</button>
      <button type="button" className="px-3 disabled:opacity-30" aria-label={tr(lang,"Отдалить","Zoom out")} disabled={zoom<=1} onClick={() => { setZoom(Math.max(1,zoom/1.5)); if (zoom<=1.5) setCenter([690,590]); }}>−</button>
    </div>
    <a className="absolute bottom-1 right-1 rounded bg-white/90 px-2 text-xs text-slate-700" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
  </div>;
}
