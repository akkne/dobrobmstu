import { items, lesson, query } from "./api/contracts";
import type { Gateway } from "./api/client";
import { portalTime } from "./dates";
import { useResource } from "./state";

export function loadSchedule(api: Gateway, group: string, start: string, end: string) {
  const groupPath = group.split("/").map(encodeURIComponent).join("/");
  return api.request(query(`/groups/${groupPath}/schedule`, {
    from: portalTime(start),
    to: portalTime(end),
  }), items(lesson)).then((reply) => reply.items.sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
}

export function useSchedule(api: Gateway, group: string | null, start: string, end: string) {
  return useResource(() => loadSchedule(api, group!, start, end), [group, start, end, api.lang].join(":"), Boolean(group));
}
