"use client";

import { useEffect, useState } from "react";
import { readPersonalGrades, type PersonalGrade } from "@/lib/api/grades";
import { usePortal } from "@/lib/store/PortalContext";

type GradeLoad = { state: "ready"; items: PersonalGrade[] } | { state: "error"; error: unknown };
type GradesResult = GradeLoad | { state: "loading" } | { state: "signed-out" };

export function usePersonalGrades(attempt = 0): GradesResult {
  const { lang, authMode, ssoUser } = usePortal();
  const account = authMode === "live" ? ssoUser?.id : null;
  const [load, setLoad] = useState<{ account: string; attempt: number; result: GradeLoad }>();

  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    void readPersonalGrades(lang, controller.signal).then(items => {
      if (!controller.signal.aborted) setLoad({ account, attempt, result: { state: "ready", items } });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setLoad({ account, attempt, result: { state: "error", error } });
    });
    return () => controller.abort();
  }, [account, attempt, lang]);

  if (!account) return { state: "signed-out" };
  if (load?.account === account && load.attempt === attempt) return load.result;
  return { state: "loading" };
}
