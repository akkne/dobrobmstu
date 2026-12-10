"use client";

import { useEffect, useState } from "react";

export type IntegrationQuery<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error"; error: unknown };

export function useIntegrationQuery<T>(load: (signal: AbortSignal) => Promise<T>): IntegrationQuery<T> {
  const [query, setQuery] = useState<IntegrationQuery<T>>({ state: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setQuery({ state: "ready", data }); },
      (error: unknown) => { if (!controller.signal.aborted) setQuery({ state: "error", error }); },
    );
    return () => controller.abort();
  }, [load]);

  return query;
}
