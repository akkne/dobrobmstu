"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, api, type Locale } from "../../../../admin/src/contracts";

export function SessionExit({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(false);
  const ru = locale === "ru";
  return <>
    <button type="button" disabled={working} onClick={async () => {
      if (!window.dispatchEvent(new Event("news-editor-leave", { cancelable: true }))) return;
      setWorking(true);
      try {
        await api("/api/v1/session", locale, { method: "DELETE" });
        router.replace("/");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) router.replace("/");
        else setError(true);
      } finally {
        setWorking(false);
      }
    }}>{ru ? "Выйти" : "Sign out"}</button>
    {error && <span role="alert" className="error">{ru ? "Не удалось завершить сеанс." : "Could not sign out."}</span>}
  </>;
}
