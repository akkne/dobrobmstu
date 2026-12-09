export type MediaRequest = (
  path: string,
  init?: RequestInit,
) => Promise<Response>;
type Description = { type: "offer" | "answer"; sdp: string };

export class MediaFailure extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readDescription(value: unknown): Description | null {
  if (value === null) return null;
  if (
    record(value) &&
    (value.type === "offer" || value.type === "answer") &&
    typeof value.sdp === "string"
  )
    return { type: value.type, sdp: value.sdp };
  throw new MediaFailure("media_unavailable");
}

export async function mediaPut(
  request: MediaRequest,
  path: string,
  signal: AbortSignal,
  body?: Description,
): Promise<Record<string, unknown>> {
  const response = await request(path, {
    method: "PUT",
    signal,
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok || !record(result))
    throw new MediaFailure(
      record(result) && typeof result.code === "string"
        ? result.code
        : "media_unavailable",
    );
  return result;
}

function readIce(value: unknown): RTCIceServer[] {
  if (!Array.isArray(value) || !value.length)
    throw new MediaFailure("media_unavailable");
  return value.map((server: unknown) => {
    if (
      !record(server) ||
      !Array.isArray(server.urls) ||
      !server.urls.every(
        (u: unknown) => typeof u === "string" && /^(stun|turn|turns):/.test(u),
      )
    )
      throw new MediaFailure("media_unavailable");
    return {
      urls: server.urls,
      username:
        typeof server.username === "string" ? server.username : undefined,
      credential:
        typeof server.credential === "string" ? server.credential : undefined,
    };
  });
}

async function gather(
  pc: RTCPeerConnection,
  signal: AbortSignal,
): Promise<Description> {
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timeout);
        pc.removeEventListener("icegatheringstatechange", change);
        signal.removeEventListener("abort", cancel);
        if (error) reject(error);
        else resolve();
      };
      const change = () => {
        if (pc.iceGatheringState === "complete") finish();
      };
      const cancel = () => finish(new DOMException("Aborted", "AbortError"));
      // An unreachable TURN transport can leave Chromium gathering past the reservation.
      // Send one complete snapshot once the collection budget expires.
      const timeout = setTimeout(() => {
        if (pc.localDescription?.sdp.includes("a=candidate:")) finish();
        else finish(new MediaFailure("media_unavailable"));
      }, 5000);
      pc.addEventListener("icegatheringstatechange", change);
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      else change();
    });
  }
  const desc = readDescription(pc.localDescription?.toJSON());
  if (!desc) throw new MediaFailure("media_unavailable");
  if (!desc.sdp.includes("a=end-of-candidates"))
    desc.sdp = desc.sdp.trimEnd() + "\r\na=end-of-candidates\r\n";
  return desc;
}

export async function negotiate(
  request: MediaRequest,
  path: string,
  signal: AbortSignal,
  track: MediaStreamTrack | null,
  created: (peer: RTCPeerConnection, turnExpiry: number) => void,
): Promise<void> {
  const reservation = await mediaPut(request, path, signal);
  signal.throwIfAborted();
  const pc = new RTCPeerConnection({
    iceServers: readIce(reservation.iceServers),
  });
  created(
    pc,
    typeof reservation.turnExpiresAt === "string"
      ? Date.parse(reservation.turnExpiresAt)
      : Infinity,
  );
  if (track) {
    pc.addTransceiver(track, { direction: "sendonly" });
    await pc.setLocalDescription(await pc.createOffer());
  } else {
    const offer = readDescription(reservation.remoteDescription);
    if (!offer || offer.type !== "offer")
      throw new MediaFailure("media_unavailable");
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
  }
  const local = await gather(pc, signal);
  const result = await mediaPut(request, path + "/description", signal, local);
  if (track) {
    const answer = readDescription(result.remoteDescription);
    if (!answer || answer.type !== "answer")
      throw new MediaFailure("media_unavailable");
    await pc.setRemoteDescription(answer);
  }
}
