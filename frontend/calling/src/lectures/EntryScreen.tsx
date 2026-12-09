"use client";

import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import Link from "next/link";
import { Account } from "../conference/Account";
import { TeacherDesk } from "../conference/TeacherDesk";
import { RoomView } from "../conference/RoomView";
import { authRequest, type Person } from "../conference/api";
import { dictionary, errorText } from "../conference/strings";
import { copy, type Language } from "./copy";
import {
  exchange,
  invitePath,
  openInvitation,
  remember,
  type Entry,
  type Failure,
} from "./invitations";
import styles from "./entry.module.css";

type View = Entry | { kind: "initial" };
const bars = Array.from({ length: 73 }, (_, i) => {
  const x = (i - 36) / 36;
  const envelope = Math.exp(-3.3 * x * x);
  return (
    3 +
    envelope *
      (28 +
        62 * Math.abs(Math.sin(i * 0.175)) +
        37 * Math.abs(Math.cos(i * 0.58)))
  );
});

export function EntryScreen({ roomId }: { roomId?: string }): ReactElement {
  const [language, setLanguage] = useState<Language>("ru");
  const [view, setView] = useState<View>({ kind: "initial" });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [urlError, setUrlError] = useState(false);
  const [returnHash, setReturnHash] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const opened = useRef<string | null>(null);
  const t = copy[language];
  const words = dictionary[language];
  const request = useMemo(() => authRequest(language), [language]);
  const [user, setUser] = useState<Person | null>(null);
  const [hostRoom, setHostRoom] = useState<string | null>(null);
  const [outcome, setOutcome] = useState("");
  const admitted =
    view.kind === "success"
      ? view.admission.admissionToken
      : view.kind === "receipt"
        ? view.admissionToken
        : undefined;
  const activeRoom = hostRoom ?? (admitted ? roomId : null);
  const leaveRoom = useCallback(
    (code: string) => {
      if (roomId) {
        remember(roomId, { kind: "invalid" });
        setView({ kind: "invalid" });
      }
      setHostRoom(null);
      setOutcome(code);
    },
    [roomId],
  );

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      try {
        if (localStorage.getItem("lecture-language") === "en")
          setLanguage("en");
      } catch {
        /* Use the default language when preferences are unavailable. */
      }
      if (roomId && opened.current !== roomId) {
        open(roomId);
        opened.current = roomId;
      }
    });
    function open(id: string) {
      active.current?.abort();
      active.current = null;
      setBusy(false);
      setFailure(null);
      setOutcome("");
      // The room scrubs its invitation from the address bar after reading it.
      setReturnHash(location.hash);
      const entry = openInvitation(id);
      remember(id, entry);
      setView(entry);
    }
    const changed = () => {
      if (roomId) open(roomId);
    };
    window.addEventListener("hashchange", changed);
    return () => {
      mounted = false;
      active.current?.abort();
      active.current = null;
      window.removeEventListener("hashchange", changed);
    };
  }, [roomId]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = copy[language].title;
  }, [language]);

  function selectLanguage(value: Language) {
    setLanguage(value);
    try {
      localStorage.setItem("lecture-language", value);
    } catch {
      /* Keep the preference for this page. */
    }
  }

  function openLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path = invitePath(inputRef.current?.value.trim() ?? "");
    if (path) {
      if (inputRef.current) inputRef.current.value = "";
      location.assign(path);
    } else {
      setUrlError(true);
      inputRef.current?.focus();
    }
  }

  async function join() {
    if (!roomId || view.kind !== "ready" || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setFailure(null);
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const result = await exchange(
        roomId,
        view.invitation,
        language,
        controller.signal,
      );
      if (active.current !== controller || controller.signal.aborted) return;
      if (result.kind === "failure") {
        setFailure(result.error);
        if (
          ["invalid", "participant_removed", "room_closed"].includes(
            result.error,
          )
        ) {
          remember(roomId, { kind: "invalid" });
          setView({ kind: "invalid" });
        }
      } else {
        remember(roomId, result);
        setView(result);
      }
    } catch {
      if (active.current === controller) setFailure("unavailable");
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/calls" className={styles.brand}>
          <svg
            className={styles.logo}
            aria-hidden="true"
            viewBox="0 0 28 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          >
            {[5, 12, 19].map((y) => (
              <path key={y} d={`M2 ${y}q5 -5 12 0t12 0`} />
            ))}
          </svg>
          {language === "ru" ? "поток." : "potok."}
          <span className={styles.service}>{t.service}</span>
        </Link>
        <div role="group" aria-label={t.language} className={styles.languages}>
          {(["ru", "en"] as const).map((value) => (
            <button
              key={value}
              type="button"
              lang={value}
              aria-pressed={language === value}
              onClick={() => selectLanguage(value)}
            >
              {value.toUpperCase()}
            </button>
          ))}
        </div>
      </header>
      {outcome ? (
        <main className={styles.main}>
          <section className={styles.panel}>
            <h1>{errorText(words, outcome)}</h1>
            <Link
              href="/calls"
              className={styles.back}
              onClick={() => setOutcome("")}
            >
              {words.home}
            </Link>
          </section>
        </main>
      ) : activeRoom && user ? (
        <RoomView
          key={activeRoom + user.id}
          roomId={activeRoom}
          admission={admitted}
          user={user}
          language={language}
          onExit={leaveRoom}
        />
      ) : (
        <main className={styles.main}>
          <div className={styles.stage} aria-hidden="true">
            <div className={styles.wave}>
              {bars.map((height, index) => (
                <i key={index} style={{ height: height + "px" }} />
              ))}
            </div>
          </div>
          <section className={`${styles.panel} min-w-0`}>
            <h1>{roomId ? t.join : t.home}</h1>
            <Account
              request={request}
              t={words}
              user={user}
              onUser={setUser}
              language={language}
              returnHash={returnHash}
            />
            {!roomId && user && (
              <Link
                className={styles.back}
                href={`/notifications?lang=${language}`}
              >
                {language === "ru"
                  ? "Настройки уведомлений"
                  : "Notification preferences"}
              </Link>
            )}
            {!roomId && user?.role === "teacher" && (
              <TeacherDesk
                key={user.id}
                request={request}
                t={words}
                onRoom={(r) => setHostRoom(r.id)}
              />
            )}
            {!roomId ? (
              <>
                <p>{t.intro}</p>
                <form onSubmit={openLink} noValidate>
                  <label htmlFor="lecture-url">{t.label}</label>
                  <input
                    id="lecture-url"
                    ref={inputRef}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="none"
                    placeholder="https://…"
                    aria-invalid={urlError}
                    aria-describedby={urlError ? "invite-error" : undefined}
                    onChange={() => setUrlError(false)}
                  />
                  {urlError && (
                    <p id="invite-error" className={styles.alert} role="alert">
                      {t.invalidUrl}
                    </p>
                  )}
                  <button type="submit" className={styles.action}>
                    {t.open}
                    <span aria-hidden="true">→</span>
                  </button>
                </form>
              </>
            ) : (
              <>
                {view.kind === "receipt" && <p role="status">{t.receipt}</p>}
                {view.kind === "initial" && <p role="status">{t.preparing}</p>}
                {view.kind === "ready" && (
                  <>
                    <p
                      role={
                        failure === "room_not_started" ? "status" : undefined
                      }
                    >
                      {failure === "room_not_started"
                        ? t.room_not_started
                        : t.explanation}
                    </p>
                    <button
                      className={styles.action}
                      type="button"
                      onClick={join}
                      disabled={busy || !user || user.role !== "student"}
                    >
                      {busy
                        ? t.loading
                        : failure === "room_not_started"
                          ? t.checkAgain
                          : t.submit}
                      <span aria-hidden="true">→</span>
                    </button>
                  </>
                )}
                {view.kind === "ready" && user && user.role !== "student" && (
                  <p role="status">{t.forbidden}</p>
                )}
                {((failure && failure !== "room_not_started") ||
                  view.kind === "invalid") && (
                  <p className={styles.alert} role="alert">
                    {t[failure ?? "invalid"]}
                  </p>
                )}
                <Link href="/calls" className={styles.back}>
                  ← {t.back}
                </Link>
              </>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
