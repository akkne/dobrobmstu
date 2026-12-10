import { useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ApiError } from "../api/client";
import { asPortalTask, readWorkTasks, saveWorkTask, setWorkTaskDone, timeZone } from "../api/workload";
import { block, event, items, query, retakes } from "../api/contracts";
import { ASSIGNMENT_DOCX_BASE64, buildStudentGuidePdf } from "../bundledDocuments";
import { addDays, clock, today, weekStart } from "../dates";
import { asEvent, calendarFile, parseCalendarIcsImport, parseTaskFile, taskFile } from "../exchange";
import { loadSchedule } from "../schedule";
import { useAction, usePortal, useSettings } from "../state";
import { ActionState, Button, Card, Label, Page, Row, useConfirm } from "../ui";

async function share(name: string, type: string, value: string, encoding: "utf8" | "base64" = "utf8") {
  if (!(await Sharing.isAvailableAsync())) throw new ApiError(0, "sharing_unavailable");
  const file = new File(Paths.cache, name);
  try {
    await file.write(value, { encoding });
    await Sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    if (file.exists) file.delete();
  }
}

export function Exchange({ documents = false }: { documents?: boolean }) {
  const { api, t } = useSettings();
  const { group } = usePortal();
  const [result, setResult] = useState("");
  const action = useAction();
  const confirm = useConfirm();
  async function exportCalendar(scheduleOnly: boolean) {
    const start = weekStart(today());
    const end = addDays(start, 7);
    const lessons = group ? await loadSchedule(api, group, start, end) : [];
    const entries = lessons.filter((item) => item.status !== "cancelled").map(asEvent);
    if (!scheduleOnly) {
      const [personal, blocks, retakeSlots] = await Promise.all([
        api.request(query("/planner/events", { groupId: group ?? undefined }), items(event)),
        api.request("/planner/study-blocks", items(block)),
        group ? api.request(query("/retakes", { groupId: group }), retakes) : Promise.resolve({ slots: [] }),
      ]);
      entries.push(...personal.items, ...retakeSlots.slots.filter((item) => item.request?.status === "approved"),
        ...blocks.items.map((item) => ({
          id: item.id, title: item.taskTitle, day: item.day, start: clock(item.startMinute), end: clock(item.endMinute),
        })));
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
            const existing = await api.request("/planner/events", items(event));
            const fingerprint = (item: { title: string; day: string; start: string; end: string }) =>
              JSON.stringify([item.title, item.day, item.start, item.end]);
            const seen = new Set(existing.items.map(fingerprint));
            let count = 0;
            for (const item of records) {
              const key = fingerprint(item);
              if (seen.has(key)) continue;
              await api.request("/planner/events", event, { method: "POST", body: {
                title: item.title, day: item.day, start: item.start, end: item.end, kind: "personal",
              } });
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
    <Card title={t("Памятка студента", "Student guide")}>
      <Label kind="muted">{t("Памятка из деморежима ЛКС, на английском языке.", "An English-language guide from the web portal demo.")}</Label>
      <Button label={t("Поделиться памяткой · PDF", "Share guide · PDF")} disabled={action.busy}
        onPress={() => void action.run(() => share("burmalstu-student-guide.pdf", "application/pdf", buildStudentGuidePdf()))} />
    </Card>
    <Card title={t("Пример задания к семинару", "Sample seminar assignment")}>
      <Label kind="muted">{t("Демонстрационное задание из ЛКС.", "An example assignment from the web portal demo.")}</Label>
      <Button label={t("Поделиться примером · DOCX", "Share sample · DOCX")} disabled={action.busy}
        onPress={() => void action.run(() => share("burmalstu-seminar-sample.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ASSIGNMENT_DOCX_BASE64, "base64"))} />
    </Card>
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
