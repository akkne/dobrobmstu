"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  errorCode,
  items,
  json,
  payload,
  record,
  room,
  roomPath,
  type Request,
  type Room,
} from "./api";
import { errorText, type Words } from "./strings";
import { newId } from "../lectures/invitations";
import { PreparedLink } from "./PreparedLink";
import s from "./room.module.css";

async function deskRooms(request: Request, signal: AbortSignal) {
  const rows = new Map<string, Room>();
  const cursors = new Set<string>();
  let path = "/api/v1/live-rooms";
  while (true) {
    const page = await json(request, path, { signal });
    for (const row of items(page, room)) rows.set(row.id, row);
    if (!record(page)) throw new ApiError("bad_response");
    if (page.nextCursor === null) return [...rows.values()];
    const cursor = page.nextCursor;
    if (typeof cursor !== "string" || !cursor || cursors.has(cursor))
      throw new ApiError("bad_response");
    cursors.add(cursor);
    path = "/api/v1/live-rooms?" + new URLSearchParams({ cursor });
  }
}

export function TeacherDesk({
  request,
  t,
  onRoom,
}: {
  request: Request;
  t: Words;
  onRoom: (room: Room) => void;
}) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const active = useRef<AbortController | null>(null);
  const intents = useRef(new Map<string, { id: string; title: string }>());
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    const ctrl = new AbortController();
    deskRooms(request, ctrl.signal)
      .then((rows) => {
        if (!ctrl.signal.aborted) {
          setRooms(rows);
          setReady(true);
          setSelected((previous) =>
            rows.some((r) => r.id === previous && r.state === "prepared")
              ? previous
              : (rows.find((r) => r.state === "prepared")?.id ?? null),
          );
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorCode(e));
      });
    return () => ctrl.abort();
  }, [request, revision]);

  async function save(id: string, name: string, prepare: boolean) {
    if (active.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    setError("");
    try {
      const result = room(
        await json(request, roomPath(id) + (prepare ? "/prepare" : ""), {
          ...payload("PUT", { title: name }),
          signal: ctrl.signal,
        }),
      );
      if (ctrl.signal.aborted) return;
      if (result.id !== id || result.title !== name)
        throw new ApiError("bad_response");
      if (prepare && result.state === "prepared") {
        setRooms((rows) => [result, ...rows.filter((row) => row.id !== id)]);
        setSelected(id);
        setTitle("");
      } else if (result.state === "live" && !prepare) {
        onRoom(result);
      } else {
        setRevision((v) => v + 1);
        throw new ApiError(
          result.state === "ended" ? "room_closed" : "bad_response",
        );
      }
      intents.current.delete(prepare ? "prepare" : "start");
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError(errorCode(e));
        if (errorCode(e) === "active_room_exists") setRevision((v) => v + 1);
      }
    } finally {
      active.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const button = (e.nativeEvent as SubmitEvent).submitter;
    const mode =
      button instanceof HTMLButtonElement && button.value === "prepare"
        ? "prepare"
        : "start";
    const name = title.trim();
    if (!name || (mode === "start" && live)) return;
    let intent = intents.current.get(mode);
    if (intent?.title !== name) {
      intent = { id: newId(), title: name };
      intents.current.set(mode, intent);
    }
    void save(intent.id, name, mode === "prepare");
  }
  const live = rooms.find(
    (row) => row.state === "live" || row.state === "ending",
  );
  const lessons = rooms.filter((row) => row.state === "prepared");
  return (
    <section className={s.desk}>
      <h2>{t.teacher}</h2>
      {!ready && !error && <p role="status">{t.loading}</p>}
      {error && (
        <p role="alert">
          {errorText(t, error)}{" "}
          <button
            onClick={() => {
              setError("");
              setRevision((v) => v + 1);
            }}
          >
            {t.refresh}
          </button>
        </p>
      )}
      {live && (
        <div className={s.preparedLesson}>
          <h3>{live.title}</h3>
          <button onClick={() => onRoom(live)}>{t.resume}</button>
        </div>
      )}
      {ready && (
        <form className={s.form} onSubmit={submit}>
          <label>
            {t.title}
            <input
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={160}
              pattern=".*\S.*"
            />
          </label>
          <div className={s.deskActions}>
            {!live && (
              <button type="submit" value="start" disabled={busy}>
                {t.start}
              </button>
            )}
            <button type="submit" value="prepare" disabled={busy}>
              {t.prepare}
            </button>
          </div>
        </form>
      )}
      {lessons.length > 0 && (
        <section aria-label={t.prepared}>
          <h3>{t.prepared}</h3>
          {lessons.map((lesson) => (
            <article key={lesson.id} className={s.preparedLesson}>
              <h4>{lesson.title}</h4>
              {lesson.id === selected ? (
                <PreparedLink roomId={lesson.id} request={request} t={t} />
              ) : (
                <button onClick={() => setSelected(lesson.id)}>
                  {t.showLink}
                </button>
              )}
              <button
                disabled={busy || !!live}
                onClick={() => void save(lesson.id, lesson.title, false)}
              >
                {t.startLesson}
              </button>
            </article>
          ))}
        </section>
      )}
    </section>
  );
}
