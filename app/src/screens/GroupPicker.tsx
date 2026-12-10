import { useState } from "react";
import { z } from "zod";
import type { Gateway } from "../api/client";
import { group, items } from "../api/contracts";
import { useResource, useSettings } from "../state";
import { Button, Data } from "../ui";

type Group = z.infer<typeof group>;
const catalog = z.object({ groups: z.array(group) });

async function loadGroups(api: Gateway, restricted: boolean, selected?: string): Promise<Group[]> {
  const request = api.request("/study-groups", catalog, { public: true });
  if (!restricted) return (await request).groups;
  const [hierarchy, available] = await Promise.all([
    request.catch(() => undefined),
    api.request("/groups?limit=2000", z.union([z.array(group), items(group).transform((r) => r.items)])),
  ]);
  const byName = new Map(hierarchy?.groups.map((g) => [g.name, g]));
  const own = selected && hierarchy?.groups.find(g => g.id === selected);
  const groups = own && !available.some(g => g.id === own.id) ? [...available, own] : available;
  return groups.map((g) => {
    const entry = byName.get(g.name);
    return { ...g, faculty: entry?.faculty, department: entry?.department };
  });
}

type Props = { value: string; disabled: boolean; onChange: (id: string) => void };

export function GroupPicker({ restricted = false, ...props }: Props & { restricted?: boolean }) {
  const { t, api } = useSettings();
  const resource = useResource(() => loadGroups(api, restricted, props.value), restricted ? "restricted:" + props.value : "public");
  return <Data resource={resource} empty={t("Нет доступных групп", "No groups available")}>
    {(groups) => <GroupFields groups={groups} {...props} />}
  </Data>;
}

function GroupFields({ groups, value, disabled, onChange }: Props & { groups: Group[] }) {
  const { t } = useSettings();
  const [open, setOpen] = useState<"faculty" | "department" | "group" | null>(null);
  const [branch, setBranch] = useState<{ faculty: string; department: string } | null>(null);
  const unknown = t("Не указано", "Unspecified");
  const selected = groups.find((g) => g.id === value);
  const faculty = branch?.faculty ?? (selected ? selected.faculty ?? "?" : "");
  const department = branch?.department ?? (selected ? selected.department ?? "?" : "");
  const inFaculty = groups.filter((g) => (g.faculty ?? "?") === faculty);
  const choices = inFaculty.filter((g) => (g.department ?? "?") === department);
  const display = (s?: string) => s === "?" ? unknown : s || t("Выберите…", "Select…");
  const keys = (values: (string | null | undefined)[]) => [...new Set(values.map((s) => s ?? "?"))]
    .sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
  return <>
    <Button label={t("Факультет", "Faculty") + " · " + display(faculty)} disabled={disabled}
      onPress={() => setOpen(open === "faculty" ? null : "faculty")} />
    {open === "faculty" && keys(groups.map((g) => g.faculty)).map((key) =>
      <Button key={key} label={display(key)} role="radio" selected={faculty === key} disabled={disabled}
        onPress={() => { setBranch({ faculty: key, department: "" }); onChange(""); setOpen("department"); }} />)}
    <Button label={t("Кафедра", "Department") + " · " + display(department)} disabled={disabled || !faculty}
      onPress={() => setOpen(open === "department" ? null : "department")} />
    {open === "department" && keys(inFaculty.map((g) => g.department)).map((key) =>
      <Button key={key} label={display(key)} role="radio" selected={department === key} disabled={disabled}
        onPress={() => { setBranch({ faculty, department: key }); onChange(""); setOpen("group"); }} />)}
    <Button label={t("Учебная группа", "Study group") + " · " + display(branch ? "" : selected?.name)}
      disabled={disabled || !department} onPress={() => setOpen(open === "group" ? null : "group")} />
    {open === "group" && choices.map((g) => <Button key={g.id} label={g.name} role="radio"
      selected={value === g.id} disabled={disabled}
      onPress={() => { setOpen(null); setBranch(null); onChange(g.id); }} />)}
  </>;
}
