import { useEffect } from "react";
import { AppState } from "react-native";
import type { Gateway } from "./api/client";

export function useMessengerUpdates(api: Gateway, userId: string, realtime: boolean, refresh: () => void): void {
  useEffect(() => {
    let generation = 0;
    let active = AppState.currentState !== "background" && AppState.currentState !== "inactive";
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let delay = 1000;

    async function connect() {
      const current = generation;
      const reconnect = () => {
        if (generation !== current || !active) return;
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30000);
      };
      try {
        const { url, ticket } = await api.messengerTicket();
        if (generation !== current || !active) return;
        socket = new WebSocket(url, ["messenger.v1", `ticket.${ticket}`]);
        socket.onmessage = ({ data }) => {
          if (current === generation && data === "changed") {
            delay = 1000;
            refresh();
          }
        };
        socket.onclose = reconnect;
      } catch {
        reconnect();
      }
    }

    function disconnect() {
      generation++;
      clearTimeout(retry);
      socket?.close();
      socket = undefined;
    }

    if (realtime && active) void connect();
    const listener = AppState.addEventListener("change", state => {
      if (active === (state === "active")) return;
      active = state === "active";
      disconnect();
      if (active) {
        refresh();
        delay = 1000;
        if (realtime) void connect();
      }
    });
    const timer = setInterval(() => { if (active) refresh(); }, 12000);
    return () => {
      listener.remove();
      clearInterval(timer);
      disconnect();
    };
  }, [api, userId, realtime, refresh]);
}
