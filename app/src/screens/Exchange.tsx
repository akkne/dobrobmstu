import { useState } from "react";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { campusDateTime, personalEvent, readCalendar } from "../api/calendar";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ApiError } from "../api/client";
import { asPortalTask, readWorkTasks, saveWorkTask, setWorkTaskDone, timeZone } from "../api/workload";
import { event, items, query, retakes } from "../api/contracts";
import { addDays, portalTime, today, weekStart } from "../dates";
import { type ExportEvent, asEvent, calendarFile, parseCalendarIcsImport, parseTaskFile, taskFile } from "../exchange";
import { loadSchedule } from "../schedule";
import { useAction, usePortal, useSettings } from "../state";
import { ActionState, Button, Card, Label, Page, Row, useConfirm } from "../ui";

async function share(name: string, type: string, value: string) {
  if (!(await Sharing.isAvailableAsync())) throw new ApiError(0, "sharing_unavailable");
  const file = new File(Paths.cache, name);
  try {
    await file.write(value, { encoding: "utf8" });
    await Sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    if (file.exists) file.delete();
  }
}

export function Exchange({ documents = false }: { documents?: boolean }) {
  const { api, t } = useSettings();
  const { group, groupName } = usePortal();
  const [result, setResult] = useState("");
  const action = useAction();
  const confirm = useConfirm();
  async function exportCalendar(scheduleOnly: boolean) {
    const start = weekStart(today());
    const end = addDays(start, 7);
    const lessons = groupName ? await loadSchedule(api, groupName, start, end) : [];
    const entries = lessons.filter((item) => item.status !== "cancelled").map(asEvent);
    if (!scheduleOnly) {
      const [personal, groupEvents, repeats] = await Promise.all([
        readCalendar(api, start, end),
        group ? api.request(query("/group-events", { groupId: group }), items(event)) : Promise.resolve({ items: [] }),
        group ? api.request(query("/retakes", { groupId: group }), retakes) : Promise.resolve({ slots: [] }),
      ]);
      for (const item of personal.items) {
        if (entries.some(e => e.id === item.sourceId) || item.kind === "deadline") continue;
        entries.push({ id: item.sourceId, title: item.title ?? t("Учебный блок", "Study block"),
          interval: item.interval ?? { kind: "timed", startsAt: item.startsAt, endsAt: item.endsAt } });
      }
      for (const item of [...groupEvents.items, ...repeats.slots.filter(slot => slot.request?.status === "approved")]) {
        if (item.day >= start && item.day < end) entries.push({ id: item.id, title: item.title, interval: {
          kind: "timed", startsAt: portalTime(item.day, item.start), endsAt: portalTime(item.day, item.end),
        } });
      }
    }
    await share(scheduleOnly ? "burmalstu-schedule.ics" : "burmalstu-calendar.ics", "text/calendar", calendarFile(entries));
  }

  async function importFile() {
    setResult("");
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const file = new File(asset.uri);
    try {
      if ((asset.size ?? file.size) > 1024 * 1024) throw new ApiError(400, "import_file");
      const content = await file.text();
      if (/\.ics$/i.test(asset.name)) {
        const records = parseImport(() => parseCalendarIcsImport(content));
        confirm(t(`Импортировать события (${records.length})?`, `Import events (${records.length})?`), () =>
          void action.run(async () => {
            const fingerprint = (title: string, period: ExportEvent["interval"]) => JSON.stringify([title, ...(period.kind === "timed"
              ? [Date.parse(period.startsAt), Date.parse(period.endsAt)] : [period.startDate, period.endDateExclusive, period.timeZone])]);
            const seen = new Set<string>();
            const checked = new Set<string>();
            let count = 0;
            for (const item of records) {
              const period = item.interval;
              const day = period.kind === "allDay" ? period.startDate : campusDateTime(period.startsAt).day;
              if (!checked.has(day)) {
                const calendar = await readCalendar(api, day, addDays(day, 1));
                for (const entry of calendar.items) {
                  if (entry.kind === "personalEvent" && entry.interval && entry.title) seen.add(fingerprint(entry.title, entry.interval));
                }
                checked.add(day);
              }
              const key = fingerprint(item.title, period);
              if (seen.has(key)) continue;
              const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, key);
              await api.request("/planner/events", personalEvent, { method: "POST", idempotencyKey: "ics-" + digest,
                body: { title: item.title, interval: period, busy: true } });
              seen.add(key);
              setResult(t(`Добавлено событий: ${++count}`, `Events added: ${count}`));
            }
            if (!count) setResult(t("Новых событий нет", "No new events"));
          }));
      } else if (/\.json$/i.test(asset.name)) {
        const records = parseImport(() => parseTaskFile(content));
        confirm(t(`Импортировать задачи (${records.length})?`, `Import tasks (${records.length})?`), () =>
          void action.run(async () => {
            const existing = await readWorkTasks(api);
            const fingerprint = (title: string, date: string | null | undefined, subject: string | null | undefined) =>
              JSON.stringify([title, date?.slice(0, 10) || "", subject ?? ""]);
            const known = new Map(existing.map((item) => [fingerprint(item.title,
              item.due?.kind === "date" ? item.due.date : item.due?.at, item.subjectLabel), item]));
            let count = 0;
            for (const item of records) {
              const key = fingerprint(item.title, item.date, item.subject);
              let state = known.get(key);
              if (!state) {
                state = { ...await saveWorkTask(api, {
                  title: item.title, description: item.description, category: item.group, subjectLabel: item.subject ?? null,
                  due: item.date ? { kind: "date", date: item.date, timeZone: timeZone() } : null,
                  estimatedMinutes: item.minutes, priority: item.priority, offeringId: null,
                }, null), kind: "personalTask" };
                known.set(key, state);
                setResult(t(`Добавлено задач: ${++count}`, `Tasks added: ${count}`));
              }
              if (item.done && state.status !== "done") {
                await setWorkTaskDone(api, state, true);
                state = { ...state, status: "done" };
                known.set(key, state);
              }
            }
            if (!count) setResult(t("Новых задач нет", "No new tasks"));
          }));
      } else throw new ApiError(400, "import_file");
    } finally { if (file.exists) file.delete(); }
  }

  if (documents) return <Page>
    <Card title={t("Расписание группы", "Group timetable")}>
      <Button primary label={t("Поделиться расписанием · ICS", "Share timetable · ICS")} disabled={!group || action.busy}
        onPress={() => void action.run(() => exportCalendar(true))} />
    </Card>
    <ActionState action={action} />
  </Page>;

  return <Page>
    <Card title={t("Экспорт", "Export")}>
      <Row>
        <Button label={t("Календарь · ICS", "Calendar · ICS")} disabled={action.busy}
          onPress={() => void action.run(() => exportCalendar(false))} />
        {(["json", "csv", "md"] as const).map((format) => <Button key={format}
          label={`${t("Задачи", "Tasks")} · ${format.toUpperCase()}`} disabled={action.busy}
          onPress={() => void action.run(async () => {
            const records = (await readWorkTasks(api)).map(asPortalTask);
            const mime = format === "json" ? "application/json" : format === "csv" ? "text/csv" : "text/markdown";
            await share(`burmalstu-tasks.${format}`, mime, taskFile(records, format));
          })} />)}
      </Row>
    </Card>
    <Card title={t("Импорт", "Import")}>
      <Button primary label={t("Выбрать файл ICS или JSON", "Choose an ICS or JSON file")} disabled={action.busy}
        onPress={() => void action.run(importFile)} />
      {!!result && <Label kind="accent">{result}</Label>}
      <ActionState action={action} />
    </Card>
  </Page>;
}

function parseImport<T>(read: () => T) {
  try { return read(); } catch { throw new ApiError(400, "import_file"); }
}
