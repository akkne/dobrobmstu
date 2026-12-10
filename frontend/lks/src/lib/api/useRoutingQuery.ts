"use client";

import { useEffect, useEffectEvent, useState } from "react";

type State<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; error: unknown };

export function useRoutingQuery<T>(key: string | null, request: (signal: AbortSignal, key: string) => Promise<T>): State<T> {
  const [result, setResult] = useState<{ key: string; state: State<T> }>();
  const load = useEffectEvent(request);
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    load(controller.signal, key).then(
      (value) => {
        if (!controller.signal.aborted) setResult({ key, state: { status: "ready", value } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, state: { status: "error", error } });
      },
    );
    return () => controller.abort();
  }, [key]);
  return result && result.key === key ? result.state : { status: "loading" };
}
