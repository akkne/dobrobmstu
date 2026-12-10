"use client";

import { PrimaryPill } from "@/components/ui/Buttons";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { routingError, routingRevisionChanged, type RoutingPath, type RoutingPlace } from "@/lib/api/routing";
import { tr } from "@/lib/i18n/dictionaries";
import type { Language } from "@/lib/schemas/portal";

export type Directions =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; path: RoutingPath; step: number }
  | { status: "error"; error: unknown };

interface Props {
  lang: Language;
  from?: RoutingPlace;
  to?: RoutingPlace;
  stepFree: boolean;
  directions: Directions;
  onStepFree: (value: boolean) => void;
  onSwap: () => void;
  onCalculate: () => void;
  onNext: () => void;
  onRefresh: () => void;
}

function text(step: RoutingPath["steps"][number], lang: Language): string {
  const floor = step.targetFloor?.[lang];
  const place = step.place?.[lang] ?? "";
  switch (step.kind) {
    case "start": return tr(lang, `Начните отсюда: ${place}`, `Start here: ${place}`);
    case "continue": return tr(lang, "Следуйте по линии на карте.", "Follow the marked path.");
    case "stairs": return tr(lang, `По лестнице → ${floor}`, `Take the stairs to ${floor}`);
    case "elevator": return tr(lang, `На лифте → ${floor}`, `Take the lift to ${floor}`);
    case "entrance": return floor
      ? tr(lang, `Войдите в корпус → ${floor}`, `Enter the building → ${floor}`)
      : tr(lang, "Выйдите из корпуса.", "Exit the building.");
    case "passage": return tr(lang, `Пройдите в соседний корпус → ${floor}`, `Cross to the other building → ${floor}`);
    case "arrive": return tr(lang, `Вы на месте: ${place}`, `You have arrived: ${place}`);
  }
}

export function RoutingDirections(props: Props) {
  const { lang, from, to, directions } = props;
  const path = directions.status === "ready" ? directions.path : undefined;
  const step = directions.status === "ready" ? directions.path.steps[directions.step] : undefined;
  const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });

  return (
    <GlassPanel as="aside" aria-labelledby="routing-directions-heading" className="grid min-w-0 content-start gap-3">
      <h2 id="routing-directions-heading" className="text-lg font-semibold text-ink">{tr(lang, "Маршрут", "Route")}</h2>
      <dl className="grid gap-2 text-sm">
        <div><dt className="text-ink-muted">{tr(lang, "Откуда", "From")}</dt><dd>{from?.name[lang] ?? tr(lang, "Выберите точку старта", "Choose a starting point")}</dd></div>
        <div><dt className="text-ink-muted">{tr(lang, "Куда", "To")}</dt><dd>{to?.name[lang] ?? tr(lang, "Выберите место назначения", "Choose a destination")}</dd></div>
      </dl>
      {from && to && <button type="button" className="btn-glass-pill" onClick={props.onSwap}>{tr(lang, "Поменять местами", "Swap points")}</button>}
      <label className="flex items-center gap-2 text-sm font-medium">
        <input role="switch" type="checkbox" checked={props.stepFree}
          onChange={(event) => props.onStepFree(event.target.checked)} />
        {tr(lang, "Без лестниц", "Step-free route")}
      </label>
      <PrimaryPill disabled={!from || !to} loading={directions.status === "loading"} onClick={props.onCalculate}>
        {tr(lang, "Построить маршрут", "Calculate route")}
      </PrimaryPill>
      {directions.status === "error" && (
        <div role="alert" className="grid gap-2 text-sm">
          <p>{routingError(directions.error, lang)}</p>
          {routingRevisionChanged(directions.error) && <button type="button" className="btn-glass-pill" onClick={props.onRefresh}>
            {tr(lang, "Загрузить карту", "Reload map")}
          </button>}
        </div>
      )}
      {path && step && directions.status === "ready" && (
        <>
          <p className="text-sm text-ink-secondary">
            {format.format(path.distanceMeters)} {tr(lang, "м", "m")} · {format.format(path.durationSeconds / 60)} {tr(lang, "мин", "min")}
          </p>
          <p aria-live="polite" className="text-sm font-semibold">{text(step, lang)}</p>
          {directions.step < path.steps.length - 1 && <PrimaryPill onClick={props.onNext}>{tr(lang, "Следующий шаг", "Next step")}</PrimaryPill>}
        </>
      )}
    </GlassPanel>
  );
}
