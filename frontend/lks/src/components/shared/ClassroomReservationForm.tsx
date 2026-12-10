"use client";

import { GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { useClassroomReservation } from "@/components/shared/useClassroomReservation";
import type { ReservationError } from "@/lib/api/classroom-reservation";
import { EQUIPMENT_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { formatTimeRange } from "@/lib/i18n/format";
import type { Language } from "@/lib/schemas/portal";

const fieldClass = "glass-inset w-full min-w-0 rounded-[9px] px-2.5 py-2 text-[14px] text-ink";
const labelClass = "grid min-w-0 gap-1 text-[13px] text-ink-secondary";
const errors: Record<ReservationError, [string, string]> = {
  invalid: ["Проверьте дату, будущий интервал и вместимость.", "Check the date, future time slot and capacity."],
  session: ["Войдите в личный кабинет снова.", "Sign in to the portal again."],
  forbidden: ["Бронирование доступно преподавателям и администраторам.", "Instructors and administrators can reserve classrooms."],
  missing: ["Аудитория недоступна. Обновите поиск.", "This classroom is unavailable. Search again."],
  busy: ["Интервал уже занят. Обновите поиск.", "This time slot is already occupied. Search again."],
  key: ["Откройте бронирование заново и повторите поиск.", "Reopen classroom reservation and search again."],
  unavailable: ["Сервис временно недоступен. Повторите попытку.", "The service is temporarily unavailable. Try again."],
};

export function ClassroomReservationForm({ lang }: { lang: Language }) {
  const {
    draft, update, search, find, selected, select, confirmation, confirm, calendar, refreshCalendar, isPending,
  } = useClassroomReservation(lang);
  const confirmed = confirmation.status === "confirmed" ? confirmation.reservation : null;
  const timeFormatter = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ru-RU", {
    timeZone: "Europe/Moscow",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="grid gap-4">
      <form className="grid gap-3" noValidate onSubmit={(event) => {
        event.preventDefault();
        void find();
      }}>
        <fieldset disabled={isPending} className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3">
          <legend className="mb-2 text-[13px] text-ink-muted">
            {tr(lang, "Время по Москве", "Moscow time")}
          </legend>
          <label className={labelClass}>
            {tr(lang, "Дата", "Date")}
            <input required type="date" className={fieldClass} value={draft.day} onChange={(event) => update("day", event.target.value)} />
          </label>
          <label className={labelClass}>
            {tr(lang, "Мест от", "Minimum seats")}
            <input required type="number" min={1} className={fieldClass} value={draft.capacity} onChange={(event) => update("capacity", event.target.value)} />
          </label>
          <label className={labelClass}>
            {tr(lang, "Начало", "Start time")}
            <input required type="time" className={fieldClass} value={draft.start} onChange={(event) => update("start", event.target.value)} />
          </label>
          <label className={labelClass}>
            {tr(lang, "Конец", "End time")}
            <input required type="time" className={fieldClass} value={draft.end} onChange={(event) => update("end", event.target.value)} />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            {tr(lang, "Оснащение", "Equipment")}
            <select className={fieldClass} value={draft.equipment} onChange={(event) => update("equipment", event.target.value)}>
              <option value="">{tr(lang, "Любое", "Any")}</option>
              {Object.entries(EQUIPMENT_LABELS).map(([code, title]) => (
                <option key={code} value={code}>{word(lang, title)}</option>
              ))}
            </select>
          </label>
        </fieldset>
        <div>
          <PrimaryPill type="submit" loading={search.status === "loading"} disabled={isPending}>
            {tr(lang, "Найти свободные аудитории", "Find available classrooms")}
          </PrimaryPill>
        </div>
      </form>

      {search.status === "loading" && <p role="status">{tr(lang, "Проверяем расписание…", "Checking the schedule…")}</p>}
      {search.status === "error" && <p role="alert">{word(lang, errors[search.error])}</p>}
      {search.status === "ready" && !confirmed && (
        <fieldset className="grid gap-2" disabled={isPending}>
          <legend className="mb-2 font-semibold">{tr(lang, "Свободные аудитории", "Available classrooms")}</legend>
          {!search.page.items.length && <p role="status">{tr(lang, "Нет свободных аудиторий.", "No classrooms are available.")}</p>}
          {search.page.items.map((room) => (
            <label key={room.id} className="glass-inset flex items-center gap-2.5 rounded-[9px] p-2.5">
              <input type="radio" name="classroom" checked={selected?.id === room.id} onChange={() => select(room)} />
              <span>
                <strong className="block">{room.label}</strong>
                <span className="text-[13px] text-ink-muted">{tr(lang, "Мест", "Seats")} · {room.capacity}</span>
              </span>
            </label>
          ))}
          {search.page.nextCursor && (
            <div>
              <GlassPill onClick={() => void find(search.page.nextCursor ?? undefined)}>{tr(lang, "Показать ещё", "Show more")}</GlassPill>
            </div>
          )}
        </fieldset>
      )}
      {selected && !confirmed && (
        <div className="grid gap-2">
          <p>{selected.label} · {formatTimeRange(draft, lang)}</p>
          {confirmation.status === "error" && <p role="alert">{word(lang, errors[confirmation.error])}</p>}
          {confirmation.status === "loading" && <p role="status">{tr(lang, "Подтверждаем бронь…", "Confirming reservation…")}</p>}
          <div>
            <PrimaryPill
              onClick={() => void confirm()}
              loading={confirmation.status === "loading"}
              disabled={isPending || (confirmation.status === "error" && confirmation.error !== "unavailable")}
            >
              {tr(lang, "Подтвердить бронь", "Confirm reservation")}
            </PrimaryPill>
          </div>
        </div>
      )}
      {confirmed && (
        <section className="glass-inset grid gap-2 rounded-[12px] p-3" aria-labelledby="classroom-schedule-heading">
          <p role="status" className="font-semibold">
            {tr(lang, "Бронь подтверждена", "Reservation confirmed")} · {selected?.label} · {formatTimeRange(draft, lang)}
          </p>
          <h3 id="classroom-schedule-heading" className="font-semibold">
            {tr(lang, "Расписание аудитории", "Classroom schedule")}
          </h3>
          {calendar.status === "loading" && <p role="status">{tr(lang, "Загружаем расписание…", "Loading the schedule…")}</p>}
          {calendar.status === "ready" && (
            <>
              <ul className="grid gap-1 text-[13px]">
                {calendar.page.items.map((slot, index) => (
                  <li key={`${slot.kind}-${slot.startsAt}-${index}`}>
                    {timeFormatter.formatRange(new Date(slot.startsAt), new Date(slot.endsAt))}
                    {" · "}
                    {slot.kind === "lesson" ? tr(lang, "Занятие", "Class") : tr(lang, "Бронь", "Reservation")}
                  </li>
                ))}
              </ul>
              {calendar.page.nextCursor && <p>{tr(lang, "Показаны первые 100 интервалов.", "Showing the first 100 time slots.")}</p>}
            </>
          )}
          {calendar.status === "error" && (
            <div className="grid justify-items-start gap-2">
              <p role="alert">{tr(lang, "Не удалось загрузить расписание аудитории.", "Could not load the classroom schedule.")}</p>
              <GlassPill onClick={() => void refreshCalendar()}>{tr(lang, "Обновить расписание", "Reload schedule")}</GlassPill>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
