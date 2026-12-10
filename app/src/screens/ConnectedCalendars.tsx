import { useState } from "react";
import { z } from "zod";
import { Linking } from "react-native";
import { campusDateTime } from "../api/calendar";
import { ApiError } from "../api/client";
import { items, query } from "../api/contracts";
import { addDays, dateShort } from "../dates";
import { useAction, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry } from "../ui";
import { portalOrigin } from "./PortalPages";

const value = z.string().nullish();
const record = z.object({ id: z.string(), event: z.object({
  title: z.string(), location: value, description: value, status: z.string(),
  time: z.object({ startDate: value, endDateExclusive: value, startDateTime: value, endDateTime: value, floatingStart: value, floatingEnd: value }),
}) });

export function ConnectedCalendars({ start, end }: { start: string; end: string }) {
  const { api, t, lang } = useSettings();
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string>();
  const action = useAction();
  const origin = portalOrigin();
  const resource = useResource(async () => {
    const records: z.infer<typeof record>[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await api.request(query("/integrations/calendar-events", { limit: 100, cursor }), items(record));
      records.push(...page.items);
      cursor = page.nextCursor ?? undefined;
      if (cursor && seen.has(cursor)) throw new ApiError(502, "bad_response");
      if (cursor) seen.add(cursor);
    } while (cursor);
    return records;
  }, lang, expanded);
  return <Card>
    <Button label={t("Подключённые календари", "Connected calendars")} selected={expanded} onPress={() => setExpanded(!expanded)} />
    {expanded && <>
      <Data resource={{ ...resource, data: resource.data?.flatMap(({ id, event }) => {
        const { time } = event;
        const first = time.startDate ?? (time.startDateTime ? campusDateTime(time.startDateTime).day : time.floatingStart?.slice(0, 10));
        if (!first || event.status === "cancelled") return [];
        const last = time.endDateExclusive ?? (time.endDateTime
          ? addDays(campusDateTime(new Date(Date.parse(time.endDateTime) - 1).toISOString()).day, 1)
          : addDays(time.floatingEnd?.slice(0, 10) ?? first, 1));
        if (first >= end || last <= start) return [];
        const hours = time.startDateTime ? campusDateTime(time.startDateTime).time : time.floatingStart?.slice(11, 16);
        return [{ id, event, first, hours }];
      }).sort((a, b) => a.first.localeCompare(b.first) || (a.hours ?? "").localeCompare(b.hours ?? "")) }}>
        {list => list.map(({ id, event, first, hours }) => <Card key={id}>
          <Entry title={event.title || t("Без названия", "Untitled")} detail={[dateShort(first, lang), hours ?? t("Весь день", "All day")].join(" · ")}
            onPress={() => setSelected(selected === id ? undefined : id)} />
          {selected === id && <>
            {!!event.location && <Entry title={t("Место", "Location")} detail={event.location} />}
            {!!event.description && <Entry title={t("Описание", "Description")} detail={event.description} />}
          </>}
        </Card>)}
      </Data>
      {origin && <Button label={t("Настроить подключение", "Manage calendar connections")} onPress={() => void action.run(() =>
        Linking.openURL(origin + "/settings/integrations"))} />}
      <ActionState action={action} />
    </>}
  </Card>;
}
