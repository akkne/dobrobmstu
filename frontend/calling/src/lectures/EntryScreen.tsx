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
import { TopBar } from "../ui/TopBar";
import { trackPointerSheen } from "../ui/pointerSheen";
import {
  AlertIcon,
  ArrowRightIcon,
  BellIcon,
  BurmalstuLogo,
  LinkIcon,
  RadioIcon,
  VideoIcon,
} from "../ui/icons";
import { copy, type Language } from "./copy";
import {
  exchange,
  invitePath,
  joinPath,
  openInvitation,
  remember,
  type Entry,
  type Failure,
} from "./invitations";
import styles from "./entry.module.css";

type View = Entry | { kind: "initial" };

export function EntryScreen({ roomId, fromTeaching, initialLanguage }: {
  roomId?: string;
  fromTeaching?: boolean;
  initialLanguage?: Language;
}): ReactElement {
  const [language, setLanguage] = useState<Language>(initialLanguage ?? "ru");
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
  const [outcome, setOutcome] = useState("");
  const admitted =
    view.kind === "success"
      ? view.admission.admissionToken
      : view.kind === "receipt"
        ? view.admissionToken
        : undefined;
  const host = user?.role === "teacher";

  const leaveRoom = useCallback(
    (code: string) => {
      if (roomId) {
        remember(roomId, { kind: "invalid" });
        setView({ kind: "invalid" });
      }
      setOutcome(code);
    },
    [roomId],
  );

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      try {
        if (!initialLanguage && localStorage.getItem("lecture-language") === "en")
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
  }, [roomId, initialLanguage]);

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
    <div className={`app-canvas ${styles.shell}`}>
      <div className="app-canvas-ambient" aria-hidden="true" />
      <TopBar
        language={language}
        onLanguage={selectLanguage}
        section={t.home}
        languageLabel={t.language}
      />
      {outcome ? (
        <main className={styles.mainOutcome}>
          <section
            className={`glass-panel glass-panel-interactive ${styles.outcomeCard}`}
            onPointerMove={trackPointerSheen}
          >
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
              <RadioIcon className="h-6 w-6" />
            </div>
            <h1>{errorText(words, outcome)}</h1>
            {fromTeaching && host ? (
              <a href="/teacher" className="btn-primary-pill no-underline">
                {language === "ru" ? "К расписанию преподавателя" : "Back to teaching schedule"}
              </a>
            ) : (
              <Link href="/calls" className="btn-primary-pill no-underline">
                {words.home}
              </Link>
            )}
          </section>
        </main>
      ) : roomId && user && (host || admitted) ? (
        <RoomView
          key={roomId + user.id}
          roomId={roomId}
          admission={host ? undefined : admitted}
          user={user}
          language={language}
          onExit={leaveRoom}
        />
      ) : (
        <main className={styles.main}>
          <div
            className={`glass-panel glass-panel-interactive ${styles.lobby}`}
            data-invitation={!!roomId}
            onPointerMove={trackPointerSheen}
          >
            <div className={styles.art} aria-hidden="true">
              <div className={styles.aperture}>
                <span className={styles.lens} />
                <span className={styles.lens} />
                <span className={styles.lens} />
                <span className={styles.cameraGlass}>
                  <VideoIcon />
                </span>
                <span className={styles.brandGlass}>
                  <BurmalstuLogo />
                </span>
              </div>
            </div>

            <section className={styles.panel}>
              <h1>{roomId ? t.join : t.home}</h1>
              {roomId && (
                <Account
                  request={request}
                  t={words}
                  user={user}
                  onUser={setUser}
                  language={language}
                  returnHash={returnHash}
                />
              )}

              {!roomId ? (
                <div className={styles.inviteBox}>
                  <p className={styles.lead}>{t.intro}</p>
                  <form
                    className={styles.inviteForm}
                    onSubmit={openLink}
                    noValidate
                  >
                    <div>
                      <label htmlFor="lecture-url" className={styles.fieldLabel}>
                        {t.label}
                      </label>
                      <div className={styles.inputWrap}>
                        <span className={styles.inputIcon} aria-hidden="true">
                          <LinkIcon className="h-4 w-4" />
                        </span>
                        <input
                          id="lecture-url"
                          ref={inputRef}
                          type="url"
                          inputMode="url"
                          autoComplete="off"
                          spellCheck={false}
                          autoCapitalize="none"
                          placeholder="https://…"
                          className={styles.inputField}
                          aria-invalid={urlError}
                          aria-describedby={urlError ? "invite-error" : undefined}
                          onChange={() => setUrlError(false)}
                        />
                        <button
                          type="submit"
                          className={`btn-primary-pill ${styles.openButton}`}
                        >
                          {t.open}
                          <ArrowRightIcon className={styles.actionArrow} />
                        </button>
                      </div>
                    </div>
                    {urlError && (
                      <p
                        id="invite-error"
                        className={styles.alertBox}
                        role="alert"
                      >
                        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{t.invalidUrl}</span>
                      </p>
                    )}
                  </form>
                </div>
              ) : (
                <div className="grid gap-3.5">
                  {view.kind === "receipt" && (
                    <p className={styles.statusBox} role="status">
                      {t.receipt}
                    </p>
                  )}
                  {view.kind === "initial" && (
                    <p className={styles.statusBox} role="status">
                      {t.preparing}
                    </p>
                  )}
                  {view.kind === "ready" && (
                    <div className={styles.inviteBox}>
                      <p
                        className={
                          failure === "room_not_started"
                            ? styles.statusBox
                            : styles.lead
                        }
                        role={
                          failure === "room_not_started" ? "status" : undefined
                        }
                      >
                        {failure === "room_not_started"
                          ? t.room_not_started
                          : t.explanation}
                      </p>
                      <button
                        className="btn-primary-pill w-full justify-between"
                        type="button"
                        onClick={join}
                        disabled={busy || !user || user.role !== "student"}
                      >
                        <span>
                          {busy
                            ? t.loading
                            : failure === "room_not_started"
                              ? t.checkAgain
                              : t.submit}
                        </span>
                        <ArrowRightIcon className={styles.actionArrow} />
                      </button>
                    </div>
                  )}
                  {view.kind === "ready" && user && user.role !== "student" && (
                    <p className={styles.statusBox} role="status">
                      {t.forbidden}
                    </p>
                  )}
                  {((failure && failure !== "room_not_started") ||
                    view.kind === "invalid") && (
                    <p className={styles.alertBox} role="alert">
                      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{t[failure ?? "invalid"]}</span>
                    </p>
                  )}
                  <div>
                    <Link href="/calls" className="btn-glass-pill w-max no-underline">
                      <span aria-hidden="true">←</span>
                      <span>{t.back}</span>
                    </Link>
                  </div>
                </div>
              )}
            </section>
          </div>
          {!roomId && (
            <div className={styles.workspace}>
              <div className={`glass-panel ${styles.account}`}>
                <Account
                  request={request}
                  t={words}
                  user={user}
                  onUser={setUser}
                  language={language}
                />
                {user && (
                  <Link
                    className={`btn-glass-pill no-underline ${styles.notifications}`}
                    href={`/notifications?lang=${language}`}
                  >
                    <BellIcon className="h-4 w-4 text-accent-text" />
                    {t.notifications}
                  </Link>
                )}
              </div>
              {user?.role === "teacher" && (
                <TeacherDesk
                  key={user.id}
                  request={request}
                  t={words}
                  onRoom={(room) => location.assign(joinPath(room.id))}
                />
              )}
            </div>
          )}
        </main>
      )}
    </div>
  );
}
