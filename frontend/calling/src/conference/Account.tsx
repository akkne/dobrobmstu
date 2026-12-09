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
import s from "./room.module.css";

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
    const state = new URLSearchParams({ returnTo: pathname + search + (hash || returnHash || "") });
    location.assign(new URL(`${location.origin}/auth?mode=${mode}&lang=${language}#${state}`));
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
  return (
    <div className={s.account}>
      <button type="button" className={s.accountLink} onClick={() => openAuth("signin")}>
        {t.signIn}
      </button>
      <button type="button" className={s.accountLink} onClick={() => openAuth("register")}>
        {t.register}
      </button>
      {error && <p role="alert">{errorText(t, error)}</p>}
    </div>
  );
}
