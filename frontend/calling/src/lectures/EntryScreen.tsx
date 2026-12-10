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
  AudioWaveIcon,
  BellIcon,
  ChatIcon,
  LinkIcon,
  RadioIcon,
  ShieldIcon,
} from "../ui/icons";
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
  return Math.round(
    6 +
      envelope *
        (34 +
          68 * Math.abs(Math.sin(i * 0.175)) +
          40 * Math.abs(Math.cos(i * 0.58))),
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

  const capabilities =
    language === "ru"
      ? [
          { icon: AudioWaveIcon, label: "Opus 48 кГц" },
          { icon: ChatIcon, label: "Синхронный чат" },
          { icon: LinkIcon, label: "Допуск по ссылке" },
          { icon: ShieldIcon, label: "Единый SSO" },
        ]
      : [
          { icon: AudioWaveIcon, label: "Opus 48 kHz" },
          { icon: ChatIcon, label: "Synced chat" },
          { icon: LinkIcon, label: "Invite admission" },
          { icon: ShieldIcon, label: "Portal SSO" },
        ];

  return (
    <div className={`app-canvas ${styles.shell}`}>
      <div className="app-canvas-ambient" aria-hidden="true" />
      <TopBar
        language={language}
        onLanguage={selectLanguage}
        section={t.service}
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
            <Link
              href="/calls"
              className="btn-primary-pill no-underline"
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
          <div
            className={`${styles.stage} ${roomId ? styles.stageCompact : ""}`}
            aria-hidden="true"
          >
            <div className={styles.stageBadgeRow}>
              <span className={styles.stagePill}>
                <span className={styles.stageDot} />
                {language === "ru"
                  ? "Акустический поток · WebRTC"
                  : "Acoustic stream · WebRTC"}
              </span>
              <span className="mono-code text-[12px] font-medium text-[#8ec0ff]">
                {roomId ? "PRE-JOIN" : "LIVE HALL"}
              </span>
            </div>

            <div className={styles.waveWrap}>
              <div className={styles.wave}>
                {bars.map((height, index) => (
                  <i key={index} style={{ height: `${height}px` }} />
                ))}
              </div>
            </div>

            <div className={styles.stageGrid}>
              {capabilities.map(({ icon: Icon, label }) => (
                <div key={label} className={styles.stageCell}>
                  <span className={styles.stageCellIcon}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>

          <section
            className={`glass-panel glass-panel-interactive ${styles.panel}`}
            onPointerMove={trackPointerSheen}
          >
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
              <div>
                <Link
                  className="btn-glass-pill w-max no-underline"
                  href={`/notifications?lang=${language}`}
                >
                  <BellIcon className="h-4 w-4 text-accent-text" />
                  <span>
                    {language === "ru"
                      ? "Настройки уведомлений"
                      : "Notification preferences"}
                  </span>
                </Link>
              </div>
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
              <div className={`glass-inset ${styles.inviteBox}`}>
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
                  <button
                    type="submit"
                    className="btn-primary-pill w-full justify-between"
                  >
                    <span>{t.open}</span>
                    <span className={styles.actionArrow} aria-hidden="true">
                      →
                    </span>
                  </button>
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
                  <div className={`glass-inset ${styles.inviteBox}`}>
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
                      <span className={styles.actionArrow} aria-hidden="true">
                        →
                      </span>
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
        </main>
      )}
    </div>
  );
}
