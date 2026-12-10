"use client";

import { useMemo, useState } from "react";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { buildings, floorNumbers, gukPlans, roomNumbers } from "@/lib/campus/atlas";
import { makeFloor } from "@/lib/campus/floor-model";
import { OrbitMap } from "./OrbitMap";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";
interface Selection {
  code: string;
  floor: string;
  number: string;
  focus: number;
}

export function CampusAtlas({ lang }: { lang: Language }) {
  const [selection, setSelection] = useState<Selection>({ code: "", floor: "", number: "", focus: 0 });
  const [query, setQuery] = useState("");
  const building = buildings.find((b) => b.code === selection.code);
  const model = useMemo(
    () => (building ? makeFloor(building, selection.floor) : undefined),
    [building, selection.floor],
  );
  const plan = building?.code === "A1" ? gukPlans[selection.floor] : undefined;
  const choose = (code: string, floor?: string, number = "") => {
    const next = buildings.find((b) => b.code === code);
    setSelection((previous) => ({
      code,
      floor: floor ?? (next && floorNumbers(next)[0]) ?? "",
      number,
      focus: previous.focus + 1,
    }));
    setQuery("");
  };
  const rooms = building ? roomNumbers(building, selection.floor) : [];
  const search = query.trim().toLowerCase();
  const matches = search
    ? buildings.flatMap((b) =>
        floorNumbers(b).flatMap((floor) =>
          roomNumbers(b, floor)
            .filter((n) => n.toLowerCase().includes(search))
            .map((number) => ({ code: b.code, floor, number })),
        ),
      )
    : [];
  const mapped = plan?.rooms.some(([n]) => n === selection.number);
  return (
    <section className="grid min-w-0 gap-4">
      <PageHeader title={tr(lang, "Навигация по кампусу", "Campus navigation")} />
      <GlassPanel className="grid min-w-0 gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            {tr(lang, "Корпус", "Building")}
            <select
              className="glass-inset min-h-11 w-full rounded-xl px-3"
              value={selection.code}
              onChange={(event) => choose(event.target.value)}
            >
              <option value="">{tr(lang, "Бауманский кампус · Москва", "Bauman campus · Moscow")}</option>
              {buildings.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.code} · {b[lang]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {tr(lang, "Номер аудитории", "Room number")}
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr(lang, "Например, 212л", "For example, 212л")}
              className="glass-inset min-h-11 rounded-xl px-3"
            />
          </label>
        </div>
        {search && (
          <div className="flex max-h-40 flex-wrap gap-2 overflow-auto" aria-live="polite">
            {matches.map((m) => (
              <button
                key={m.code + m.floor + m.number}
                type="button"
                className="btn-glass-pill"
                onClick={() => choose(m.code, m.floor, m.number)}
              >
                {m.code} · {m.number}
              </button>
            ))}
            {!matches.length && (
              <span>
                {tr(lang, "Аудитория не найдена в каталоге.", "No matching room in the directory.")}
              </span>
            )}
          </div>
        )}
        {building && (
          <h2 className="text-xl font-semibold">
            {building.code} · {building[lang]}
          </h2>
        )}
        <OrbitMap
          lang={lang}
          view={{
            code: selection.code,
            floor: selection.floor,
            room: selection.number,
            focus: selection.focus,
            model,
          }}
          levels={building && building.code !== "G" ? floorNumbers(building) : undefined}
          onSelect={(id) => (building ? choose(building.code, selection.floor, id) : choose(id))}
          onBack={() => choose("")}
          onFloor={(floor) => choose(selection.code, floor)}
        />
        {building && (
          <>
            <p className="text-xs text-ink-secondary">
              {tr(lang, "Иллюстративная 3D-схема.", "Illustrative 3D plan.")}{" "}
              {plan && (
                <a
                  className="underline"
                  href={
                    selection.floor === "4"
                      ? "https://co8a.ru/wp-content/uploads/2020/07/Rules-p2_4.pdf#page=4"
                      : "https://ibm3.bmstu.ru/student/poleznoe"
                  }
                >
                  {tr(lang, "Исходный план МГТУ", "BMSTU source plan")}
                </a>
              )}
            </p>
            {selection.number && (
              <div role="status" className="rounded-xl border border-hairline p-3">
                <strong>
                  {selection.number.startsWith("@")
                    ? tr(
                        lang,
                        `${building.code === "G" ? "Сектор" : "Помещение"} ${selection.number.slice(1)}`,
                        `${building.code === "G" ? "Sector" : "Space"} ${selection.number.slice(1)}`,
                      )
                    : tr(lang, `Аудитория ${selection.number}`, `Room ${selection.number}`)}
                </strong>
                <p className="text-sm">
                  {building.code} · {tr(lang, `Этаж ${selection.floor}`, `Floor ${selection.floor}`)}
                  {!mapped &&
                    tr(lang, " · Положение кабинета не подтверждено", " · Room location unverified")}
                </p>
              </div>
            )}
            {rooms.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">
                  {tr(lang, "Кабинеты на этаже", "Rooms on this floor")}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {rooms.map((number) => (
                    <button
                      key={number}
                      type="button"
                      aria-pressed={selection.number === number}
                      className="btn-glass-pill aria-pressed:bg-selected"
                      onClick={() => choose(building.code, selection.floor, number)}
                    >
                      {number}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </GlassPanel>
    </section>
  );
}
