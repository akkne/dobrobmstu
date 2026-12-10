"use client";

import { useEffect, useRef, useState } from "react";
import {
  checked,
  json,
  payload,
  removals,
  errorCode,
  type Request,
  type Participant,
  type Removed,
} from "./api";
import { parseInvite, type Invite } from "./invite";
import { errorText, type Words } from "./strings";
import { AlertIcon, CheckIcon, CopyIcon, RefreshIcon } from "../ui/icons";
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
        <div className={`glass-inset ${s.inviteCard}`}>
          <div className={s.tools}>
            <button
              type="button"
              disabled={busy}
              onClick={copyInvite}
              className="btn-primary-pill !min-h-[40px] text-[13px]"
            >
              <CopyIcon className="h-4 w-4" />
              <span>{t.copy}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirm("rotate")}
              className="btn-glass-pill !min-h-[40px] text-[13px]"
            >
              <RefreshIcon className="h-4 w-4 text-accent-text" />
              <span>{t.rotate}</span>
            </button>
          </div>
          {feedback && (
            <p
              role="status"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success"
            >
              <CheckIcon className="h-4 w-4 shrink-0" />
              <span>{t[feedback]}</span>
            </p>
          )}
          {manual && (
            <input
              aria-label={t.manual}
              readOnly
              value={manual}
              className={s.manualInput}
              onFocus={(e) => e.target.select()}
            />
          )}
        </div>
      )}

      {error && (
        <p role="alert" className={s.bannerAlert}>
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{errorText(t, error)}</span>
        </p>
      )}

      <ul>
        {members.map((p) => {
          const initial = Array.from(p.displayName)[0]?.toUpperCase() ?? "У";
          return (
            <li key={p.userId}>
              <div className={s.personInfo}>
                <span aria-hidden="true" className={s.personAvatar}>
                  {initial}
                  <span
                    className={s.presenceBadge}
                    data-presence={p.presence}
                  />
                </span>
                <div className={s.personText}>
                  <strong>
                    {p.displayName}
                    {p.userId === userId && " · " + t.you}
                  </strong>
                  <small>
                    {t[p.role]} · {t[p.presence]} · {t[p.audio]}
                  </small>
                </div>
              </div>
              {host && p.role === "listener" && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t.remove + " " + p.displayName}
                  onClick={() => setConfirm(p)}
                  className="btn-danger-pill !min-h-[40px] !px-3 text-[12px]"
                >
                  {t.remove}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {host && (
        <div className="grid gap-2.5 border-t border-hairline pt-3">
          <div>
            <button
              type="button"
              aria-expanded={showRemoved}
              onClick={() => setShowRemoved(!showRemoved)}
              className="btn-glass-pill !min-h-[40px] text-[13px]"
            >
              {t.removedList}
            </button>
          </div>
          {showRemoved && (
            <ul>
              {!removed.length && (
                <li className="text-[13px] text-ink-muted">{t.none}</li>
              )}
              {removed.map((p) => (
                <li key={p.userId}>
                  <strong className="text-[13px] font-semibold text-ink">
                    {p.displayName}
                  </strong>
                  <button
                    type="button"
                    disabled={busy}
                    className="btn-glass-pill !min-h-[40px] !px-3 text-[12px]"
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
        </div>
      )}

      <dialog
        ref={dialog}
        className={s.modalDialog}
        onCancel={() => setConfirm(null)}
        aria-label={confirm === "rotate" ? t.rotate : t.remove}
      >
        <h2>{confirm === "rotate" ? t.rotate : confirm?.displayName}</h2>
        <p>{confirm === "rotate" ? t.rotateConfirm : t.removeConfirm}</p>
        <div className={s.tools}>
          <button
            type="button"
            className="btn-glass-pill"
            onClick={() => setConfirm(null)}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            className={
              confirm === "rotate" ? "btn-primary-pill" : "btn-danger-solid"
            }
            onClick={confirmAction}
          >
            {confirm === "rotate" ? t.rotate : t.remove}
          </button>
        </div>
      </dialog>
    </div>
  );
}
