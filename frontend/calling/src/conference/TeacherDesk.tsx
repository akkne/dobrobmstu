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
import { AlertIcon, LinkIcon, RadioIcon, RefreshIcon } from "../ui/icons";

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
    <section className="glass-panel grid min-w-0 content-start gap-4 p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent-text"
        >
          <RadioIcon className="h-4 w-4" />
        </span>
        <h2 className="text-[19px] font-bold tracking-tight text-ink">
          {t.teacher}
        </h2>
      </div>

      {!ready && !error && (
        <p role="status" className="text-[14px] text-ink-muted">
          {t.loading}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-danger-border bg-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-danger"
        >
          <span className="inline-flex items-center gap-2">
            <AlertIcon className="h-4 w-4 shrink-0" />
            <span>{errorText(t, error)}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setError("");
              setRevision((v) => v + 1);
            }}
            className="btn-glass-pill !min-h-[36px] !px-3 text-[12px]"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>{t.refresh}</span>
          </button>
        </div>
      )}

      {live && (
        <div className="glass-strong grid gap-3 rounded-[16px] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[16px] font-bold text-ink wrap-anywhere">
              {live.title}
            </h3>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent-text">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-accent"
              />
              {t.live}
            </span>
          </div>
          <div>
            <button
              type="button"
              onClick={() => onRoom(live)}
              className="btn-primary-pill"
            >
              {t.resume}
            </button>
          </div>
        </div>
      )}

      {ready && (
        <form className="grid gap-3" onSubmit={submit}>
          <div className="grid gap-1.5">
            <label
              htmlFor="lecture-title-input"
              className="text-[13px] font-semibold text-ink-secondary"
            >
              {t.title}
            </label>
            <input
              id="lecture-title-input"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={160}
              pattern=".*\S.*"
              className="min-h-[44px] w-full rounded-[12px] border border-input-border bg-glass-strong px-3.5 py-2 text-[15px] text-ink"
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            {!live && (
              <button
                type="submit"
                value="start"
                disabled={busy}
                className="btn-primary-pill"
              >
                {t.start}
              </button>
            )}
            <button
              type="submit"
              value="prepare"
              disabled={busy}
              className="btn-glass-pill"
            >
              <LinkIcon className="h-4 w-4 text-accent-text" />
              <span>{t.prepare}</span>
            </button>
          </div>
        </form>
      )}

      {lessons.length > 0 && (
        <section
          aria-label={t.prepared}
          className="grid gap-3 border-t border-hairline pt-4"
        >
          <h3 className="text-[15px] font-semibold text-ink">{t.prepared}</h3>
          <div className="grid gap-2.5">
            {lessons.map((lesson) => (
              <article
                key={lesson.id}
                className="glass-strong grid gap-3 rounded-[16px] p-4"
              >
                <h4 className="text-[15px] font-bold text-ink wrap-anywhere">
                  {lesson.title}
                </h4>
                {lesson.id === selected ? (
                  <PreparedLink roomId={lesson.id} request={request} t={t} />
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={() => setSelected(lesson.id)}
                      className="btn-glass-pill !min-h-[40px] text-[13px]"
                    >
                      <LinkIcon className="h-4 w-4 text-accent-text" />
                      <span>{t.showLink}</span>
                    </button>
                  </div>
                )}
                <div>
                  <button
                    type="button"
                    disabled={busy || !!live}
                    onClick={() => void save(lesson.id, lesson.title, false)}
                    className="btn-primary-pill !min-h-[40px] text-[13px]"
                  >
                    {t.startLesson}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
