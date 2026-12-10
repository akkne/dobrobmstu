import { checked, json, record, roomPath, type Request } from "../conference/api";

const maximumFrameBytes = 64 * 1024;
const frameIntervalMs = 100;

export async function connectCamera(
  request: Request,
  roomId: string,
  signal: AbortSignal,
): Promise<WebTransport> {
  const path = roomPath(roomId) + "/camera";
  const ticket = await json(request, path + "/ticket", {
    method: "POST",
    signal,
  });
  signal.throwIfAborted();
  if (
    !record(ticket) ||
    typeof ticket.url !== "string" ||
    typeof ticket.certificateHash !== "string" ||
    typeof ticket.connectionId !== "string" ||
    !/^[A-Z2-7]{26}$/.test(ticket.connectionId)
  )
    throw new Error("Invalid camera ticket");

  const endpoint = new URL(ticket.url);
  const pin = Uint8Array.from(atob(ticket.certificateHash), (value) =>
    value.charCodeAt(0),
  );
  if (
    endpoint.protocol !== "https:" ||
    endpoint.hostname !== location.hostname ||
    endpoint.username ||
    endpoint.password ||
    pin.byteLength !== 32
  )
    throw new Error("Invalid camera endpoint");

  const transport = new WebTransport(endpoint, {
    requireUnreliable: true,
    serverCertificateHashes: [{ algorithm: "sha-256", value: pin }],
  });
  const close = () => transport.close();
  signal.addEventListener("abort", close, { once: true });
  const remove = () => signal.removeEventListener("abort", close);
  void transport.closed.then(remove, remove);
  const timeout = setTimeout(close, 6500);
  try {
    await transport.ready;
    signal.throwIfAborted();
    renewLease(transport, request, path + "/" + ticket.connectionId + "/lease");
    return transport;
  } finally {
    clearTimeout(timeout);
  }
}

function renewLease(transport: WebTransport, request: Request, path: string): void {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  async function renew() {
    try {
      await checked(await request(path, { method: "PUT", signal: controller.signal }));
      if (!controller.signal.aborted) timer = setTimeout(renew, 10000);
    } catch {
      if (!controller.signal.aborted) transport.close();
    }
  }
  const stop = () => {
    controller.abort();
    clearTimeout(timer);
  };
  void transport.closed.then(stop, stop);
  timer = setTimeout(renew, 10000);
}

export async function publishCamera(
  transport: WebTransport,
  preview: HTMLVideoElement,
  signal: AbortSignal,
  onFrame: () => void,
): Promise<void> {
  const encoder = document.createElement("canvas");
  const context = encoder.getContext("2d", { alpha: false });
  if (!context) throw new Error("Camera encoder unavailable");
  const stream = await transport.createUnidirectionalStream();
  const writer = stream.getWriter();
  try {
    while (!signal.aborted) {
      const started = performance.now();
      if (preview.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const scale = Math.min(640 / preview.videoWidth, 360 / preview.videoHeight, 1);
        const width = Math.max(1, Math.round(preview.videoWidth * scale));
        const height = Math.max(1, Math.round(preview.videoHeight * scale));
        if (encoder.width !== width || encoder.height !== height) {
          encoder.width = width;
          encoder.height = height;
        }
        context.drawImage(preview, 0, 0, width, height);
        let frame = await jpeg(encoder, 0.65);
        if (frame && frame.size > maximumFrameBytes)
          frame = await jpeg(encoder, 0.4);
        signal.throwIfAborted();
        if (frame && frame.size <= maximumFrameBytes) {
          const packet = new Uint8Array(4 + frame.size);
          new DataView(packet.buffer).setUint32(0, frame.size);
          packet.set(new Uint8Array(await frame.arrayBuffer()), 4);
          signal.throwIfAborted();
          await writer.write(packet);
          onFrame();
        }
      }
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, frameIntervalMs - (performance.now() - started))),
      );
    }
  } finally {
    writer.releaseLock();
  }
}

function jpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function viewCamera(
  transport: WebTransport,
  surface: HTMLCanvasElement,
  signal: AbortSignal,
  onFrame: (visible: boolean) => void,
): Promise<void> {
  const streams = transport.incomingUnidirectionalStreams.getReader();
  try {
    const next = await streams.read();
    if (next.done || !(next.value instanceof ReadableStream))
      throw new Error("Camera stream unavailable");

    const context = surface.getContext("2d", { alpha: false });
    if (!context) throw new Error("Camera playback unavailable");
    const reader = next.value.getReader();
    const header = new Uint8Array(4);
    let frame = new Uint8Array(0);
    let received = 0;
    let size: number | null = null;
    try {
      while (!signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error("Camera stream ended");
        if (!(chunk.value instanceof Uint8Array))
          throw new Error("Invalid camera data");
        const bytes = chunk.value;
        let offset = 0;
        while (offset < bytes.byteLength) {
          const target = size === null ? header : frame;
          const amount = Math.min(target.byteLength - received, bytes.byteLength - offset);
          target.set(bytes.subarray(offset, offset + amount), received);
          offset += amount;
          received += amount;
          if (received !== target.byteLength) continue;
          received = 0;
          if (size === null) {
            size = new DataView(header.buffer).getUint32(0);
            if (size > maximumFrameBytes) throw new Error("Invalid camera frame");
            if (size === 0) {
              onFrame(false);
              size = null;
            } else {
              frame = new Uint8Array(size);
            }
          } else {
            const bitmap = await createImageBitmap(new Blob([frame], { type: "image/jpeg" }));
            try {
              signal.throwIfAborted();
              if (surface.width !== bitmap.width || surface.height !== bitmap.height) {
                surface.width = bitmap.width;
                surface.height = bitmap.height;
              }
              context.drawImage(bitmap, 0, 0);
              onFrame(true);
            } finally {
              bitmap.close();
            }
            size = null;
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  } finally {
    streams.releaseLock();
  }
}
