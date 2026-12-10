import { useState } from "react";
import { z } from "zod";
import { randomUUID } from "expo-crypto";
import { items, query, segment } from "../api/contracts";
import { addDays, portalTime, today, validInterval } from "../dates";
import { useAction, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm } from "../ui";

const endpoint = "/classroom-reservations";
const instant = z.string().datetime({ offset: true });
const available = z.object({
  id: z.string(), label: z.string(), capacity: z.number().int(), equipment: z.array(z.string()),
});
const reservation = z.object({
  id: z.string().uuid(), roomId: z.string(), startsAt: instant, endsAt: instant, status: z.literal("approved"),
});
const scheduleItem = z.object({
  kind: z.enum(["lesson", "reservation"]), startsAt: instant, endsAt: instant,
});
type Search = { from: string; to: string; capacity: number; equipment: string };

export function ClassroomReservation() {
  const { api, t, lang } = useSettings();
  const [day, setDay] = useState(() => addDays(today(), 1));
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("18:00");
  const [capacity, setCapacity] = useState("1");
  const [equipment, setEquipment] = useState("");
  const [filters, setFilters] = useState<Search>();
  const [cursor, setCursor] = useState<string>();
  const [selected, setSelected] = useState<z.infer<typeof available>>();
  const [key, setKey] = useState(randomUUID);
  const [receipt, setReceipt] = useState<z.infer<typeof reservation>>();
  const action = useAction();
  const confirm = useConfirm();
  const dateIsValid = validInterval({ day, start, end });
  const capacityIsValid = /^\d+$/.test(capacity) && Number(capacity) >= 1 && Number(capacity) <= 1000;
  const rooms = useResource(() => api.request(query(`${endpoint}/availability`, {
    ...filters!, equipment: filters!.equipment || undefined, cursor, limit: 25,
  }), items(available)), JSON.stringify([lang, filters, cursor]), Boolean(filters));
  const roomSchedule = useResource(() => api.request(query(`${endpoint}/rooms/${segment(selected!.id)}/schedule`, {
    from: filters!.from, to: filters!.to, limit: 100,
  }), items(scheduleItem)).then((result) => result.items),
  JSON.stringify([lang, selected?.id, filters]), Boolean(selected && filters));
  const names: Record<string, string> = {
    projector: t("Проектор", "Projector"), board: t("Доска", "Board"), computers: t("Компьютеры", "Computers"),
  };

  function search() {
    const next = { from: portalTime(day, start), to: portalTime(day, end), capacity: Number(capacity), equipment };
    if (JSON.stringify(filters) === JSON.stringify(next) && !cursor) rooms.retry();
    setFilters(next);
    setCursor(undefined);
    setSelected(undefined);
    setReceipt(undefined);
  }

  return <Page>
    <Card title={t("Подбор интервала", "Find a time slot")}>
      <Field label={t("Дата (ГГГГ-ММ-ДД)", "Date (YYYY-MM-DD)")} value={day} onChangeText={setDay} maxLength={10} />
      <Field label={t("Начало (ЧЧ:ММ)", "Start (HH:MM)")} value={start} onChangeText={setStart} maxLength={5} />
      <Field label={t("Конец (ЧЧ:ММ)", "End (HH:MM)")} value={end} onChangeText={setEnd} maxLength={5} />
      <Field label={t("Вместимость", "Capacity")} value={capacity} onChangeText={setCapacity} keyboardType="number-pad" maxLength={4} />
      <Row>{["", "projector", "board", "computers"].map((item) => <Button key={item}
        label={item ? names[item] : t("Любое оснащение", "Any equipment")} selected={equipment === item}
        onPress={() => setEquipment(item)} />)}</Row>
      <Button primary label={t("Найти свободные аудитории", "Find available classrooms")}
        disabled={!dateIsValid || !capacityIsValid || action.busy} onPress={search} />
    </Card>
    {filters && <Card title={t("Доступные аудитории", "Available classrooms")}>
      <Label kind="muted">{filters.from.slice(0, 10)} · {filters.from.slice(11, 16)}–{filters.to.slice(11, 16)} · MSK</Label>
      <Data resource={rooms}>{(result) => <>
        {!result.items.length && <Label kind="muted">{t("Свободных аудиторий нет", "No classrooms available")}</Label>}
        {result.items.map((item) => <Entry key={item.id} title={item.label}
          detail={[`${item.capacity} ${t("мест", "seats")}`, ...item.equipment.map((item) => names[item] ?? item)].join(" · ")}
          onPress={() => {
            if (action.busy || selected?.id === item.id) return;
            setSelected(item);
            setReceipt(undefined);
            setKey(randomUUID());
          }} />)}
        {result.nextCursor && <Button label={t("Следующая страница", "Next page")} disabled={action.busy}
          onPress={() => { setCursor(result.nextCursor!); setSelected(undefined); setReceipt(undefined); }} />}
        {cursor && <Button label={t("Первая страница", "First page")} disabled={action.busy}
          onPress={() => { setCursor(undefined); setSelected(undefined); setReceipt(undefined); }} />}
      </>}</Data>
    </Card>}
    {selected && filters && <Card title={selected.label}>
      {receipt && <Label kind="accent">{t("Бронь подтверждена", "Reservation confirmed")} · {receipt.id}</Label>}
      <Data resource={roomSchedule} empty={t("Интервал свободен", "The time slot is free")}>
        {(list) => list.map((item, index) => <Entry key={`${item.startsAt}:${index}`}
          title={item.kind === "lesson" ? t("Занятие", "Class") : t("Бронь", "Reservation")}
          detail={`${item.startsAt.slice(11, 16)}–${item.endsAt.slice(11, 16)}`} />)}</Data>
      {!receipt && <Button primary label={t("Подтвердить бронь", "Confirm reservation")}
        disabled={action.busy || !roomSchedule.data || roomSchedule.data.length > 0}
        onPress={() => confirm(t("Забронировать аудиторию?", "Reserve this classroom?"), () => void action.run(async () => {
          const result = await api.request(endpoint, reservation, { method: "POST", idempotencyKey: key,
            body: { roomId: selected.id, startsAt: filters.from, endsAt: filters.to } });
          setReceipt(result);
          roomSchedule.retry();
          rooms.retry();
        }))} />}
      <ActionState action={action} />
    </Card>}
  </Page>;
}
