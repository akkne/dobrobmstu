import { z } from "zod";
import { apiJson, PortalApiError } from "@/lib/api/client";
import { fetchTeachers } from "@/lib/api/portal";
import { DEMO_PEOPLE } from "@/lib/domain/demo-data";
import {
  DirectoryPersonSchema,
  type DirectoryPerson,
  type Language,
  type PersonRole,
} from "@/lib/schemas/portal";

const DirectoryPageSchema = z.object({
  items: z.array(
    DirectoryPersonSchema.extend({
      role: z.enum(["student", "lead", "teacher", "admin"]),
    }),
  ),
});

export type PeopleRoleFilter = "all" | "student" | "lead" | "teacher";

export type PeopleSearchResult =
  | { status: "ready"; items: DirectoryPerson[]; partialError?: boolean }
  | { status: "error"; code: string; requestId?: string };

export async function searchDirectoryUsers(params: {
  query?: string;
  role?: "student" | "lead" | "teacher" | "admin";
  limit?: number;
  lang: Language;
  signal?: AbortSignal;
}): Promise<DirectoryPerson[]> {
  const qs = new URLSearchParams();
  if (params.query?.trim()) qs.set("query", params.query.trim());
  if (params.role) qs.set("role", params.role);
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const response = await apiJson(`/api/v1/users/directory${suffix}`, DirectoryPageSchema, {
    lang: params.lang,
    signal: params.signal,
  });
  return response.items;
}

function matchesPerson(person: DirectoryPerson, needle: string, roleFilter: PeopleRoleFilter): boolean {
  if (roleFilter === "student" && person.role !== "student" && person.role !== "lead") return false;
  if (roleFilter === "lead" && person.role !== "lead") return false;
  if (roleFilter === "teacher" && person.role !== "teacher") return false;
  if (!needle) return true;
  const fields = [
    person.fullName,
    person.displayName ?? "",
    person.groupName ?? "",
    person.leadGroupId ?? "",
    person.department ?? "",
    person.faculty ?? "",
    person.officeRoom ?? "",
    ...(person.disciplines ?? []),
  ];
  return fields.some((field) => field.toLowerCase().includes(needle));
}

function normalizeNameKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function personInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return fullName.trim().slice(0, 2).toUpperCase() || "П";
}

export async function searchCombinedPeople(params: {
  query: string;
  role: PeopleRoleFilter;
  live: boolean;
  lang: Language;
  signal?: AbortSignal;
}): Promise<PeopleSearchResult> {
  const needle = params.query.trim().toLowerCase();
  if (!params.live) {
    const items = DEMO_PEOPLE.filter((person) => matchesPerson(person, needle, params.role));
    return { status: "ready", items };
  }

  if (needle.length === 1) return { status: "ready", items: [] };

  const directoryCalls: Array<Promise<DirectoryPerson[]>> = [];
  if (params.role === "student") {
    directoryCalls.push(
      searchDirectoryUsers({
        query: params.query,
        role: "student",
        limit: 25,
        lang: params.lang,
        signal: params.signal,
      }),
      searchDirectoryUsers({
        query: params.query,
        role: "lead",
        limit: 25,
        lang: params.lang,
        signal: params.signal,
      }),
    );
  } else if (params.role === "lead" || params.role === "teacher") {
    directoryCalls.push(
      searchDirectoryUsers({
        query: params.query,
        role: params.role,
        limit: 25,
        lang: params.lang,
        signal: params.signal,
      }),
    );
  } else {
    directoryCalls.push(
      searchDirectoryUsers({
        query: params.query,
        limit: 30,
        lang: params.lang,
        signal: params.signal,
      }),
    );
  }

  const includeCatalogTeachers = params.role === "all" || params.role === "teacher";
  const [directoryResult, teachersResult] = await Promise.all([
    Promise.allSettled(directoryCalls),
    includeCatalogTeachers
      ? fetchTeachers(params.lang, params.signal).then(
          (items) => ({ ok: true as const, items }),
          (err: unknown) => ({ ok: false as const, err }),
        )
      : Promise.resolve({ ok: true as const, items: [] }),
  ]);

  const ssoItems: DirectoryPerson[] = [];
  let ssoSucceeded = false;
  let firstSsoError: unknown = null;
  for (const res of directoryResult) {
    if (res.status === "fulfilled") {
      ssoSucceeded = true;
      ssoItems.push(...res.value);
    } else if (!firstSsoError) {
      firstSsoError = res.reason;
    }
  }

  const catalogTeachers = teachersResult.ok
    ? teachersResult.items
        .map(
          (t): DirectoryPerson => ({
            id: `catalog:${t.id}`,
            fullName: t.displayName,
            displayName: t.displayName,
            role: "teacher" as PersonRole,
            department: t.department || null,
            officeRoom: t.officeRoomId ?? null,
            disciplines: t.disciplines,
            scheduleTeacherId: t.id,
          }),
        )
        .filter((t) => matchesPerson(t, needle, params.role))
    : [];

  if (!ssoSucceeded && (!includeCatalogTeachers || !teachersResult.ok)) {
    if (firstSsoError instanceof PortalApiError) {
      return { status: "error", code: firstSsoError.code, requestId: firstSsoError.requestId };
    }
    if (!teachersResult.ok && teachersResult.err instanceof PortalApiError) {
      return {
        status: "error",
        code: teachersResult.err.code,
        requestId: teachersResult.err.requestId,
      };
    }
    return { status: "error", code: "unavailable" };
  }

  const merged = new Map<string, DirectoryPerson>();
  for (const person of ssoItems) {
    merged.set(person.id, person);
  }

  for (const teacher of catalogTeachers) {
    const teacherKey = normalizeNameKey(teacher.fullName);
    const existingEntry = Array.from(merged.values()).find(
      (item) => item.role === "teacher" && normalizeNameKey(item.fullName) === teacherKey,
    );
    if (existingEntry) {
      merged.set(existingEntry.id, {
        ...existingEntry,
        department: existingEntry.department ?? teacher.department,
        officeRoom: existingEntry.officeRoom ?? teacher.officeRoom,
        disciplines:
          existingEntry.disciplines && existingEntry.disciplines.length > 0
            ? existingEntry.disciplines
            : teacher.disciplines,
        scheduleTeacherId: existingEntry.scheduleTeacherId ?? teacher.scheduleTeacherId,
      });
    } else {
      merged.set(teacher.id, teacher);
    }
  }

  const items = Array.from(merged.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName, "ru"),
  );
  return {
    status: "ready",
    items,
    partialError: !ssoSucceeded || (includeCatalogTeachers && !teachersResult.ok),
  };
}
