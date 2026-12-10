"use client";

import { useEffect, useRef, useState } from "react";
import type { Request } from "../conference/api";
import s from "../conference/room.module.css";
import type { Language } from "../lectures/copy";
import { connectCamera, publishCamera, viewCamera } from "./cameraTransport";

const labels = {
  ru: {
    title: "Видео",
    preview: "Предпросмотр камеры",
    picture: "Видео ведущего",
    enable: "Включить камеру",
    disable: "Выключить камеру",
    connecting: "Подключаем видео…",
    publishing: "Камера включена",
    waiting: "Ожидаем видео ведущего",
    unsupported: "Этот браузер не поддерживает видео по QUIC.",
    permission: "Не удалось открыть камеру. Проверьте разрешение и подключение камеры.",
    error: "Не удалось подключить видео. Проверьте доступность QUIC и попробуйте ещё раз.",
    retry: "Повторить подключение видео",
  },
  en: {
    title: "Video",
    preview: "Camera preview",
    picture: "Presenter video",
    enable: "Turn on camera",
    disable: "Turn off camera",
    connecting: "Connecting video…",
    publishing: "Camera is on",
    waiting: "Waiting for presenter video",
    unsupported: "This browser does not support video over QUIC.",
    permission: "Could not open the camera. Check camera permissions and connection.",
    error: "Could not connect video. Check that QUIC is available and try again.",
    retry: "Retry video connection",
  },
} satisfies Record<Language, Record<string, string>>;

type State = "off" | "connecting" | "publishing" | "waiting" | "playing" | "unsupported" | "permission" | "error";

export function RoomCamera({
  host,
  language,
  request,
  roomId,
}: {
  host: boolean;
  language: Language;
  request: Request;
  roomId: string;
}) {
  const copy = labels[language];
  const [state, setState] = useState<State>("off");
  const [retry, setRetry] = useState(0);
  const preview = useRef<HTMLVideoElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const publishing = useRef<AbortController | null>(null);
  const active = state === "connecting" || state === "publishing";

  useEffect(() => {
    return () => publishing.current?.abort();
  }, [roomId, request]);

  useEffect(() => {
    if (host) return;
    const controller = new AbortController();
    const { signal } = controller;
    let idle: ReturnType<typeof setTimeout>;
    async function watch() {
      if (typeof WebTransport === "undefined") {
        setState("unsupported");
        return;
      }
      setState("connecting");
      try {
        const transport = await connectCamera(request, roomId, signal);
        setState("waiting");
        await viewCamera(transport, surface.current!, signal, (visible) => {
          clearTimeout(idle);
          setState(visible ? "playing" : "waiting");
          if (visible) idle = setTimeout(() => setState("waiting"), 2500);
        });
      } catch {
        if (!signal.aborted) setState("error");
      } finally {
        clearTimeout(idle);
        controller.abort();
      }
    }
    queueMicrotask(() => {
      if (!signal.aborted) void watch();
    });
    return () => {
      controller.abort();
      clearTimeout(idle);
    };
  }, [host, roomId, request, retry]);

  async function start() {
    if (publishing.current) return;
    if (typeof WebTransport === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    publishing.current = controller;
    const video = preview.current!;
    setState("connecting");
    let stream: MediaStream | undefined;
    let failure: State = "permission";
    const release = () => {
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
    };
    signal.addEventListener("abort", release, { once: true });
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 15 } },
      });
      signal.throwIfAborted();
      stream.getVideoTracks()[0]?.addEventListener("ended", () => controller.abort(), { signal });
      video.srcObject = stream;
      await video.play();
      failure = "error";
      const transport = await connectCamera(request, roomId, signal);
      const closed = transport.closed.then(() => {
        throw new Error("Camera transport closed");
      });
      let confirmed = false;
      await Promise.race([
        closed,
        publishCamera(transport, video, signal, () => {
          if (!confirmed && !signal.aborted) {
            confirmed = true;
            setState("publishing");
          }
        }),
      ]);
    } catch {
      if (!signal.aborted) setState(failure);
    } finally {
      if (publishing.current === controller) {
        publishing.current = null;
        if (signal.aborted) setState("off");
      }
      controller.abort();
      release();
    }
  }

  function stop() {
    const controller = publishing.current;
    publishing.current = null;
    controller?.abort();
    setState("off");
  }

  const status = state === "off" || state === "playing" ? "" : copy[state];
  const failed = state === "error" || state === "permission" || state === "unsupported";
  return (
    <section aria-label={copy.title} className={s.cameraPod}>
      {host ? (
        <video
          ref={preview}
          hidden={state !== "publishing"}
          autoPlay
          playsInline
          muted
          className={s.cameraSurface}
          aria-label={copy.preview}
        />
      ) : (
        <canvas
          ref={surface}
          hidden={state !== "playing"}
          role="img"
          aria-label={copy.picture}
          className={s.cameraSurface}
        />
      )}
      {status && <p role={failed ? "alert" : "status"}>{status}</p>}
      {host && (
        <button type="button" className={s.audioBtn} onClick={active ? stop : () => void start()}>
          {active ? copy.disable : copy.enable}
        </button>
      )}
      {!host && state === "error" && (
        <button type="button" className={s.audioBtn} onClick={() => setRetry((value) => value + 1)}>
          {copy.retry}
        </button>
      )}
    </section>
  );
}
