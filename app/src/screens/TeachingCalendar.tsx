import { useState } from "react";
import { z } from "zod";
import { campusDateTime, publishedMaterials } from "../api/calendar";
import { items, query, segment } from "../api/contracts";
import { dateShort, portalTime } from "../dates";
import { useAction, useResource, useSettings } from "../state";
import { ActionState, Button, Card, Data, Entry, Field } from "../ui";

const materials = publishedMaterials.extend({ revision: z.number().int().nonnegative() });
const lesson = z.object({
  id: z.string(), title: z.string(), startsAt: z.string(), endsAt: z.string(),
  room: z.string().nullable(), groups: z.array(z.object({ name: z.string() })), materials,
});

export function TeachingCalendar({ start, end }: { start: string; end: string }) {
  const { api, t, lang } = useSettings();
  const [selected, setSelected] = useState<string>();
  const resource = useResource(() => api.request(query("/planner/teaching/calendar", {
    from: portalTime(start), to: portalTime(end),
  }), items(lesson)).then(r => r.items), [lang, start, end].join(":"));
  return <Card title={t("Мои занятия", "My teaching timetable")}><Data resource={resource}>{list => list.map(item => {
    const from = campusDateTime(item.startsAt);
    return <Card key={item.id}>
      <Entry title={item.title} detail={[dateShort(from.day, lang), from.time + "–" + campusDateTime(item.endsAt).time,
        item.room, ...item.groups.map(g => g.name)].filter(Boolean).join(" · ")}
        onPress={() => setSelected(selected === item.id ? undefined : item.id)} />
      {selected === item.id && <MaterialsEditor key={item.materials.revision} lesson={item} saved={() => {
        setSelected(undefined); resource.retry();
      }} />}
    </Card>;
  })}</Data></Card>;
}

function MaterialsEditor({ lesson: item, saved }: { lesson: z.infer<typeof lesson>; saved: () => void }) {
  const { api, t } = useSettings();
  const action = useAction();
  const [topic, setTopic] = useState(item.materials.topic ?? "");
  const [description, setDescription] = useState(item.materials.description ?? "");
  const [homework, setHomework] = useState(item.materials.homework ?? "");
  return <>
    <Field label={t("Тема занятия", "Class topic")} value={topic} onChangeText={setTopic} maxLength={200} />
    <Field label={t("Материалы", "Materials")} multiline value={description} onChangeText={setDescription} maxLength={4000} />
    <Field label={t("Домашнее задание", "Homework")} multiline value={homework} onChangeText={setHomework} maxLength={4000} />
    <ActionState action={action} />
    <Button primary label={t("Сохранить материалы", "Save materials")} disabled={action.busy} onPress={() => void action.run(async () => {
      await api.request(`/planner/teaching/lessons/${segment(item.id)}/materials`, materials, { method: "PUT",
        body: { revision: item.materials.revision, topic: topic.trim() || null, description: description.trim() || null, homework: homework.trim() || null } });
      saved();
    })} />
  </>;
}
