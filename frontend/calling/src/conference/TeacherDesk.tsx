"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  items,
  json,
  room,
  roomPath,
  errorCode,
  payload,
  type Request,
  type Room,
} from "./api";
import { errorText, type Words } from "./strings";
import { newId } from "../lectures/invitations";
import s from "./room.module.css";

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
  const createRequest = useRef<AbortController | null>(null);
  useEffect(() => () => createRequest.current?.abort(), []);
  const intent = useRef<{ id: string; title: string } | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    json(request, "/api/v1/live-rooms", { signal: ctrl.signal })
      .then((v) => items(v, room))
      .then((rows) => {
        if (!ctrl.signal.aborted) {
          setRooms(rows);
          setReady(true);
          setError("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorCode(e));
      });
    return () => ctrl.abort();
  }, [request, revision]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || createRequest.current) return;
    const title = String(
      new FormData(e.currentTarget).get("title") ?? "",
    ).trim();
    if (!title) return;
    if (intent.current?.title !== title)
      intent.current = { title, id: newId() };
    const controller = new AbortController();
    createRequest.current = controller;
    setBusy(true);
    setError("");
    try {
      const data = room(
        await json(request, roomPath(intent.current.id), {
          ...payload("PUT", { title }),
          signal: controller.signal,
        }),
      );
      if (controller.signal.aborted) return;
      intent.current = null;
      onRoom(data);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(errorCode(e));
      if (errorCode(e) === "active_room_exists") setRevision((v) => v + 1);
    } finally {
      createRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className={s.desk}>
      <h2>{t.teacher}</h2>
      {!ready && !error && <p role="status">{t.loading}</p>}
      {error && (
        <p role="alert">
          {errorText(t, error)}{" "}
          <button onClick={() => setRevision((v) => v + 1)}>{t.refresh}</button>
        </p>
      )}
      {rooms.map((r) => (
        <div key={r.id}>
          <h3>{r.title}</h3>
          <button onClick={() => onRoom(r)}>{t.resume}</button>
        </div>
      ))}
      {ready && !rooms.length && (
        <form className={s.form} onSubmit={create}>
          <label>
            {t.title}
            <input name="title" required maxLength={160} pattern=".*\S.*" />
          </label>
          <button disabled={busy}>{busy ? t.working : t.start}</button>
        </form>
      )}
    </section>
  );
}
