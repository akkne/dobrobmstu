"use client";

import { useEffect, useId, useRef, useState } from "react";
import { errorCode, json, payload, roomPath, type Request } from "./api";
import { parseInvite, type Invite } from "./invite";
import { dictionary, errorText, type Words } from "./strings";
import { AlertIcon, CheckIcon, CopyIcon, RefreshIcon } from "../ui/icons";

export function InvitationLink({
  roomId,
  request,
  t,
}: {
  roomId: string;
  request: Request;
  t: Words;
}) {
  const path = roomPath(roomId) + "/invitation";
  const fieldId = useId();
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
    <div className="grid w-full gap-2.5">
      {invite &&
        (expired ? (
          <div className="grid gap-2.5 rounded-[14px] border border-warning-border bg-warning-bg p-3">
            <p role="status" className="text-[13px] font-medium text-warning">
              {t.linkExpired}
            </p>
            <div>
              <button
                type="button"
                disabled={rotating}
                onClick={rotate}
                className="btn-glass-pill !min-h-[40px] text-[13px]"
              >
                <RefreshIcon className="h-4 w-4 text-accent-text" />
                <span>{t.rotate}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            <label
              htmlFor={fieldId}
              className="text-[12px] font-semibold text-ink-muted"
            >
              {t.lessonLink}
            </label>
            <input
              id={fieldId}
              ref={field}
              readOnly
              value={invite.url}
              onFocus={(e) => e.currentTarget.select()}
              className="mono-code min-h-[42px] w-full rounded-[12px] border border-input-border bg-inset px-3 py-2 text-[13px] text-ink"
            />
            <small className="tabular-num text-[12px] text-ink-muted">
              {t.expires}{" "}
              <time dateTime={invite.expiresAt}>
                {new Date(invite.expiresAt).toLocaleString(
                  t === dictionary.ru ? "ru" : "en",
                )}
              </time>
            </small>
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={copy}
                className="btn-glass-pill !min-h-[40px] text-[13px]"
              >
                <CopyIcon className="h-4 w-4 text-accent-text" />
                <span>{t.copy}</span>
              </button>
              {notice && (
                <p
                  role="status"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success"
                >
                  <CheckIcon className="h-4 w-4 shrink-0" />
                  <span>{t[notice]}</span>
                </p>
              )}
            </div>
          </div>
        ))}
      {!invite && !error && (
        <p role="status" className="text-[13px] text-ink-muted">
          {t.loading}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-danger"
        >
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{errorText(t, error)}</span>
          <button
            type="button"
            onClick={() => setRevision((v) => v + 1)}
            className="btn-glass-pill !min-h-[36px] !px-3 text-[12px]"
          >
            {t.refresh}
          </button>
        </p>
      )}
    </div>
  );
}
