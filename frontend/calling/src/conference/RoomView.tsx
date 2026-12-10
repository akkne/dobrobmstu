"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { RoomAudio } from "../media/RoomAudio";
import { RoomVideo } from "../media/RoomVideo";
import {
  authRequest,
  json,
  checked,
  room,
  roster,
  errorCode,
  roomPath,
  type Room,
  type Person,
  type Participant,
  type Request,
} from "./api";
import { dictionary, errorText } from "./strings";
import { Chat } from "./Chat";
import { Participants, finish } from "./Participants";
import type { Language } from "../lectures/copy";
import {
  AlertIcon,
  ChatIcon,
  LinkIcon,
  CloseIcon,
  LogOutIcon,
  PhoneOffIcon,
  RadioIcon,
  UsersIcon,
  VideoIcon,
} from "../ui/icons";
import { trackPointerSheen } from "../ui/pointerSheen";
import s from "./room.module.css";

function formatClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function initials(name: string): string {
  return name.trim().split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toUpperCase() ?? "")
    .join("");
}

export function RoomView({
  roomId,
  admission,
  user,
  language,
  onExit,
}: {
  roomId: string;
  admission?: string;
  user: Person;
  language: Language;
  onExit: (code: string) => void;
}) {
  const lang = useRef(language);
  useEffect(() => {
    lang.current = language;
  }, [language]);

  const request: Request = useCallback(
    (path, init) => authRequest(lang.current, admission)(path, init),
    [admission],
  );
  const t = dictionary[language];
  const path = roomPath(roomId);
  const [current, setCurrent] = useState<Room | null>(null);
  const [members, setMembers] = useState<Participant[]>([]);
  const [fault, setFault] = useState("");
  const [presenceError, setPresenceError] = useState(false);
  const [panel, setPanel] = useState<"participants" | "chat" | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const showAudioLevel = useCallback((level: number) => {
    stageRef.current?.style.setProperty("--level", level.toFixed(3));
  }, []);
  const [cameraControl, setCameraControl] = useState<HTMLDivElement | null>(null);
  const [shareControl, setShareControl] = useState<HTMLDivElement | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sidebarClose = useRef<HTMLButtonElement>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const width = matchMedia("(max-width:767px)");
    const update = () => setNarrow(width.matches);
    queueMicrotask(update);
    width.addEventListener("change", update);
    return () => width.removeEventListener("change", update);
  }, []);

  const loaded = current !== null;
  useEffect(() => {
    if (loaded) titleRef.current?.focus();
  }, [loaded]);

  useEffect(() => {
    if (panel) sidebarClose.current?.focus();
  }, [panel]);

  function closePanel() {
    setPanel(null);
    requestAnimationFrame(() => panelTrigger.current?.focus());
  }

  function togglePanel(
    next: "chat" | "participants",
    trigger: HTMLButtonElement,
  ) {
    panelTrigger.current = trigger;
    if (panel === next) closePanel();
    else setPanel(next);
  }

  const [unread, setUnread] = useState(0);
  const [confirm, setConfirm] = useState<"leave" | "end" | null>(null);
  const [closing, setClosing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const action = useRef<AbortController | null>(null);
  const host =
    current?.host.id === user.id && user.role === "teacher" && !admission;

  const terminal = useCallback(
    (code: string) => {
      if (
        [
          "participant_removed",
          "room_closed",
          "admission_expired",
          "unauthorized",
          "forbidden",
          "not_found",
        ].includes(code)
      )
        onExit(code);
    },
    [onExit],
  );

  useEffect(() => {
    if (current?.state !== "live" || closing) return;
    const timer = window.setInterval(() => {
      setElapsed((value) => value + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [current?.state, closing]);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let entered = false;
    async function poll() {
      try {
        const r = room(await json(request, path, { signal: ctrl.signal }));
        if (ctrl.signal.aborted) return;
        if (r.id !== roomId) throw new Error();
        if (r.state === "ended") {
          onExit("ended");
          return;
        }
        if (r.state === "live" && !entered) {
          await checked(
            await request(path + "/presence", {
              method: "PUT",
              signal: ctrl.signal,
            }),
          );
          if (ctrl.signal.aborted) return;
          entered = true;
        }
        setCurrent(r);
        if (r.state === "live") {
          const rows = roster(
            await json(request, path + "/participants", {
              signal: ctrl.signal,
            }),
          );
          if (!ctrl.signal.aborted) setMembers(rows);
        }
        if (!ctrl.signal.aborted) setFault("");
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setFault(errorCode(e));
          terminal(errorCode(e));
        }
      }
      if (!ctrl.signal.aborted) timer = setTimeout(poll, 2000);
    }
    if (!closing) void poll();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [path, roomId, request, terminal, onExit, closing]);

  useEffect(() => {
    if (current?.state !== "live" || closing) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function beat() {
      try {
        await checked(
          await request(path + "/presence", {
            method: "PUT",
            signal: ctrl.signal,
          }),
        );
        if (!ctrl.signal.aborted) setPresenceError(false);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setPresenceError(true);
          terminal(errorCode(e));
        }
      }
      if (!ctrl.signal.aborted) timer = setTimeout(beat, 15000);
    }
    timer = setTimeout(beat, 15000);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [current?.state, path, request, terminal, closing]);

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (confirm) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirm]);

  async function close() {
    if (!confirm || action.current) return;
    const ending = confirm === "end";
    const ctrl = new AbortController();
    action.current = ctrl;
    setConfirm(null);
    setClosing(true);
    try {
      await finish(
        request,
        path + (ending ? "/end" : "/presence"),
        { method: ending ? "PUT" : "DELETE" },
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) onExit(ending ? "ended" : "left");
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setFault(errorCode(e));
        terminal(errorCode(e));
        setClosing(false);
      }
    } finally {
      action.current = null;
    }
  }

  if (!current) {
    return (
      <main className={s.outcome}>
        <section
          className={`glass-panel glass-panel-interactive ${s.outcomeCard}`}
          onPointerMove={trackPointerSheen}
        >
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
            <RadioIcon className="h-6 w-6" />
          </div>
          <h1>{t.loading}</h1>
          {fault && (
            <p role="alert" className={s.bannerAlert}>
              <AlertIcon className="h-4 w-4 shrink-0" />
              <span>{errorText(t, fault)}</span>
            </p>
          )}
        </section>
      </main>
    );
  }

  const live = current.state === "live" && !closing;
  const listeners = members.filter((member) => member.userId !== current.host.id);

  return (
    <main className={s.room}>
      <header className={s.roomHead}>
        <div className={s.roomTitleWrap}>
          <span className={s.roomIcon}><VideoIcon /></span>
          <h1 ref={titleRef} tabIndex={-1}>{current.title}</h1>
        </div>
        <div className={s.roomMeta}>
          <span className={s.livePill} data-live={live}>
            <span aria-hidden="true" className={s.liveDot} />
            {live ? t.live : t.ending}
          </span>
          <span aria-hidden="true" className={s.timerChip}>
            {formatClock(elapsed)}
          </span>
        </div>
      </header>

      {fault && (
        <p role="alert" className={s.bannerAlert}>
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{errorText(t, fault)}</span>
        </p>
      )}
      {presenceError && (
        <p role="status" className={s.bannerStatus}>
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{t.presence}</span>
        </p>
      )}

      <div className={s.layout}>
        <div className={s.callPane} inert={narrow && !!panel}>
          <div className={s.stage} ref={stageRef}>
            <div className={s.presenterTile}>
              <div className={s.speaker}>
                <div className={s.avatarFrame}>
                  <span className={s.voiceHalo} aria-hidden="true" />
                  <div className={s.avatar} aria-hidden="true">
                    {initials(current.host.displayName)}
                  </div>
                </div>
                <div className={s.speakerName}>
                  <h2>{current.host.displayName}</h2>
                  <span>{t.host}</span>
                </div>
              </div>
              {live && (
                <RoomVideo
                  key={roomId + (host ? ":host" : ":listener")}
                  roomId={roomId}
                  host={host}
                  language={language}
                  request={request}
                  controls={{ camera: cameraControl, screen: shareControl }}
                />
              )}
            </div>
            {listeners.length > 0 && (
              <ul
                className={s.stageParticipants}
                aria-label={t.sceneParticipants}
                tabIndex={0}
              >
                {listeners.map((member) => (
                  <li className={s.participantTile} key={member.userId}>
                    <span className={s.listenerAvatar} aria-hidden="true">
                      {initials(member.displayName)}
                    </span>
                    <div className={s.tileName}>
                      <span>{member.displayName}</span>
                      {member.userId === user.id && <small>{t.you}</small>}
                      {member.presence === "reconnecting" && (
                        <small>{t.reconnecting}</small>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={s.dockWrap}>
            <div className={`glass-dock ${s.dock}`}>
              {live && (
                <div className={s.mediaControls} role="group" aria-label={t.mediaControls}>
                  {host && (
                    <button
                      type="button"
                      className={s.dockBtn}
                      aria-label={t.invite}
                      title={t.invite}
                      aria-expanded={panel === "participants"}
                      aria-controls="call-details"
                      onClick={(event) => togglePanel("participants", event.currentTarget)}
                    >
                      <LinkIcon />
                    </button>
                  )}
                  <RoomAudio
                    roomId={roomId}
                    role={host ? "host" : "listener"}
                    language={language}
                    request={request}
                    onLevel={showAudioLevel}
                  />
                  {host && <div ref={setCameraControl} />}
                </div>
              )}
              <nav className={s.bar} aria-label={t.details}>
                <div className={s.panelControls}>
                  {live && host && <div ref={setShareControl} />}
                  <button
                    type="button"
                    disabled={!live}
                    aria-pressed={panel === "participants"}
                    onClick={(event) => togglePanel("participants", event.currentTarget)}
                    className={s.dockBtn}
                  >
                    <UsersIcon />
                    <span>{t.participants}</span>
                    <span className={s.peopleCount}>({members.length})</span>
                  </button>
                  <button
                    type="button"
                    disabled={!live}
                    aria-pressed={panel === "chat"}
                    onClick={(event) => togglePanel("chat", event.currentTarget)}
                    className={s.dockBtn}
                  >
                    <ChatIcon />
                    <span>{t.chat}{unread > 0 && ` (${unread})`}</span>
                    {unread > 0 && <span aria-hidden="true" className={s.unreadDot} />}
                  </button>
                </div>
                <div className={s.exitControls}>
                  <button
                    type="button"
                    disabled={closing}
                    onClick={() => setConfirm("leave")}
                    className={`${s.dockBtn} ${!host ? s.endBtn : ""}`}
                    aria-label={t.leave}
                    title={t.leave}
                  >
                    {host ? <LogOutIcon /> : <PhoneOffIcon />}
                    <span>{t.leaveShort}</span>
                  </button>
                  {host && (
                    <button
                      type="button"
                      className={`${s.dockBtn} ${s.endBtn}`}
                      disabled={closing}
                      onClick={() => setConfirm("end")}
                      aria-label={t.end}
                      title={t.end}
                    >
                      <PhoneOffIcon />
                      <span>{t.endShort}</span>
                    </button>
                  )}
                </div>
              </nav>
            </div>
          </div>
        </div>

        {live && (
          <aside
            id="call-details"
            hidden={!panel}
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                !e.currentTarget.querySelector("dialog[open]")
              )
                closePanel();
            }}
            className={`glass-panel ${s.aside}`}
            aria-label={panel === "chat" ? t.chat : t.participants}
          >
            <div className={s.sideHead}>
              <div className={s.sideHeadTitle}>
                {panel === "chat" ? (
                  <ChatIcon className="h-[18px] w-[18px] text-accent-text" />
                ) : (
                  <UsersIcon className="h-[18px] w-[18px] text-accent-text" />
                )}
                <h2>{panel === "chat" ? t.chat : t.participants}</h2>
              </div>
              <button
                type="button"
                ref={sidebarClose}
                aria-label={t.back}
                onClick={closePanel}
                className={s.closeBtn}
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <div hidden={panel !== "participants"} className={s.rosterScroll}>
              <Participants
                members={members}
                host={host}
                t={t}
                path={path}
                roomId={roomId}
                request={request}
                userId={user.id}
                onTerminal={terminal}
              />
            </div>
            <Chat
              visible={panel === "chat"}
              request={request}
              path={path}
              roomId={roomId}
              userId={user.id}
              t={t}
              language={language}
              onUnread={setUnread}
              onTerminal={terminal}
            />
          </aside>
        )}
      </div>

      <dialog
        ref={dialog}
        className={s.modalDialog}
        onCancel={() => setConfirm(null)}
        aria-label={confirm === "end" ? t.end : t.leave}
      >
        <h2>{confirm === "end" ? t.end : t.leave}</h2>
        <p>
          {confirm === "end"
            ? t.endConfirm
            : host
              ? t.leaveHost
              : t.leaveConfirm}
        </p>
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
            className={confirm === "end" ? "btn-danger-solid" : "btn-primary-pill"}
            onClick={close}
          >
            {confirm === "end" ? t.end : t.leave}
          </button>
        </div>
      </dialog>
    </main>
  );
}
