"use client";
import { useEffect, useRef, useState } from "react";
import { errorCode, json, payload, roomPath, type Request } from "./api";
import { parseInvite, type Invite } from "./invite";
import { dictionary, errorText, type Words } from "./strings";
import s from "./room.module.css";

export function PreparedLink({
  roomId,
  request,
  t,
}: {
  roomId: string;
  request: Request;
  t: Words;
}) {
  const path = roomPath(roomId) + "/invitation";
  const [invite, setInvite] = useState<Invite | null>(null);
  const [revision, setRevision] = useState(0);
  const [expired, setExpired] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<"copied" | "manual" | null>(null);
  const active = useRef<AbortController | null>(null);
  const field = useRef<HTMLInputElement>(null);

  function display(next: Invite) {
    setExpired(Date.parse(next.expiresAt) <= Date.now());
    setInvite(next);
    setNotice(null);
  }

  useEffect(() => {
    const ctrl = new AbortController();
    json(request, path, { signal: ctrl.signal })
      .then((value) => {
        if (!ctrl.signal.aborted) {
          display(parseInvite(value, roomId));
          setError("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorCode(e));
      });
    return () => {
      ctrl.abort();
      active.current?.abort();
    };
  }, [path, request, revision, roomId]);
  useEffect(() => {
    if (!invite || expired) return;
    const expires = Date.parse(invite.expiresAt);
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const remaining = expires - Date.now();
      if (remaining <= 0) setExpired(true);
      else timer = setTimeout(schedule, Math.min(remaining, 86400000));
    }
    schedule();
    return () => clearTimeout(timer);
  }, [invite, expired]);

  async function rotate() {
    if (!invite || active.current) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    setRotating(true);
    setError("");
    try {
      const value = await json(request, path + "/rotate", {
        ...payload("POST", { expectedVersion: invite.version }),
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted) display(parseInvite(value, roomId));
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setError(errorCode(e));
        if (errorCode(e) === "invite_changed") setRevision((v) => v + 1);
      }
    } finally {
      active.current = null;
      setRotating(false);
    }
  }

  async function copy() {
    if (!invite || Date.parse(invite.expiresAt) <= Date.now()) {
      setExpired(true);
      return;
    }
    try {
      await navigator.clipboard.writeText(invite.url);
      setNotice("copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice("manual");
    }
  }
  return (
    <div className={s.lessonLink}>
      {invite &&
        (expired ? (
          <>
            <p role="status">{t.linkExpired}</p>
            <button type="button" disabled={rotating} onClick={rotate}>
              {t.rotate}
            </button>
          </>
        ) : (
          <>
            <label>
              {t.lessonLink}
              <input
                ref={field}
                readOnly
                value={invite.url}
                onFocus={(e) => e.currentTarget.select()}
              />
            </label>
            <small>
              {t.expires}{" "}
              <time dateTime={invite.expiresAt}>
                {new Date(invite.expiresAt).toLocaleString(
                  t === dictionary.ru ? "ru" : "en",
                )}
              </time>
            </small>
            <button type="button" onClick={copy}>
              {t.copy}
            </button>
            {notice && <p role="status">{t[notice]}</p>}
          </>
        ))}
      {!invite && !error && <p role="status">{t.loading}</p>}
      {error && (
        <p role="alert">
          {errorText(t, error)}{" "}
          <button onClick={() => setRevision((v) => v + 1)}>{t.refresh}</button>
        </p>
      )}
    </div>
  );
}
