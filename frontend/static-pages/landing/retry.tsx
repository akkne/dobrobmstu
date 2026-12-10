"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function Retry({ label }: { label: string }) {
  const router = useRouter();
  const [waiting, start] = useTransition();
  return <button type="button" disabled={waiting} onClick={() => start(() => router.refresh())}>{label}</button>;
}
