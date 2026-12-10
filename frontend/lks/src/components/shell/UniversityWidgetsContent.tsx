"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronRight, Download, MapPin } from "lucide-react";
import { ClassroomReservationForm } from "@/components/shared/ClassroomReservationForm";
import { AssistantReplyCard } from "@/components/shared/AssistantReplyCard";
import { QrCodeSvg } from "@/components/shared/QrCodeSvg";
import { Chip, FileFormatBadge, WorkflowStatusChip } from "@/components/ui/Badges";
import { AccentLinkButton, GlassPill, PrimaryPill } from "@/components/ui/Buttons";
import { buildContextualAssistantAnswer } from "@/lib/domain/assistant";
import { getRoom, isRoomAvailable } from "@/lib/domain/calendar";
import {
  ALTERNATIVE_LESSONS,
  DOCUMENTS_LIST,
  INITIAL_LESSONS,
  ROOM_CATALOG,
  TEAM_CATALOG,
  TODAY,
} from "@/lib/domain/demo-data";
import { downloadBuiltinDocument, parseRoomCode } from "@/lib/domain/exchange";
import { EQUIPMENT_LABELS, tr, word } from "@/lib/i18n/dictionaries";
import { formatTimeRange, validInterval } from "@/lib/i18n/format";
import { usePortal } from "@/lib/store/PortalContext";

export function UniversityWidgetContent({ widgetId }: { widgetId: string }) {
  const router = useRouter();
  const {
    hydrated,
    authMode,
    ssoUser,
    lang,
    group,
    lessons,
    pendingTasks,
    effectiveRole,
    bookings,
    bookingFilter,
    setBookingFilter,
    decideBooking,
    campusQuestion,
    setCampusQuestion,
    teamFilter,
    setTeamFilter,
    openDialog,
    closeDialog,
    announce,
  } = usePortal();

  const barcodeSupported =
    hydrated && typeof window !== "undefined" && "BarcodeDetector" in window;
  const [qrInput, setQrInput] = useState("");
  const [qrError, setQrError] = useState("");
  const [bookDay, setBookDay] = useState(bookingFilter?.day ?? TODAY);
  const [bookStart, setBookStart] = useState(bookingFilter?.start ?? "17:00");
  const [bookEnd, setBookEnd] = useState(bookingFilter?.end ?? "18:00");
  const [bookCap, setBookCap] = useState(String(bookingFilter?.capacity ?? 1));
  const [bookEq, setBookEq] = useState(bookingFilter?.equipment ?? "");
  const [bookError, setBookError] = useState("");

  if (widgetId === "campus-map") {
    return (
      <div className="grid gap-3">
        <p className="text-[13px] text-ink-muted">
          {tr(lang, "Условная схема кампуса", "Sample campus layout")}
        </p>
        <div className="glass-inset grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-[16px] p-3">
          <div className="bg-glass-strong border border-glass-border flex items-center gap-2 rounded-[10px] p-2.5">
            <Building2 className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
            <strong>{tr(lang, "Главный корпус", "Main building")}</strong>
          </div>
          <div className="bg-glass-strong border border-glass-border flex items-center gap-2 rounded-[10px] p-2.5">
            <Building2 className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
            <strong>{tr(lang, "Учебный корпус", "Academic building")}</strong>
          </div>
          <div className="sm:col-span-2 bg-glass-strong border border-glass-border flex items-center gap-2 rounded-[10px] p-2.5">
            <MapPin className="h-4 w-4 text-accent-text shrink-0" aria-hidden="true" />
            <strong>{tr(lang, "Главный вход", "Main entrance")}</strong>
          </div>
        </div>
      </div>
    );
  }

  if (widgetId === "booking" && authMode === "live") {
    if (!ssoUser) return null;
    if (ssoUser.role !== "teacher" && ssoUser.role !== "admin") {
      return <p>{tr(lang, "Бронирование доступно преподавателям и администраторам.", "Instructors and administrators can reserve classrooms.")}</p>;
    }
    return <ClassroomReservationForm key={ssoUser.id} lang={lang} />;
  }

  if (widgetId === "booking") {
    const canBook = effectiveRole === "teacher" || effectiveRole === "lead";
    const canReview = effectiveRole === "admin";
    const free = bookingFilter
      ? ROOM_CATALOG.filter(
          (room) =>
            room.capacity >= bookingFilter.capacity &&
            (!bookingFilter.equipment ||
              room.equipment.includes(
                bookingFilter.equipment as "projector" | "board" | "computers",
              )) &&
            isRoomAvailable({
              roomId: room.id,
              interval: bookingFilter,
              allLessons: [...INITIAL_LESSONS, ...ALTERNATIVE_LESSONS],
              bookings,
            }),
        )
      : [];

    return (
      <div className="grid gap-3.5">
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const capNum = Number(bookCap);
            if (!validInterval({ day: bookDay, start: bookStart, end: bookEnd })) {
              setBookError(
                tr(
                  lang,
                  "Укажите интервал с 08:00 до 20:00. Конец должен быть позже начала.",
                  "Use a time range from 08:00 to 20:00. The end must be after the start.",
                ),
              );
              return;
            }
            if (!Number.isFinite(capNum) || capNum < 1 || capNum > 1000) {
              setBookError(
                tr(
                  lang,
                  "Проверьте обязательные поля и формат значений.",
                  "Check the required fields and their format.",
                ),
              );
              return;
            }
            setBookError("");
            setBookingFilter({
              day: bookDay,
              start: bookStart,
              end: bookEnd,
              capacity: capNum,
              equipment: bookEq,
            });
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Дата", "Date")}
              <input
                type="date"
                value={bookDay}
                onChange={(e) => setBookDay(e.target.value)}
                className="glass-inset rounded-[9px] px-2.5 py-2"
                required
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Начало", "Start")}
              <input
                type="time"
                value={bookStart}
                min="08:00"
                max="19:55"
                step="300"
                onChange={(e) => setBookStart(e.target.value)}
                className="glass-inset rounded-[9px] px-2.5 py-2"
                required
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Конец", "End")}
              <input
                type="time"
                value={bookEnd}
                min="08:05"
                max="20:00"
                step="300"
                onChange={(e) => setBookEnd(e.target.value)}
                className="glass-inset rounded-[9px] px-2.5 py-2"
                required
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Минимум мест", "Minimum seats")}
              <input
                type="number"
                min={1}
                max={1000}
                value={bookCap}
                onChange={(e) => setBookCap(e.target.value)}
                className="glass-inset rounded-[9px] px-2.5 py-2"
                required
              />
            </label>
            <label className="grid gap-1 text-[13px] text-ink-secondary">
              {tr(lang, "Оборудование", "Equipment")}
              <select
                value={bookEq}
                onChange={(e) => setBookEq(e.target.value)}
                className="glass-inset rounded-[9px] px-2.5 py-2"
              >
                <option value="">{tr(lang, "Любое", "Any")}</option>
                {Object.entries(EQUIPMENT_LABELS).map(([id, pair]) => (
                  <option key={id} value={id}>
                    {word(lang, pair)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {bookError && (
            <p className="text-[13px] text-danger" role="alert">
              {bookError}
            </p>
          )}
          <div>
            <PrimaryPill type="submit">
              {tr(lang, "Найти свободные аудитории", "Find available rooms")}
            </PrimaryPill>
          </div>
        </form>

        {bookingFilter && (
          <div className="grid divide-y divide-hairline border-t border-hairline">
            {free.length ? (
              free.map((room) => (
                <div key={room.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <h3 className="font-semibold text-ink">
                      {room.name} · {room.capacity} {tr(lang, "мест", "seats")}
                    </h3>
                    <p className="text-[13px] text-ink-muted">{word(lang, room.location)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GlassPill
                      onClick={() => {
                        closeDialog();
                        router.push(`/room/${encodeURIComponent(room.id)}`);
                      }}
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr(lang, "Карточка", "Room details")}
                    </GlassPill>
                    {canBook && (
                      <PrimaryPill onClick={() => openDialog("booking-request", room.id)}>
                        {tr(lang, "Подать заявку", "Request booking")}
                      </PrimaryPill>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="py-2.5 text-[13px] text-ink-muted">
                {tr(lang, "Подходящих свободных аудиторий нет", "No available rooms match")}
              </p>
            )}
          </div>
        )}

        {!canBook && !canReview && (
          <p className="text-[13px] text-ink-muted">
            {tr(
              lang,
              "Подать заявку может преподаватель или староста в деморежиме.",
              "In the demo, instructors and group representatives can request a booking.",
            )}
          </p>
        )}

        <div className="grid gap-2 border-t border-hairline pt-2">
          <h3 className="text-[15px] font-semibold text-ink">{tr(lang, "Заявки", "Booking requests")}</h3>
          <div className="grid divide-y divide-hairline">
            {bookings.length ? (
              bookings.map((item) => (
                <div key={item.id} className="grid gap-1.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-ink wrap-anywhere">
                      {getRoom(item.room)?.name ?? item.room} · {item.title}
                    </strong>
                    <WorkflowStatusChip status={item.status} lang={lang} />
                  </div>
                  <p className="text-[13px] text-ink-muted">{formatTimeRange(item, lang)}</p>
                  {canReview && item.status === "pending" && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <PrimaryPill onClick={() => void decideBooking(item.id, "approve")}>
                        {tr(lang, "Подтвердить", "Approve")}
                      </PrimaryPill>
                      <GlassPill onClick={() => void decideBooking(item.id, "reject")}>
                        {tr(lang, "Отклонить", "Reject")}
                      </GlassPill>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="py-2 text-[13px] text-ink-muted">
                {tr(lang, "Заявок пока нет", "No booking requests yet")}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (widgetId === "faculty") {
    const instructors = new Map<string, (typeof lessons)[number]>();
    for (const lesson of lessons) {
      if (lesson.teacher && lesson.teacher !== lesson.room && !instructors.has(lesson.teacher)) {
        instructors.set(lesson.teacher, lesson);
      }
    }
    return instructors.size > 0 ? (
      <div className="grid gap-2">
        <p className="text-[13px] text-ink-muted">
          {tr(lang, `По расписанию группы ${group}`, `From the ${group} timetable`)}
        </p>
        <div className="grid divide-y divide-hairline">
          {Array.from(instructors, ([name, lesson]) => (
            <button
              key={name}
              type="button"
              onClick={() => openDialog("faculty-profile", lesson.id)}
              className="flex items-center justify-between gap-2 py-2.5 px-1.5 text-left hover:bg-inset rounded-[12px] cursor-pointer"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                <strong className="block font-semibold text-ink">{name}</strong>
                <small className="block text-[13px] text-ink-muted">{lesson.title}</small>
              </span>
              <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    ) : (
      <p className="text-[13px] text-ink-muted">
        {tr(
          lang,
          "Преподаватели в расписании группы не указаны.",
          "The group timetable has no faculty information.",
        )}
      </p>
    );
  }

  if (widgetId === "qr-codes") {
    const validIds = ROOM_CATALOG.map((r) => r.id);
    return (
      <div className="grid gap-3.5">
        <form
          className="grid gap-2.5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const roomId = parseRoomCode(qrInput, validIds);
            if (!roomId) {
              setQrError(
                tr(lang, "Аудитория для этого кода не найдена.", "No room matches this code."),
              );
              return;
            }
            setQrError("");
            closeDialog();
            router.push(`/room/${encodeURIComponent(roomId)}`);
          }}
        >
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Сканированный код или ссылка", "Scanned code or link")}
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              maxLength={500}
              placeholder="BURMALSTU:ROOM:637k"
              className="glass-inset rounded-[9px] px-2.5 py-2"
              required
            />
          </label>
          {qrError && (
            <p className="text-[13px] text-danger" role="alert">
              {qrError}
            </p>
          )}
          <div>
            <PrimaryPill type="submit">
              {tr(lang, "Открыть карточку", "Open room card")}
            </PrimaryPill>
          </div>
        </form>

        {barcodeSupported && (
          <label className="grid gap-1 text-[13px] text-ink-muted">
            {tr(lang, "Распознать QR из фотографии", "Read QR from an image")}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) {
                  announce(tr(lang, "Изображение больше 5 МБ.", "Image is larger than 5 MB."));
                  return;
                }
                try {
                  const bitmap = await createImageBitmap(file);
                  const Detector = (
                    window as unknown as {
                      BarcodeDetector?: new (opts: { formats: string[] }) => {
                        detect: (bmp: ImageBitmap) => Promise<Array<{ rawValue: string }>>;
                      };
                    }
                  ).BarcodeDetector;
                  if (!Detector) return;
                  const codes = await new Detector({ formats: ["qr_code"] }).detect(bitmap);
                  bitmap.close();
                  const room = codes.map((c) => parseRoomCode(c.rawValue, validIds)).find(Boolean);
                  if (!room) throw new Error("unknown");
                  closeDialog();
                  router.push(`/room/${encodeURIComponent(room)}`);
                } catch {
                  announce(
                    tr(
                      lang,
                      "Код не распознан. Вставьте его текст вручную.",
                      "Could not read the code. Paste its text instead.",
                    ),
                  );
                }
              }}
            />
          </label>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {ROOM_CATALOG.map((room) => (
            <div key={room.id} className="grid gap-1.5">
              <QrCodeSvg roomId={room.id} />
              <GlassPill
                className="!min-h-[32px] !px-2.5 !text-[12px]"
                onClick={() => {
                  closeDialog();
                  router.push(`/room/${encodeURIComponent(room.id)}`);
                }}
              >
                <MapPin className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
                {room.name}
              </GlassPill>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widgetId === "documents") {
    return (
      <div className="grid divide-y divide-hairline">
        {DOCUMENTS_LIST.map((doc) => (
          <button
            key={doc.id}
            type="button"
            onClick={() => downloadBuiltinDocument({ id: doc.id, lessons, group })}
            aria-label={tr(lang, `Скачать ${doc.title[0]}`, `Download ${doc.title[1]}`)}
            className="flex items-center gap-2.5 py-2.5 px-1.5 text-left hover:bg-inset rounded-[12px] cursor-pointer"
          >
            <FileFormatBadge format={doc.format} />
            <span className="flex-1 min-w-0 font-medium text-ink wrap-anywhere">
              {word(lang, doc.title)}
            </span>
            <Download className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          </button>
        ))}
      </div>
    );
  }

  if (widgetId === "requests") {
    return (
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">
            {tr(lang, "Доступ к учебным материалам", "Access to study materials")}
          </h3>
          <Chip neutral>{tr(lang, "Принято", "Received")}</Chip>
        </div>
        <p className="text-[13px] text-ink-muted">
          {tr(
            lang,
            "Пример обращения в учебный офис.",
            "Sample request to the academic office.",
          )}
        </p>
        <div>
          <AccentLinkButton
            onClick={() => {
              closeDialog();
              router.push("/tickets");
            }}
          >
            {tr(lang, "Все обращения", "All tickets")}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </AccentLinkButton>
        </div>
      </div>
    );
  }

  if (widgetId === "teams") {
    const matches = TEAM_CATALOG.filter((item) => {
      const sOk =
        !teamFilter.skill ||
        item.skill.some((v) => v.toLowerCase().includes(teamFilter.skill.toLowerCase()));
      const iOk =
        !teamFilter.interest ||
        item.interest.some((v) => v.toLowerCase().includes(teamFilter.interest.toLowerCase()));
      const fOk =
        !teamFilter.field ||
        item.field.some((v) => v.toLowerCase().includes(teamFilter.field.toLowerCase()));
      return sOk && iOk && fOk;
    });

    return (
      <div className="grid gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Навык", "Skill")}
            <input
              type="text"
              maxLength={70}
              value={teamFilter.skill}
              onChange={(e) => setTeamFilter({ ...teamFilter, skill: e.target.value })}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Интерес", "Interest")}
            <input
              type="text"
              maxLength={70}
              value={teamFilter.interest}
              onChange={(e) => setTeamFilter({ ...teamFilter, interest: e.target.value })}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Направление", "Field")}
            <input
              type="text"
              maxLength={70}
              value={teamFilter.field}
              onChange={(e) => setTeamFilter({ ...teamFilter, field: e.target.value })}
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
        </div>
        <div className="grid divide-y divide-hairline">
          {matches.length ? (
            matches.map((item) => (
              <article key={item.id} className="py-2.5">
                <h3 className="font-semibold text-ink">
                  {word(lang, item.title)} · {word(lang, item.project)}
                </h3>
                <p className="text-[13px] text-ink-muted">
                  {word(lang, item.field)} · {word(lang, item.skill)} · {word(lang, item.interest)}
                </p>
              </article>
            ))
          ) : (
            <p className="py-2.5 text-[13px] text-ink-muted">
              {tr(lang, "Совпадений нет", "No matches")}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (widgetId === "campus-question") {
    const response = campusQuestion
      ? buildContextualAssistantAnswer({
          question: campusQuestion,
          lang,
          group,
          lessons,
          pendingTasks,
          campusOnly: true,
        })
      : null;

    return (
      <div className="grid gap-3">
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const input = new FormData(e.currentTarget).get("question");
            const val = String(input ?? "").trim();
            if (val) setCampusQuestion(val);
          }}
        >
          <label className="grid gap-1 text-[13px] text-ink-secondary">
            {tr(lang, "Вопрос об университете", "Campus question")}
            <input
              name="question"
              defaultValue={campusQuestion}
              maxLength={300}
              required
              className="glass-inset rounded-[9px] px-2.5 py-2"
            />
          </label>
          <div>
            <PrimaryPill type="submit">{tr(lang, "Спросить", "Ask")}</PrimaryPill>
          </div>
        </form>
        {response && <AssistantReplyCard reply={response} />}
      </div>
    );
  }

  return null;
}
