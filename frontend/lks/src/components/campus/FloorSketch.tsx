"use client";

import { useId, useMemo, useState } from "react";
import { floorSketch } from "@/lib/campus/floor-sketch";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

interface Props {
  code: string;
  floor: string;
  rooms: string[];
  selected: string;
  lang: Language;
  onRoom: (number: string) => void;
}

export function FloorSketch({ code, floor, rooms, selected, lang, onRoom }: Props) {
  const id = useId();
  const [unlisted, setUnlisted] = useState<number>();
  const stadium = code === "G";
  const count = rooms.length || (stadium ? 4 : 8);
  const { outline, cells, box } = useMemo(() => floorSketch(code, count), [code, count]);
  const anonymous = (index: number) => stadium
    ? tr(lang, `Сектор ${index + 1}`, `Sector ${index + 1}`)
    : tr(lang, `Помещение ${index + 1}`, `Space ${index + 1}`);
  const select = (index: number) => {
    if (rooms[index]) onRoom(rooms[index]);
    else setUnlisted(index);
  };
  return <figure className="grid gap-2">
    <figcaption className="text-sm text-ink-secondary">
      {stadium ? tr(lang, "Эскиз стадиона. Деление на секторы условное.", "Stadium sketch. Sectors are illustrative.") : tr(lang, "Эскиз по контуру здания. Внутреннее деление условное.", "Footprint sketch. Interior divisions are illustrative.")}
    </figcaption>
    <div className="overflow-auto rounded-2xl border border-hairline bg-[#f3f5ef]">
      <svg role="group" aria-label={tr(lang, "Интерактивный эскиз", "Interactive sketch")}
        viewBox={`-16 -16 ${box.width + 32} ${box.height + 38}`}
        className="block h-auto max-h-[560px] min-h-56 w-full" style={{ minWidth: count > 15 ? 650 : 320 }}>
        <defs>
          <clipPath id={id}><path d={outline} clipRule="evenodd" /></clipPath>
        </defs>
        <path d={outline} transform="translate(0 5)" fill="#9ab2ab" fillRule="evenodd" />
        <path d={outline} fill="#f3ebd7" fillRule="evenodd" stroke="#486c72" strokeWidth="2" />
        <g clipPath={`url(#${id})`}>
          {cells.map((cell, index) => {
            const number = rooms[index];
            const active = number ? number === selected : index === unlisted;
            const label = number ? tr(lang, `Кабинет ${number}`, `Room ${number}`) : anonymous(index);
            return <g key={index} role="button" tabIndex={0} aria-label={label} aria-pressed={active}
              onClick={() => select(index)} className="group cursor-pointer" onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(index); }
              }}>
              <title>{label}</title>
              <rect x={cell.x} y={cell.y} width={cell.width} height={cell.height}
                fill={active ? "#f5c780" : index % 2 ? "#c6ddce" : "#c2dcdc"} stroke="#f8f6e9"
                strokeWidth="5" className="motion-safe:transition-colors group-hover:fill-[#9ac7c5] group-focus-visible:fill-[#f5c780]" />
              <text x={cell.anchor.x} y={cell.anchor.y} textAnchor="middle" dominantBaseline="middle" pointerEvents="none"
                fontSize={Math.min(16, Math.max(8, cell.width / 4))} fontWeight="650" fill="#204853">
                {number || index + 1}
              </text>
            </g>;
          })}
        </g>
        <path d={outline} fill="none" stroke="#496c72" strokeWidth="2" pointerEvents="none" />
      </svg>
    </div>
    {!rooms.length && unlisted !== undefined && <p role="status" className="rounded-xl bg-inset p-3 text-sm">
      {anonymous(unlisted)} · {code}{!stadium && tr(lang, ` · Этаж ${floor}`, ` · Floor ${floor}`)}
    </p>}
  </figure>;
}
