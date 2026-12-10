import { useSyncExternalStore } from "react";

export type AssistantHandoff = {
  intent: "workload_plan" | "create_event" | "feature_help";
  text: string;
};

let handoff: AssistantHandoff | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish() {
  for (const listener of listeners) listener();
}

export function setAssistantHandoff(value: AssistantHandoff) {
  handoff = value;
  publish();
}

export function clearAssistantHandoff() {
  handoff = null;
  publish();
}

export function useAssistantHandoff() {
  return useSyncExternalStore(subscribe, () => handoff, () => null);
}
