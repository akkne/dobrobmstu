"use client";

import { useEffect, useRef, useState } from "react";
import {
  logout,
  json,
  person,
  errorCode,
  type Request,
  type Person,
} from "./api";
import { errorText, type Words } from "./strings";
import { AlertIcon, LogOutIcon, UserIcon } from "../ui/icons";

export function Account({
  request,
  t,
  user,
  onUser,
  language,
  returnHash,
}: {
  request: Request;
  t: Words;
  user: Person | null;
  onUser: (person: Person | null) => void;
  language: "en" | "ru";
  returnHash?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lookup = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lookup.current = controller;
    (async () => {
      try {
        const profile = person(
          await json(request, "/api/v1/users/me", {
            signal: controller.signal,
          }),
        );
        if (!controller.signal.aborted) {
          onUser(profile);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          if (errorCode(e) === "unauthorized") onUser(null);
          else setError("authOffline");
        }
      }
    })();
    return () => controller.abort();
  }, [request, onUser]);

  function openAuth(mode: "signin" | "register") {
    const { pathname, search, hash } = location;
    const state = new URLSearchParams({
      returnTo: pathname + search + (hash || returnHash || ""),
    });
    location.assign(
      new URL(`${location.origin}/auth?mode=${mode}&lang=${language}#${state}`),
    );
  }

  async function signOut() {
    lookup.current?.abort();
    setBusy(true);
    setError("");
    try {
      await logout(request);
      onUser(null);
    } catch (e) {
      setError(errorCode(e));
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    const initial = Array.from(user.displayName)[0]?.toUpperCase() ?? "П";
    return (
      <div className="glass-inset grid gap-2.5 rounded-[18px] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-text"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <span className="block truncate text-[14px] font-semibold text-ink">
                {user.displayName}
              </span>
              <span className="block text-[12px] text-ink-muted">
                {user.role === "teacher" ? t.host : t.listener}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={signOut}
            className="btn-glass-pill !min-h-[40px] !px-3.5 text-[13px]"
          >
            <LogOutIcon className="h-4 w-4 text-ink-muted" />
            <span>{t.signOut}</span>
          </button>
        </div>
        {error && (
          <p
            role="alert"
            className="flex items-center gap-2 text-[13px] font-medium text-danger"
          >
            <AlertIcon className="h-4 w-4 shrink-0" />
            <span>{errorText(t, error)}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="glass-inset grid gap-2.5 rounded-[18px] p-3.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className="btn-primary-pill flex-1"
          onClick={() => openAuth("signin")}
        >
          <UserIcon className="h-4 w-4" />
          <span>{t.signIn}</span>
        </button>
        <button
          type="button"
          className="btn-glass-pill flex-1"
          onClick={() => openAuth("register")}
        >
          <span>{t.register}</span>
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 text-[13px] font-medium text-danger"
        >
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{errorText(t, error)}</span>
        </p>
      )}
    </div>
  );
}
