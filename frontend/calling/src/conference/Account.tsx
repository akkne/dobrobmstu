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
import s from "./room.module.css";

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
  if (user)
    return (
      <div className={s.account}>
        <span>{user.displayName}</span>
        <button type="button" disabled={busy} onClick={signOut}>
          {t.signOut}
        </button>
        {error && <p role="alert">{errorText(t, error)}</p>}
      </div>
    );
  if (!expanded && !open)
    return (
      <button className={s.accountLink} onClick={() => setExpanded(true)}>
        {t.signIn}
      </button>
    );
  return (
    <form className={s.form} onSubmit={submit}>
      <h2>{t.signIn}</h2>
      <label>
        {t.email}
        <input type="email" name="login" autoComplete="username" required />
      </label>
      <label>
        {t.password}
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </label>
      {error && <p role="alert">{errorText(t, error)}</p>}
      <button disabled={busy}>{busy ? t.working : t.signIn}</button>
    </form>
  );
}
