import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { z } from "zod";
import { Camera, ImagePlus } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import QRCode from "react-native-qrcode-svg";
import { ApiError } from "../api/client";
import { loadRoutingCampuses, loadRoutingPlaces } from "../api/routing";
import {
  booking, grade, items, news, query, room, roomDetail, search, segment, teacher, team, type Lesson,
} from "../api/contracts";
import { dateShort, portalTime, safeMeetingUrl, today, validDate, validInterval, weekStart, addDays } from "../dates";
import { titles, type Route } from "../navigation";
import { useSchedule } from "../schedule";
import { useAction, usePortal, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field, Label, Page, Row, useConfirm, usePalette } from "../ui";
import { LessonRow } from "./Study";

export function University() {
  const { api, t, lang } = useSettings();
  const { navigate, user } = usePortal();
  const stories = useResource(() => api.request("/news", items(news)).then((r) => r.items), lang);
  const grades = useResource(() => api.request("/academic/me/grades", items(grade)).then((r) => r.items), lang);
  const services = ["campusNavigation", "rooms", "qr", "teachers", "teams", "documents", "tickets", "calling", "ai", "portalPages"] as const;
  return <Page>
    <Card title={t("Сервисы кампуса", "Campus services")}>
      {services.map((name) => <Entry key={name} title={t(...titles[name])} onPress={() => navigate({ name })} />)}
      <Entry title={t(...titles.requests)} onPress={() => navigate({ name: "requests" })} />
      {user.role === "teacher" && <Entry title={t(...titles.classroomReservation)}
        onPress={() => navigate({ name: "classroomReservation" })} />}
    </Card>
    <Card title={t("Новости", "News")}>
      <Data resource={stories}>{(list) => list.map((item) => <View key={item.id} style={{ gap: 5 }}>
        <Label kind="muted">{dateShort(item.publishedAt.slice(0, 10), lang)}</Label>
        <Label kind="heading">{t(item.titleRu, item.titleEn)}</Label>
        <Label>{t(item.bodyRu, item.bodyEn)}</Label>
      </View>)}</Data>
    </Card>
    <Card title={t("Мои оценки", "My grades")}>
      <Data resource={grades}>{(list) => list.map((item) => <Entry key={item.gradeId} title={item.subject}
        detail={[item.scale, item.assessedAt.slice(0, 10)].join(" · ")} right={item.value} />)}</Data>
    </Card>
  </Page>;
}

function equipmentName(value: string, t: ReturnType<typeof useSettings>["t"]) {
  const names: Record<string, string> = {
    projector: t("Проектор", "Projector"), board: t("Доска", "Board"), computers: t("Компьютеры", "Computers"),
  };
  return names[value] ?? value;
}

type Filter = { day: string; start: string; end: string; capacity: number; equipment: string };

export function Rooms({ transfer }: { transfer?: Lesson }) {
  const { api, t, lang } = useSettings();
  const { user, navigate } = usePortal();
  const canBook = user.role === "teacher" || user.role === "lead";
  const [day, setDay] = useState(transfer?.startsAt.slice(0, 10) ?? today());
  const [start, setStart] = useState(transfer?.startsAt.slice(11, 16) ?? "17:00");
  const [end, setEnd] = useState(transfer?.endsAt.slice(11, 16) ?? "18:00");
  const [capacity, setCapacity] = useState("1");
  const [equipment, setEquipment] = useState("");
  const [filter, setFilter] = useState<Filter>();
  const [map, setMap] = useState(false);
  const [name, setName] = useState("");
  const validCapacity = /^\d+$/.test(capacity) && Number(capacity) >= 1 && Number(capacity) <= 1000;
  const rooms = useResource(() => filter
    ? api.request(query("/rooms", {
      from: portalTime(filter.day, filter.start), to: portalTime(filter.day, filter.end),
      capacity: filter.capacity, equipment: filter.equipment || undefined,
    }), items(room)).then((r) => r.items)
    : api.request("/search", search).then((r) => r.rooms), `${lang}:${JSON.stringify(filter)}`);
  const result = rooms.data?.filter((item) => [item.label, t(item.buildingRu, item.buildingEn)]
    .some((value) => value.toLowerCase().includes(name.trim().toLowerCase())));
  const buildings = result && [...new Set(result.map((item) => t(item.buildingRu, item.buildingEn)))];

  return <Page>
    {!!transfer && <Card title={t("Перенос занятия", "Move a class")}><Label>{transfer.title}</Label></Card>}
    {canBook && <Card title={t("Подбор свободной аудитории", "Find an available room")}>
      <Field label={t("Дата (ГГГГ-ММ-ДД)", "Date (YYYY-MM-DD)")} value={day} onChangeText={setDay} maxLength={10} />
      <Field label={t("Начало (ЧЧ:ММ)", "Start (HH:MM)")} value={start} onChangeText={setStart} maxLength={5} />
      <Field label={t("Конец (ЧЧ:ММ)", "End (HH:MM)")} value={end} onChangeText={setEnd} maxLength={5} />
      <Field label={t("Минимум мест", "Minimum seats")} value={capacity} onChangeText={setCapacity} keyboardType="number-pad" maxLength={4} />
      <Row>{["", "projector", "board", "computers"].map((item) => <Button key={item}
        label={item ? equipmentName(item, t) : t("Любое оснащение", "Any equipment")}
        selected={equipment === item} onPress={() => setEquipment(item)} />)}</Row>
      <Row>
        <Button primary label={t("Найти свободные", "Find availability")} disabled={!validCapacity || !validInterval({ day, start, end })}
          onPress={() => {
            const next = { day, start, end, capacity: Number(capacity), equipment };
            if (JSON.stringify(next) === JSON.stringify(filter)) rooms.retry();
            else setFilter(next);
          }} />
        {filter && <Button label={t("Весь каталог", "All rooms")} onPress={() => setFilter(undefined)} />}
      </Row>
    </Card>}
    <Card>
      <Field label={t("Аудитория или корпус", "Room or building")} value={name} onChangeText={setName} />
      <Row>
        <Button label={t("Список", "List")} selected={!map} onPress={() => setMap(false)} />
        <Button label={t("Схема корпусов", "Campus layout")} selected={map} onPress={() => setMap(true)} />
      </Row>
      {filter && <Label kind="accent">{filter.day} · {filter.start}–{filter.end}</Label>}
    </Card>
    <Data resource={{ ...rooms, data: result }}>{(records) => map
      ? buildings?.map((building) => <Card title={building} key={building}>
        <Row>{records.filter((item) => t(item.buildingRu, item.buildingEn) === building).map((item) =>
          <Button key={item.id} label={item.label} onPress={() => navigate({ name: "room", id: item.id })} />)}</Row>
      </Card>)
      : records.map((item) => <Card key={item.id}>
        <Entry title={item.label} detail={`${t(item.buildingRu, item.buildingEn)} · ${item.capacity} ${t("мест", "seats")}`}
          onPress={() => navigate({ name: "room", id: item.id })} />
        <Label kind="muted">{item.equipment.map((value) => equipmentName(value, t)).join(" · ")}</Label>
        {canBook && (!transfer || filter) && <Button label={t("Подать заявку", "Request booking")}
          onPress={() => navigate({
            name: "booking", room: item, day: filter?.day ?? day, start: filter?.start ?? start,
            end: filter?.end ?? end, lessonId: transfer?.id,
          })} />}
      </Card>)}</Data>
  </Page>;
}

const directoryRoom = z.object({
  id: z.string(), number: z.string(), building: z.string(), capacity: z.number(), equipment: z.array(z.string()),
});
const roomCard = z.union([roomDetail, directoryRoom]);
const normalizedRoomCode = (code: string) => code.trim().normalize().toLowerCase().replace(/к/g, "k").replace(/л/g, "l");

export function RoomDetail({ id }: { id: string }) {
  const { api, t, lang } = useSettings();
  const { user, navigate } = usePortal();
  const [dayInput, setDay] = useState(today);
  const [day, confirmDay] = useState(dayInput);
  const resource = useResource(async () => {
    try {
      return await api.request(query(`/directory/rooms/${segment(id)}`, { day }), roomCard);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      const campuses = await loadRoutingCampuses(api);
      const localized = id.replace(/(\d)k$/i, "$1к").replace(/(\d)l$/i, "$1л");
      const queries = [...new Set([id, localized])];
      const pages = await Promise.all(campuses.flatMap((campus) => queries.map((term) =>
        loadRoutingPlaces(api, campus, { query: term }),
      )));
      const candidates = [...new Map(pages.flatMap(({ items }) => items)
        .filter((place) => place.kind === "room" && normalizedRoomCode(place.code) === normalizedRoomCode(id))
        .map((place) => [place.id, place])).values()];
      if (candidates.length !== 1) throw error;
      return candidates[0];
    }
  }, `${id}:${day}:${lang}`);
  return <Page>
    {(!resource.data || "lessons" in resource.data) && <Card>
      <Field label={t("Дата (ГГГГ-ММ-ДД)", "Date (YYYY-MM-DD)")} value={dayInput} onChangeText={setDay} maxLength={10} />
      <Button label={t("Проверить занятость", "Check schedule")} disabled={!validDate(dayInput)} onPress={() => {
        if (day === dayInput) resource.retry();
        else confirmDay(dayInput);
      }} />
    </Card>}
    <Data resource={resource}>{(item) => {
      if ("kind" in item) return <Card title={item.name[lang]}>
        <Entry title={t("Код аудитории", "Room code")} detail={item.code} />
        <Entry title={t(...titles.campusNavigation)} onPress={() => navigate({ name: "campusNavigation" })} />
      </Card>;
      if ("number" in item) return <Card title={item.number}>
        <Label>{item.building}</Label>
        <Entry title={t("Вместимость", "Capacity")} right={String(item.capacity)} />
        <Entry title={t("Оснащение", "Equipment")} detail={item.equipment.map((value) => equipmentName(value, t)).join(" · ")} />
        <Entry title={t(...titles.campusNavigation)} onPress={() => navigate({ name: "campusNavigation" })} />
      </Card>;
      return <>
      <Card title={item.label}>
        <Label>{t(item.buildingRu, item.buildingEn)}</Label>
        <Entry title={t("Вместимость", "Capacity")} right={String(item.capacity)} />
        <Entry title={t("Оснащение", "Equipment")} detail={item.equipment.map((value) => equipmentName(value, t)).join(" · ")} />
        <Entry title={t("Доступная среда", "Accessible room")} right={item.accessible ? t("Да", "Yes") : t("Нет", "No")} />
        {(user.role === "teacher" || user.role === "lead") && <Button primary label={t("Подать заявку", "Request booking")}
          onPress={() => navigate({ name: "booking", room: item, day, start: "17:00", end: "18:00" })} />}
      </Card>
      <Card title={`${t("Занятость", "Schedule")} · ${dateShort(day, lang)}`}>
        {!item.lessons.length && !item.bookings.length && <Label kind="muted">{t("Занятость не указана", "No bookings listed")}</Label>}
        {item.lessons.map((lesson) => <LessonRow lesson={lesson} key={lesson.id} />)}
        {item.bookings.map((record) => <Entry key={record.id} title={record.title}
          detail={`${record.startsAt.slice(11, 16)}–${record.endsAt.slice(11, 16)}`} />)}
      </Card>
      <Card title={t("QR-код аудитории", "Room QR code")}>
        <View accessible accessibilityLabel={`${t("QR-код аудитории", "Room QR code")} ${item.label}`}
          style={{ alignSelf: "flex-start", backgroundColor: "#FFFFFF", padding: 10, borderRadius: 12 }}>
          <QRCode value={`POTOK:ROOM:${item.id}`} size={112} />
        </View>
      </Card>
    </>; }}</Data>
  </Page>;
}

export function BookingForm({ route }: { route: Extract<Route, { name: "booking" }> }) {
  const { api, t } = useSettings();
  const { navigate } = usePortal();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(route.day);
  const [start, setStart] = useState(route.start);
  const [end, setEnd] = useState(route.end);
  const [key, setKey] = useState(randomUUID);
  const action = useAction();
  const confirm = useConfirm();
  const setField = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setKey(randomUUID());
  };
  return <Page><Card title={route.room.label}>
    <Field label={t("Цель заявки", "Purpose")} value={title} onChangeText={setField(setTitle)} editable={!action.busy} maxLength={160} />
    <Field label={t("Дата (ГГГГ-ММ-ДД)", "Date (YYYY-MM-DD)")} value={day} onChangeText={setField(setDay)} editable={!action.busy} maxLength={10} />
    <Field label={t("Начало (ЧЧ:ММ)", "Start (HH:MM)")} value={start} onChangeText={setField(setStart)} editable={!action.busy} maxLength={5} />
    <Field label={t("Конец (ЧЧ:ММ)", "End (HH:MM)")} value={end} onChangeText={setField(setEnd)} editable={!action.busy} maxLength={5} />
    <ActionState action={action} />
    <Button primary label={t("Отправить заявку", "Submit request")} disabled={action.busy || !title.trim() || !validInterval({ day, start, end })}
      onPress={() => confirm(t("Отправить заявку?", "Submit this request?"), () => void action.run(async () => {
        await api.request("/requests", booking, { method: "POST", idempotencyKey: key, body: {
          kind: route.lessonId ? "transfer" : "booking", roomId: route.room.id, title: title.trim(),
          startsAt: portalTime(day, start), endsAt: portalTime(day, end), lessonId: route.lessonId,
        } });
        navigate({ name: "requests" });
      }))} />
  </Card></Page>;
}

export function Requests() {
  const { api, t, lang } = useSettings();
  const { user, navigate } = usePortal();
  const [selected, setSelected] = useState<string>();
  const resource = useResource(() => api.request("/requests", items(booking)).then((r) => r.items), lang);
  const detail = useResource(() => api.request(`/requests/${segment(selected!)}`, booking), `${selected}:${lang}`, Boolean(selected));
  const action = useAction();
  const confirm = useConfirm();
  const statuses: Record<string, string> = {
    pending: t("На рассмотрении", "Pending"), approved: t("Одобрено", "Approved"),
    rejected: t("Отклонено", "Rejected"), cancelled: t("Отменено", "Cancelled"), conflict: t("Конфликт", "Conflict"),
  };
  return <Page>
    <Row>
      {(user.role === "teacher" || user.role === "lead") && <Button primary label={t("Подобрать аудиторию", "Find a room")} onPress={() => navigate({ name: "rooms" })} />}
      <Button label={t("Обновить заявки", "Refresh requests")} onPress={resource.retry} />
    </Row>
    <Card><Data resource={resource}>{(list) => list.map((item) => <Entry key={item.id} title={item.title}
      detail={statuses[item.status] ?? item.status} onPress={() => setSelected(item.id)} />)}</Data></Card>
    {selected && <Card><Data resource={detail}>{(item) => <>
      <Label kind="heading">{item.title}</Label>
      <Label>{statuses[item.status] ?? item.status} · {item.roomId}</Label>
      <Label kind="muted">{item.startsAt.slice(0, 16).replace("T", " ")}–{item.endsAt.slice(11, 16)}</Label>
      {!!item.decisionReason && <Label>{item.decisionReason}</Label>}
      <Button label={t("Проверить статус", "Check status")} onPress={detail.retry} />
      {(user.role === "teacher" || user.role === "lead") && item.authorUserId === user.id && ["pending", "approved"].includes(item.status) && <Button
        label={t("Отменить заявку", "Cancel request")} disabled={action.busy}
        onPress={() => confirm(t("Отменить заявку?", "Cancel this request?"), () => void action.run(async () => {
          await api.request(`/requests/${segment(item.id)}/cancel`, booking, {
            method: "POST", body: { revision: item.revision }, idempotencyKey: `cancel-${item.id}-${item.revision}`,
          });
          detail.retry();
          resource.retry();
        }))} />}
    </>}</Data><ActionState action={action} /></Card>}
  </Page>;
}

function roomCode(value: string): string | undefined {
  let payload = value.trim();
  if (/^https?:\/\//i.test(payload)) {
    try {
      const url = new URL(payload);
      payload = decodeURIComponent(url.hash || url.pathname);
    } catch { return undefined; }
  }
  return /^(?:(?:POTOK|BURMALSTU):ROOM:|#room\?id=|\/room\/)?([a-zа-яё0-9-]{1,64})$/iu.exec(payload.normalize())?.[1].toLowerCase();
}

export function ScanQr() {
  const { t } = useSettings();
  const { navigate } = usePortal();
  const [permission, request] = useCameraPermissions();
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const handled = useRef(false);
  const p = usePalette();
  const act = useAction();
  function open(input: string) {
    setScan(false);
    const id = roomCode(input);
    setInvalid(!id);
    if (id && !handled.current) {
      handled.current = true;
      navigate({ name: "room", id });
    }
  }
  return <Page><Card>
    {invalid && <Label kind="danger">{t("Код аудитории не распознан.", "Room code not recognized.")}</Label>}
    {cameraError && <Label kind="danger">{t("Камера недоступна. Выберите фото или введите код.", "Camera unavailable. Choose a photo or enter a code.")}</Label>}
    {scan && permission?.granted ? <><CameraView style={{ height: 245, borderRadius: 16, backgroundColor: p.inset }}
      barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => open(data)}
      onMountError={() => { setScan(false); setCameraError(true); }} />
      <Button label={t("Закрыть камеру", "Close camera")} onPress={() => setScan(false)} /></>
      : <Button primary icon={Camera} label={t("Открыть камеру", "Open camera")} disabled={act.busy} onPress={() => void act.run(async () => {
        if (permission && !permission.granted && !permission.canAskAgain) {
          await Linking.openSettings();
          return;
        }
        setCameraError(false);
        setInvalid(false);
        setScan(permission?.granted || (await request()).granted);
      })} />}
    {permission && !permission.granted && <Label kind="muted">{t("Для сканирования разрешите доступ к камере.",
      "Allow camera access to scan a QR code.")}</Label>}
    {!scan && <Button icon={ImagePlus} label={t("Сканировать с фото", "Scan from photo")} disabled={act.busy}
      onPress={() => void act.run(async () => {
        const picked = await getDocumentAsync({ type: "image/*", copyToCacheDirectory: true });
        if (picked.canceled) return;
        const image = new File(picked.assets[0].uri);
        try {
          const codes = image.size <= 5 * 1024 * 1024 ? await scanFromURLAsync(image.uri, ["qr"]) : [];
          const match = codes.find(({ data }) => roomCode(data));
          if (match) open(match.data);
          else setInvalid(true);
        } finally {
          if (image.exists) image.delete();
        }
      })} />}
    {!scan && <Field label={t("Код или ссылка аудитории", "Room code or link")} value={code} onChangeText={setCode}
      autoCapitalize="none" maxLength={500} onSubmitEditing={() => open(code)} />}
    {!scan && <Row><Button variant="plain" label={t("Открыть карточку", "Open room")} disabled={!code.trim()}
      onPress={() => open(code)} /></Row>}
    <ActionState action={act} />
  </Card></Page>;
}

export function Teachers() {
  const { api, t, lang } = useSettings();
  const { navigate } = usePortal();
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState("");
  const resource = useResource(() => api.request(query("/teachers", { query: filter || undefined }), items(teacher))
    .then((r) => r.items), `${filter}:${lang}`);
  return <Page><Card>
    <Field label={t("Имя или предмет", "Name or subject")} value={input} onChangeText={setInput}
      returnKeyType="search" onSubmitEditing={() => setFilter(input.trim())} />
    <Button label={t("Найти", "Search")} onPress={() => setFilter(input.trim())} />
    <Data resource={resource}>{(list) => list.map((item) => <Entry key={item.id} title={item.displayName}
      detail={[item.department, item.disciplines.join(", ")].filter(Boolean).join(" · ")}
      onPress={() => navigate({ name: "teacher", teacher: item })} />)}</Data>
  </Card></Page>;
}

export function TeacherDetail({ info }: { info: Extract<Route, { name: "teacher" }>["teacher"] }) {
  const { api, t } = useSettings();
  const { group, navigate } = usePortal();
  const day = weekStart(today());
  const resource = useSchedule(api, group, day, addDays(day, 14));
  return <Page><Card title={info.displayName}>
    {!!info.department && <Label>{info.department}</Label>}
    <Label>{info.disciplines.join(", ")}</Label>
    {!!info.officeRoomId && <Entry title={t("Кабинет", "Office")} detail={info.officeRoomId}
      onPress={() => navigate({ name: "room", id: info.officeRoomId! })} />}
  </Card>
    {group && <Card title={t("Занятия вашей группы", "Classes for your group")}><Data resource={{ ...resource,
      data: resource.data?.filter((item) => item.teacher === info.displayName) }}>
      {(list) => list.map((item) => <LessonRow key={item.id} lesson={item} />)}</Data></Card>}
  </Page>;
}

export function Teams() {
  const { api, lang, t } = useSettings();
  const [skill, setSkill] = useState("");
  const [interest, setInterest] = useState("");
  const [field, setField] = useState("");
  const result = useResource(() => api.request("/teams", items(team)).then((r) => r.items), lang);
  const matches = (ru: string, en: string, phrase: string) => `${ru} ${en}`.toLowerCase().includes(phrase.trim().toLowerCase());
  return <Page><Card>
    <Field label={t("Навык", "Skill")} value={skill} onChangeText={setSkill} />
    <Field label={t("Интерес", "Interest")} value={interest} onChangeText={setInterest} />
    <Field label={t("Направление", "Field")} value={field} onChangeText={setField} />
  </Card>
    <Data resource={{ ...result, data: result.data?.filter((item) => matches(item.skillRu, item.skillEn, skill) &&
      matches(item.interestRu, item.interestEn, interest) && matches(item.fieldRu, item.fieldEn, field)) }}>
      {(list) => list.map((item) => <Card key={item.id} title={t(item.nameRu, item.nameEn)}>
        <Label>{t(item.projectRu, item.projectEn)}</Label>
        <Label kind="muted">{[t(item.skillRu, item.skillEn), t(item.interestRu, item.interestEn),
          t(item.fieldRu, item.fieldEn)].join(" · ")}</Label>
      </Card>)}
    </Data>
  </Page>;
}

export function Calling() {
  const { t } = useSettings();
  const [invite, setInvite] = useState("");
  const action = useAction();
  const configured = process.env.EXPO_PUBLIC_CALLING_URL ?? "";
  const available = safeMeetingUrl(configured);
  let link: string | undefined;
  if (available && safeMeetingUrl(invite.trim())) {
    const url = new URL(invite.trim());
    if (url.origin === new URL(configured).origin && /^\/live\/join\/[a-z\d-]+$/i.test(url.pathname) &&
      url.hash.startsWith("#invite=")) link = url.href;
  }
  return <Page><Card title={t("Онлайн-лекции", "Live lectures")}>
    <Label>{t("Лекции открываются в клиенте звонков портала. Для входа используйте тот же аккаунт SSO.",
      "Lectures open in the portal's calling client. Sign in with the same SSO account.")}</Label>
    {available ? <>
      <Button primary label={t("Открыть клиент лекций", "Open lecture client")}
        onPress={() => void action.run(() => Linking.openURL(configured))} />
      <Field label={t("Ссылка-приглашение", "Invitation link")} value={invite} onChangeText={setInvite}
        autoCapitalize="none" maxLength={1500} />
      <Button label={t("Войти по приглашению", "Join by invitation")} disabled={!link || action.busy}
        onPress={() => void action.run(() => Linking.openURL(link!))} />
    </> : <Label kind="muted">{t("Укажите HTTPS-адрес клиента лекций в EXPO_PUBLIC_CALLING_URL.",
      "Set the HTTPS lecture client address in EXPO_PUBLIC_CALLING_URL.")}</Label>}
    <ActionState action={action} />
  </Card></Page>;
}
