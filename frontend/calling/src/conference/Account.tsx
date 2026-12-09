"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  login,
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
  open,
}: {
  request: Request;
  t: Words;
  user: Person | null;
  onUser: (person: Person | null) => void;
  open: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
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

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    lookup.current?.abort();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      onUser(
        await login(
          request,
          String(data.get("login") ?? "").trim(),
          String(data.get("password") ?? ""),
        ),
      );
      setExpanded(false);
    } catch (e) {
      setError(errorCode(e));
    } finally {
      setBusy(false);
    }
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

  if (!expanded && !open) {
    return (
      <div>
        <button
          type="button"
          className="btn-glass-pill w-full justify-between"
          onClick={() => setExpanded(true)}
        >
          <span className="inline-flex items-center gap-2">
            <UserIcon className="h-4 w-4 text-accent-text" />
            <span>{t.signIn}</span>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    );
  }

  return (
    <form
      className="glass-inset grid gap-3.5 rounded-[20px] p-4 sm:p-5"
      onSubmit={submit}
    >
      <h2 className="text-[18px] font-bold tracking-tight text-ink">
        {t.signIn}
      </h2>
      <div className="grid gap-1.5">
        <label
          htmlFor="calling-login"
          className="text-[13px] font-semibold text-ink-secondary"
        >
          {t.email}
        </label>
        <input
          id="calling-login"
          type="email"
          name="login"
          autoComplete="username"
          required
          className="min-h-[44px] w-full rounded-[12px] border border-input-border bg-glass-strong px-3.5 py-2 text-[15px] text-ink"
        />
      </div>
      <div className="grid gap-1.5">
        <label
          htmlFor="calling-password"
          className="text-[13px] font-semibold text-ink-secondary"
        >
          {t.password}
        </label>
        <input
          id="calling-password"
          type="password"
          name="password"
          autoComplete="current-password"
          required
          className="min-h-[44px] w-full rounded-[12px] border border-input-border bg-glass-strong px-3.5 py-2 text-[15px] text-ink"
        />
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-[12px] border border-danger-border bg-danger-bg px-3 py-2 text-[13px] font-medium text-danger"
        >
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{errorText(t, error)}</span>
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary-pill w-full">
        {busy ? t.working : t.signIn}
      </button>
    </form>
  );
}
