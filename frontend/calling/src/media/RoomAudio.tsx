"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import {
  MediaFailure,
  mediaPut,
  negotiate,
  type MediaRequest,
} from "./transport";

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
type Props = {
  roomId: string;
  role: "host" | "listener";
  language: "ru" | "en";
  request: MediaRequest;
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
}: Props): ReactElement {
  const [status, setStatus] = useState<Status>("off");
  const [meterTrack, setMeterTrack] = useState<MediaStreamTrack | null>(null);
  const meter = useRef<HTMLMeterElement>(null);
  const [active, setActive] = useState(false);
  const [source, setSource] = useState<Source>("mic");
  const el = useRef<HTMLAudioElement>(null);
  const api = useRef(request);
  const session = useRef<AbortController | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStreamTrack | null>(null);
  const t = words[language];
  useEffect(() => {
    api.current = request;
  }, [request]);
  useEffect(
    () => () => {
      session.current?.abort();
      local.current?.stop();
    },
    [roomId, role],
  );

  useEffect(() => {
    if (!meterTrack) return;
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
      if (meter.current)
        meter.current.value = Math.min(1, Math.sqrt(sum / samples.length));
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
    <section aria-label={t.title}>
      <p role="status">{t[status]}</p>
      <audio ref={el} autoPlay />
      {meterTrack && <meter ref={meter} min={0} max={1} aria-label={t.level} />}
      {active ? (
        <>
          {role === "host" && (status === "on" || status === "permission") && (
            <button
              type="button"
              onClick={() =>
                void switchSource(source === "mic" ? "tab" : "mic")
              }
            >
              {source === "mic" ? t.tab : t.mic}
            </button>
          )}
          {role === "listener" && status === "play" && (
            <button
              type="button"
              onClick={() =>
                void el.current
                  ?.play()
                  .then(() => setStatus("on"))
                  .catch(() => setStatus("play"))
              }
            >
              {t.resume}
            </button>
          )}
          <button type="button" onClick={stop}>
            {t.stop}
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => void start()}>
            {role === "host" ? t.start : t.listen}
          </button>
          {role === "host" && (
            <button type="button" onClick={() => void start("tab")}>
              {t.tab}
            </button>
          )}
        </>
      )}
    </section>
  );
}
