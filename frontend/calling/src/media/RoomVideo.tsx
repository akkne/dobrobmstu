"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon, ExpandIcon, ScreenIcon, VideoIcon, VideoOffIcon } from "../ui/icons";
import { json, record, roomPath, type Request } from "../conference/api";
import s from "../conference/room.module.css";
import type { Language } from "../lectures/copy";
import { connectMedia, mediaAccessEnded } from "./transport";

type Source = "camera" | "screen";
type Sources = Record<Source, boolean>;
type State = "off" | "connecting" | "on" | "unsupported" | "permission" | "error" | "play";

const sources = ["camera", "screen"] as const;
const unavailable: Sources = { camera: false, screen: false };
const labels = {
  ru: {
    expand: "Развернуть демонстрацию на всё окно",
    collapse: "Свернуть демонстрацию",
    layout: "Раскладка видео",
    tiles: "Плитки",
    focused: "Экран крупно",
    title: "Видео",
    waiting: "Ожидаем видео ведущего",
    connecting: "Подключаем видео…",
    error: "Не удалось подключить видео",
    play: "Воспроизвести видео",
    retry: "Повторить подключение видео",
    camera: {
      title: "Камера",
      button: "Камера",
      preview: "Предпросмотр камеры",
      picture: "Видео ведущего",
      enable: "Включить камеру",
      disable: "Выключить камеру",
      permission: "Не удалось открыть камеру. Проверьте разрешение и подключение камеры.",
      unsupported: "Камера недоступна в этом браузере.",
    },
    screen: {
      title: "Демонстрация экрана",
      button: "Демонстрация",
      preview: "Предпросмотр экрана",
      picture: "Экран ведущего",
      enable: "Показать экран",
      disable: "Остановить показ экрана",
      permission: "Не удалось начать демонстрацию. Проверьте разрешение на захват экрана.",
      unsupported: "Демонстрация экрана недоступна в этом браузере.",
    },
  },
  en: {
    expand: "Expand screen share to fill window",
    collapse: "Collapse screen share",
    layout: "Video layout",
    tiles: "Tiles",
    focused: "Focus on screen",
    title: "Video",
    waiting: "Waiting for presenter video",
    connecting: "Connecting video…",
    error: "Could not connect video",
    play: "Play video",
    retry: "Retry video connection",
    camera: {
      title: "Camera",
      button: "Camera",
      preview: "Camera preview",
      picture: "Presenter video",
      enable: "Turn on camera",
      disable: "Turn off camera",
      permission: "Could not open the camera. Check camera permissions and connection.",
      unsupported: "Camera capture is unavailable in this browser.",
    },
    screen: {
      title: "Screen sharing",
      button: "Share screen",
      preview: "Screen preview",
      picture: "Presenter screen",
      enable: "Share screen",
      disable: "Stop sharing screen",
      permission: "Could not share the screen. Check screen capture permissions.",
      unsupported: "Screen sharing is unavailable in this browser.",
    },
  },
} as const;

export function RoomVideo({
  host,
  language,
  request,
  roomId,
  controls,
}: {
  host: boolean;
  language: Language;
  request: Request;
  roomId: string;
  controls: Record<Source, HTMLDivElement | null>;
}) {
  const copy = labels[language];
  const path = roomPath(roomId) + "/video";
  const [published, setPublished] = useState<Sources>(unavailable);
  const [error, setError] = useState(false);
  const [layout, setLayout] = useState<"tiles" | "focused">("tiles");

  useEffect(() => {
    if (host) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const value = await json(request, path, { signal });
        if (signal.aborted) return;
        if (!record(value) || typeof value.camera !== "boolean" || typeof value.screen !== "boolean")
          throw new Error("Invalid video sources");
        setPublished({ camera: value.camera, screen: value.screen });
        setError(false);
      } catch {
        if (signal.aborted) return;
        setPublished(unavailable);
        setError(true);
      }
      timer = setTimeout(read, 2000);
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [host, path, request]);

  return (
    <section aria-label={copy.title} className={s.videoGrid} data-layout={layout}>
      <div className={s.videoLayout} role="group" aria-label={copy.layout}>
        {(["tiles", "focused"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={layout === value}
            onClick={() => setLayout(value)}
          >
            {copy[value]}
          </button>
        ))}
      </div>
      {!host && !published.camera && !published.screen && (
        <p className={s.videoNotice} role={error ? "alert" : "status"}>{error ? copy.error : copy.waiting}</p>
      )}
      {sources.filter((source) => host || published[source]).map((source) => (
        <VideoFeed
          key={source}
          host={host}
          source={source}
          path={path + "/" + source}
          request={request}
          language={language}
          controls={controls[source]}
        />
      ))}
    </section>
  );
}

function VideoFeed({
  host,
  source,
  path,
  request,
  language,
  controls,
}: {
  host: boolean;
  source: Source;
  path: string;
  request: Request;
  language: Language;
  controls: HTMLDivElement | null;
}) {
  const copy = labels[language];
  const text = copy[source];
  const [state, setState] = useState<State>(host ? "off" : "connecting");
  const [visible, setVisible] = useState(false);
  const element = useRef<HTMLVideoElement>(null);
  const screenDialog = useRef<HTMLDialogElement>(null);
  const expandedVideo = useRef<HTMLVideoElement>(null);
  const session = useRef<AbortController | null>(null);
  const active = state === "connecting" || state === "on" || state === "play";
  const CameraIcon = active ? VideoIcon : VideoOffIcon;

  const start = useCallback(async () => {
    if (session.current || !element.current) return;
    if (
      host && (source === "camera"
        ? !navigator.mediaDevices?.getUserMedia
        : !navigator.mediaDevices?.getDisplayMedia)
    ) {
      setState("unsupported");
      return;
    }

    const video = element.current;
    const controller = new AbortController();
    const { signal } = controller;
    session.current = controller;
    setState("connecting");
    let local: MediaStream | undefined;
    let completion: State = "off";
    const release = () => {
      local?.getTracks().forEach((track) => track.stop());
      if (session.current === controller) video.srcObject = null;
    };
    signal.addEventListener("abort", release, { once: true });
    try {
      if (host) {
        try {
          local = source === "camera"
            ? await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 960 }, height: { ideal: 540 } } })
            : await navigator.mediaDevices.getDisplayMedia({ audio: false, video: { frameRate: { ideal: 15 } } });
        } catch {
          completion = "permission";
          return;
        }
        if (signal.aborted) return;
        const captured = local.getVideoTracks()[0];
        if (!captured || captured.readyState !== "live") {
          completion = "permission";
          return;
        }
        if (source === "screen" && "contentHint" in captured) captured.contentHint = "detail";
        captured.addEventListener("ended", () => controller.abort(), { signal });
        video.srcObject = new MediaStream([captured]);
        setVisible(true);
        void video.play().catch(() => {});
      }

      let retries = 0;
      while (!signal.aborted) {
        setState("connecting");
        const reason = await connectMedia({
          request,
          mediaPath: path,
          signal,
          track: local?.getVideoTracks()[0] ?? null,
          onConnected: () => {
            retries = 0;
            if (host) setState("on");
          },
          onTrack: (track, attempt) => {
            if (host || track.kind !== "video") return;
            video.srcObject = new MediaStream([track]);
            setVisible(true);
            void video.play().catch(() => {
              if (!attempt.aborted) setState("play");
            });
          },
          onClosed: () => {
            if (!host && session.current === controller) {
              setVisible(false);
              video.srcObject = null;
            }
          },
        });
        if (signal.aborted) return;
        if (mediaAccessEnded(reason) || ++retries >= 3) {
          completion = "error";
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    } finally {
      release();
      if (session.current === controller) {
        controller.abort();
        session.current = null;
        setVisible(false);
        setState(completion);
      }
    }
  }, [host, path, request, source]);

  useEffect(() => {
    let mounted = true;
    if (!host) queueMicrotask(() => { if (mounted) void start(); });
    return () => {
      mounted = false;
      session.current?.abort();
      session.current = null;
    };
  }, [host, start]);

  function stop() {
    session.current?.abort();
    session.current = null;
    setVisible(false);
    setState("off");
  }

  return (
    <section className={s.videoPod} aria-label={text.title} data-source={source}>
      <video
        ref={element}
        className={s.videoSurface}
        hidden={!visible}
        muted
        playsInline
        autoPlay
        aria-label={host ? text.preview : text.picture}
        onPlaying={() => { if (!host) setState("on"); }}
      />
      {visible && <span className={s.feedLabel}>{host ? text.title : text.picture}</span>}
      {source === "screen" && visible && (
        <>
          <button
            type="button"
            className={s.screenWindowButton}
            aria-label={copy.expand}
            title={copy.expand}
            aria-haspopup="dialog"
            onClick={() => {
              if (!expandedVideo.current || !element.current) return;
              expandedVideo.current.srcObject = element.current.srcObject;
              screenDialog.current?.showModal();
            }}
          >
            <ExpandIcon />
          </button>
          <dialog
            ref={screenDialog}
            className={s.screenWindow}
            aria-label={text.title}
            onClose={() => {
              if (expandedVideo.current) expandedVideo.current.srcObject = null;
            }}
          >
            <video ref={expandedVideo} autoPlay muted playsInline />
            <button
              type="button"
              className={s.screenWindowButton}
              aria-label={copy.collapse}
              title={copy.collapse}
              onClick={() => screenDialog.current?.close()}
            >
              <CloseIcon />
            </button>
          </dialog>
        </>
      )}
      <div className={s.feedNotice}>
        {state === "connecting" && <p role="status">{copy.connecting}</p>}
        {state === "error" && <p role="alert">{copy.error}</p>}
        {(state === "permission" || state === "unsupported") && <p role="alert">{text[state]}</p>}
        {!host && state === "error" && (
          <button type="button" className={s.dockBtn} onClick={() => void start()}>
            {copy.retry}
          </button>
        )}
        {!host && state === "play" && (
          <button type="button" className={s.dockBtn} onClick={() => void element.current?.play().catch(() => {})}>
            {copy.play}
          </button>
        )}
      </div>
      {host && controls && createPortal(
        <button
          type="button"
          className={s.dockBtn}
          aria-label={active ? text.disable : text.enable}
          title={active ? text.disable : text.enable}
          aria-pressed={active}
          onClick={active ? stop : () => void start()}
        >
          {source === "camera" ? <CameraIcon /> : <ScreenIcon />}
          <span>{text.button}</span>
        </button>,
        controls,
      )}
    </section>
  );
}
