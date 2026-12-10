"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  MediaFailure,
  mediaPut,
  negotiate,
  type MediaRequest,
} from "./transport";
import {
  HeadphonesIcon,
  MicIcon,
  MicOffIcon,
  MonitorSpeakerIcon,
  VolumePlayIcon,
} from "../ui/icons";
import s from "../conference/room.module.css";

type Status =
  | "off"
  | "connecting"
  | "waiting"
  | "on"
  | "error"
  | "permission"
  | "play";
type Source = "mic" | "tab";

const words = {
  ru: {
    title: "Звук",
    level: "Уровень звука",
    start: "Включить микрофон",
    listen: "Слушать лекцию",
    tab: "Передавать звук вкладки",
    mic: "Переключиться на микрофон",
    stop: "Отключить звук",
    resume: "Начать воспроизведение",
    off: "Звук выключен",
    connecting: "Подключаем звук…",
    waiting: "Ждём звук преподавателя…",
    on: "Звук подключён",
    play: "Разрешите воспроизведение звука",
    error: "Не удалось подключить звук",
    permission:
      "Источник звука недоступен. Проверьте разрешение и выберите источник со звуком.",
  },
  en: {
    title: "Audio",
    level: "Audio level",
    start: "Enable microphone",
    listen: "Listen to lecture",
    tab: "Share tab audio",
    mic: "Switch to microphone",
    stop: "Disconnect audio",
    resume: "Play audio",
    off: "Audio is off",
    connecting: "Connecting audio…",
    waiting: "Waiting for the lecturer’s audio…",
    on: "Audio connected",
    play: "Allow audio playback",
    error: "Audio connection failed",
    permission:
      "Audio source unavailable. Check permission and choose a source with audio.",
  },
};

const VU_WEIGHTS = [0.35, 0.55, 0.72, 0.88, 1.0, 0.94, 0.85, 0.76, 0.68, 0.54, 0.42, 0.3];

type Props = {
  roomId: string;
  role: "host" | "listener";
  language: "ru" | "en";
  request: MediaRequest;
  onLevel?: (level: number) => void;
};

async function capture(source: Source): Promise<MediaStreamTrack> {
  const stream =
    source === "mic"
      ? await navigator.mediaDevices.getUserMedia({ audio: true })
      : await navigator.mediaDevices.getDisplayMedia({
          audio: true,
          video: { displaySurface: "browser" },
        });
  const selected = stream.getAudioTracks()[0];
  for (const track of stream.getTracks()) if (track !== selected) track.stop();
  if (!selected) throw new MediaFailure("permission");
  return selected;
}

export function RoomAudio({
  roomId,
  role,
  language,
  request,
  onLevel,
}: Props): ReactElement {
  const [status, setStatus] = useState<Status>("off");
  const [meterTrack, setMeterTrack] = useState<MediaStreamTrack | null>(null);
  const [rms, setRms] = useState(0);
  const meter = useRef<HTMLMeterElement>(null);
  const [active, setActive] = useState(false);
  const [source, setSource] = useState<Source>("mic");
  const el = useRef<HTMLAudioElement>(null);
  const api = useRef(request);
  const levelCb = useRef(onLevel);
  const session = useRef<AbortController | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStreamTrack | null>(null);
  const t = words[language];

  useEffect(() => {
    api.current = request;
  }, [request]);

  useEffect(() => {
    levelCb.current = onLevel;
  }, [onLevel]);

  useEffect(
    () => () => {
      session.current?.abort();
      local.current?.stop();
      levelCb.current?.(0);
    },
    [roomId, role],
  );

  useEffect(() => {
    if (!meterTrack) {
      queueMicrotask(() => {
        setRms(0);
        levelCb.current?.(0);
      });
      return;
    }
    const context = new AudioContext();
    const input = context.createMediaStreamSource(
      new MediaStream([meterTrack]),
    );
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    input.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const value = Math.min(1, Math.sqrt(sum / samples.length) * 2.4);
      if (meter.current) meter.current.value = value;
      setRms(value);
      levelCb.current?.(value);
    }, 120);
    return () => {
      clearInterval(timer);
      input.disconnect();
      analyser.disconnect();
      void context.close();
    };
  }, [meterTrack]);

  function stop() {
    session.current?.abort();
    session.current = null;
    setActive(false);
    setMeterTrack(null);
    setRms(0);
    levelCb.current?.(0);
    local.current?.stop();
    local.current = null;
    setStatus("off");
  }

  async function start(kind: Source = "mic") {
    stop();
    const run = new AbortController();
    session.current = run;
    setActive(true);
    const signal = run.signal;
    if (role === "host") {
      setStatus("connecting");
      try {
        const captured = await capture(kind);
        if (signal.aborted) {
          captured.stop();
          return;
        }
        local.current = captured;
        setMeterTrack(captured);
        captured.onended = stop;
        setSource(kind);
      } catch {
        if (!signal.aborted) {
          stop();
          setStatus("permission");
        }
        return;
      }
    }
    const call: MediaRequest = (path, init) => api.current(path, init);
    while (!signal.aborted) {
      const id = crypto.randomUUID();
      const path = "/api/v1/live-rooms/" + roomId + "/connections/" + id;
      const attempt = new AbortController();
      const abort = () => attempt.abort();
      signal.addEventListener("abort", abort, { once: true });
      let lease: ReturnType<typeof setTimeout> | undefined;
      const owned: { pc?: RTCPeerConnection } = {};
      let reason = "";
      setStatus("connecting");
      try {
        await negotiate(
          call,
          path,
          attempt.signal,
          local.current,
          (pc, expiry) => {
            owned.pc = pc;
            peer.current = pc;
            const renew = async () => {
              try {
                if (Date.now() > expiry - 60000) {
                  abort();
                  return;
                }
                await mediaPut(call, path + "/lease", attempt.signal);
                if (!attempt.signal.aborted) lease = setTimeout(renew, 10000);
              } catch (e) {
                reason = e instanceof MediaFailure ? e.code : "";
                abort();
              }
            };
            lease = setTimeout(renew, 10000);
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === "connected" && !attempt.signal.aborted)
                setStatus((previous) =>
                  previous === "play" ? previous : "on",
                );
              if (
                pc.connectionState === "failed" ||
                pc.connectionState === "disconnected"
              )
                abort();
            };
            pc.ontrack = (event) => {
              const audio = el.current;
              if (audio) {
                audio.srcObject = new MediaStream([event.track]);
                void audio.play().catch(() => {
                  if (!attempt.signal.aborted) setStatus("play");
                });
              }
              event.track.onended = abort;
            };
          },
        );
        if (!attempt.signal.aborted)
          await new Promise<void>((resolve) =>
            attempt.signal.addEventListener("abort", () => resolve(), {
              once: true,
            }),
          );
      } catch (e) {
        if (e instanceof MediaFailure) reason = e.code;
      } finally {
        attempt.abort();
        clearTimeout(lease);
        signal.removeEventListener("abort", abort);
        owned.pc?.close();
        if (peer.current === owned.pc) {
          peer.current = null;
          if (el.current) el.current.srcObject = null;
        }
        await call(path, {
          method: "DELETE",
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
      }
      if (signal.aborted) return;
      if (
        [
          "unauthorized",
          "forbidden",
          "participant_removed",
          "room_closed",
          "admission_expired",
          "unsupported_media",
        ].includes(reason)
      ) {
        stop();
        setStatus("error");
        return;
      }
      setStatus(reason === "publisher_unavailable" ? "waiting" : "connecting");
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  async function switchSource(kind: Source) {
    const current = session.current;
    try {
      const next = await capture(kind);
      const sender = peer.current
        ?.getSenders()
        .find((s) => s.track?.kind === "audio");
      if (!sender || current?.signal.aborted || current !== session.current) {
        next.stop();
        return;
      }
      try {
        await sender.replaceTrack(next);
      } catch (e) {
        next.stop();
        throw e;
      }
      local.current?.stop();
      local.current = next;
      setMeterTrack(next);
      next.onended = stop;
      setSource(kind);
      setStatus("on");
    } catch {
      setStatus("permission");
    }
  }

  return (
    <section aria-label={t.title} className={s.audioPod}>
      <p role="status" className={s.audioStatus}>
        <span
          aria-hidden="true"
          className={s.statusDot}
          data-state={status}
        />
        <span>{t[status]}</span>
      </p>

      <audio ref={el} autoPlay />

      {meterTrack && (
        <>
          <meter
            ref={meter}
            min={0}
            max={1}
            aria-label={t.level}
            className="sr-only"
          />
          <div className={s.vuBars} aria-hidden="true">
            {VU_WEIGHTS.map((weight, idx) => {
              const threshold = (idx + 1) / VU_WEIGHTS.length;
              const lit = rms >= threshold * 0.55;
              const height = Math.round(
                5 + weight * (lit ? 14 * Math.max(0.35, rms) : 4),
              );
              return (
                <i
                  key={idx}
                  data-lit={lit}
                  style={{ height: `${height}px` }}
                />
              );
            })}
          </div>
        </>
      )}

      <div className={s.audioActions}>
        {active ? (
          <>
            {role === "host" && (status === "on" || status === "permission") && (
              <button
                type="button"
                className={s.audioBtn}
                onClick={() =>
                  void switchSource(source === "mic" ? "tab" : "mic")
                }
              >
                {source === "mic" ? (
                  <MonitorSpeakerIcon className="h-4 w-4" />
                ) : (
                  <MicIcon className="h-4 w-4" />
                )}
                <span>{source === "mic" ? t.tab : t.mic}</span>
              </button>
            )}
            {role === "listener" && status === "play" && (
              <button
                type="button"
                className={`${s.audioBtn} ${s.audioBtnPrimary}`}
                onClick={() =>
                  void el.current
                    ?.play()
                    .then(() => setStatus("on"))
                    .catch(() => setStatus("play"))
                }
              >
                <VolumePlayIcon className="h-4 w-4" />
                <span>{t.resume}</span>
              </button>
            )}
            <button
              type="button"
              className={`${s.audioBtn} ${s.audioBtnDanger}`}
              onClick={stop}
            >
              <MicOffIcon className="h-4 w-4" />
              <span>{t.stop}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`${s.audioBtn} ${s.audioBtnPrimary}`}
              onClick={() => void start()}
            >
              {role === "host" ? (
                <MicIcon className="h-4 w-4" />
              ) : (
                <HeadphonesIcon className="h-4 w-4" />
              )}
              <span>{role === "host" ? t.start : t.listen}</span>
            </button>
            {role === "host" && (
              <button
                type="button"
                className={s.audioBtn}
                onClick={() => void start("tab")}
              >
                <MonitorSpeakerIcon className="h-4 w-4" />
                <span>{t.tab}</span>
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
