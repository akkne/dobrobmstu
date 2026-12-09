"use client";
import { useEffect, useRef, useState } from "react";
import {
  checked,
  json,
  payload,
  record,
  removals,
  errorCode,
  ApiError,
  type Request,
  type Participant,
  type Removed,
} from "./api";
import { invitePath } from "../lectures/invitations";
import { errorText, type Words } from "./strings";
import s from "./room.module.css";

export async function finish(
  request: Request,
  path: string,
  init: RequestInit,
  signal: AbortSignal,
) {
  while (!signal.aborted) {
    const res = await checked(await request(path, { ...init, signal }));
    if (res.status !== 202) return res;
    const seconds = Number(res.headers.get("Retry-After") ?? 2);
    await new Promise<void>((resolve) => {
      function done() {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      }
      const timer = setTimeout(
        done,
        Math.min(30, Math.max(1, Number.isFinite(seconds) ? seconds : 2)) *
          1000,
      );
      signal.addEventListener("abort", done, { once: true });
    });
  }
  throw new DOMException("Aborted", "AbortError");
}
type Invite = { url: string; version: number };
function parseInvite(v: unknown, roomId: string): Invite {
  if (
    record(v) &&
    typeof v.url === "string" &&
    typeof v.version === "number" &&
    Number.isSafeInteger(v.version) &&
    v.version >= 1
  ) {
    const link = new URL(v.url, location.origin);
    if (link.pathname === "/live/join/" + roomId && invitePath(link.href))
      return { url: link.href, version: v.version };
  }
  throw new ApiError("bad_response");
}

export function Participants({
  members,
  host,
  t,
  request,
  path,
  userId,
  roomId,
  onTerminal,
}: {
  members: Participant[];
  host: boolean;
  t: Words;
  request: Request;
  path: string;
  userId: string;
  roomId: string;
  onTerminal: (code: string) => void;
}) {
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [showRemoved, setShowRemoved] = useState(false);
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null);
  const [manual, setManual] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<"rotate" | Participant | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (confirm) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirm]);
  useEffect(() => {
    if (!host || !showRemoved) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const rows = removals(
          await json(request, path + "/removals", { signal: ctrl.signal }),
        );
        if (!ctrl.signal.aborted) setRemoved(rows);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setError(errorCode(e));
          onTerminal(errorCode(e));
        }
      }
      if (!ctrl.signal.aborted) timer = setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [host, path, request, showRemoved, onTerminal]);
  async function act(fn: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setBusy(true);
    setError("");
    setFeedback(null);
    setManual("");
    try {
      await fn(ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError(errorCode(e));
        onTerminal(errorCode(e));
      }
    } finally {
      active.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  async function share(invite: Invite, signal: AbortSignal) {
    if (signal.aborted) return;
    try {
      await navigator.clipboard.writeText(invite.url);
      if (!signal.aborted) setFeedback("copied");
    } catch {
      if (!signal.aborted) {
        setManual(invite.url);
        setFeedback("manual");
      }
    }
  }
  function copyInvite() {
    void act(async (signal) => {
      const invite = parseInvite(
        await json(request, path + "/invitation", { signal }),
        roomId,
      );
      setVersion(invite.version);
      await share(invite, signal);
    });
  }
  function confirmAction() {
    const target = confirm;
    if (!target) return;
    setConfirm(null);
    void act(async (signal) => {
      if (target === "rotate") {
        const current =
          version ??
          parseInvite(
            await json(request, path + "/invitation", { signal }),
            roomId,
          ).version;
        setVersion(null);
        const invite = parseInvite(
          await json(request, path + "/invitation/rotate", {
            ...payload("POST", { expectedVersion: current }),
            signal,
          }),
          roomId,
        );
        setVersion(invite.version);
        await share(invite, signal);
      } else
        await finish(
          request,
          path + "/participants/" + target.userId,
          { method: "DELETE" },
          signal,
        );
    });
  }
  return (
    <div className={s.people}>
      {host && (
        <div className={s.tools}>
          <button disabled={busy} onClick={copyInvite}>
            {t.copy}
          </button>
          <button disabled={busy} onClick={() => setConfirm("rotate")}>
            {t.rotate}
          </button>
        </div>
      )}
      {feedback && <p role="status">{t[feedback]}</p>}
      {manual && (
        <input
          aria-label={t.manual}
          readOnly
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      {error && <p role="alert">{errorText(t, error)}</p>}
      <ul>
        {members.map((p) => (
          <li key={p.userId}>
            <div>
              <strong>
                {p.displayName}
                {p.userId === userId && " · " + t.you}
              </strong>
              <small>
                {t[p.role]} · {t[p.presence]} · {t[p.audio]}
              </small>
            </div>
            {host && p.role === "listener" && (
              <button
                disabled={busy}
                aria-label={t.remove + " " + p.displayName}
                onClick={() => setConfirm(p)}
              >
                {t.remove}
              </button>
            )}
          </li>
        ))}
      </ul>
      {host && (
        <>
          <button
            aria-expanded={showRemoved}
            onClick={() => setShowRemoved(!showRemoved)}
          >
            {t.removedList}
          </button>
          {showRemoved && (
            <ul>
              {!removed.length && <li>{t.none}</li>}
              {removed.map((p) => (
                <li key={p.userId}>
                  <strong>{p.displayName}</strong>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void act(async (signal) =>
                        share(
                          parseInvite(
                            await (
                              await finish(
                                request,
                                path + "/removals/" + p.userId + "/invitation",
                                { method: "PUT" },
                                signal,
                              )
                            ).json(),
                            roomId,
                          ),
                          signal,
                        ),
                      )
                    }
                  >
                    {t.restore}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <dialog
        ref={dialog}
        onCancel={() => setConfirm(null)}
        aria-label={confirm === "rotate" ? t.rotate : t.remove}
      >
        <h2>{confirm === "rotate" ? t.rotate : confirm?.displayName}</h2>
        <p>{confirm === "rotate" ? t.rotateConfirm : t.removeConfirm}</p>
        <div className={s.tools}>
          <button onClick={() => setConfirm(null)}>{t.cancel}</button>
          <button onClick={confirmAction}>
            {confirm === "rotate" ? t.rotate : t.remove}
          </button>
        </div>
      </dialog>
    </div>
  );
}
