import { z } from "zod";
import { apiJson } from "@/lib/api/client";
import type { Language } from "@/lib/schemas/portal";

export function subscribeMessenger(lang: Language, refresh: () => void): () => void {
  const scope = new AbortController();
  const url = new URL("/api/v1/messenger/events", window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket | undefined;
  let retry: number | undefined;
  let delay = 1000;

  function reconnect() {
    if (scope.signal.aborted) return;
    retry = window.setTimeout(connect, delay);
    delay = Math.min(delay * 2, 30000);
  }

  async function connect() {
    try {
      const { ticket } = await apiJson("/api/v1/messenger/events/ticket", z.object({
        ticket: z.string().regex(/^[a-f0-9]{64}$/i),
      }), { method: "POST", lang, signal: scope.signal });
      if (scope.signal.aborted) return;
      socket = new WebSocket(url, ["messenger.v1", `ticket.${ticket}`]);
      socket.onmessage = ({ data }) => {
        if (!scope.signal.aborted && data === "changed") {
          delay = 1000;
          refresh();
        }
      };
      socket.onclose = reconnect;
    } catch {
      reconnect();
    }
  }

  void connect();
  return () => {
    scope.abort();
    window.clearTimeout(retry);
    socket?.close();
  };
}
