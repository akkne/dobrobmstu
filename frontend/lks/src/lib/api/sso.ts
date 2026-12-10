import { z } from "zod";
import { apiJson, apiVoid, clearStoredTokens, saveStoredTokens } from "@/lib/api/client";
import {
  SessionResponseSchema,
  SsoUserSchema,
  type Language,
  type SsoRole,
  type SsoUser,
} from "@/lib/schemas/portal";

const AdminUsersPageSchema = z.object({
  items: z.array(SsoUserSchema),
  nextCursor: z.string().nullable().optional(),
});

const telegramLinkPath = "/api/v1/users/me/telegram-link";
const TelegramStatusSchema = z.object({ linked: z.boolean() });
const TelegramLinkSchema = z.object({
  url: z.string().regex(/^https:\/\/t\.me\/[A-Za-z0-9_]{3,32}\?start=[A-Za-z0-9_-]{1,64}$/),
});

export async function fetchTelegramLinkStatus(
  lang: Language,
  signal: AbortSignal,
): Promise<boolean> {
  const { linked } = await apiJson(telegramLinkPath, TelegramStatusSchema, { lang, signal });
  return linked;
}

export async function issueTelegramLink(lang: Language, signal: AbortSignal): Promise<string> {
  const { url } = await apiJson(telegramLinkPath, TelegramLinkSchema, {
    method: "POST",
    lang,
    signal,
  });
  return url;
}

export async function loginSso(
  login: string,
  password: string,
  lang: Language,
): Promise<SsoUser> {
  const res = await apiJson("/api/v1/session", SessionResponseSchema, {
    method: "POST",
    body: { login, password },
    lang,
  });
  saveStoredTokens({
    access: typeof window !== "undefined" && window.location.protocol === "http:" ? res.accessToken : null,
    refresh: res.refreshToken,
  });
  return res.user;
}

type RegistrationProfile =
  | { role: "student"; studentProfile: StudentProfileDraft }
  | { role: "teacher"; displayName: string };

export async function registerSso(
  email: string,
  password: string,
  profile: RegistrationProfile,
  lang: Language,
): Promise<SsoUser> {
  return apiJson("/api/v1/users", SsoUserSchema, {
    method: "POST",
    body: { email, password, ...profile },
    lang,
  });
}

export async function fetchCurrentSsoUser(
  lang: Language,
  signal?: AbortSignal,
): Promise<SsoUser> {
  return apiJson("/api/v1/users/me", SsoUserSchema, { lang, signal });
}

export async function updateDisplayNameSso(displayName: string, lang: Language): Promise<SsoUser> {
  return apiJson("/api/v1/users/me", SsoUserSchema, {
    method: "PATCH",
    body: { displayName },
    lang,
  });
}

export async function changePasswordSso(
  currentPassword: string,
  newPassword: string,
  lang: Language,
): Promise<void> {
  await apiVoid("/api/v1/password/change", {
    method: "POST",
    body: { currentPassword, newPassword },
    lang,
  });
  clearStoredTokens();
}

const TelegramPasswordResetSchema = z.object({
  url: z.string().regex(/^https:\/\/t\.me\/[A-Za-z0-9_]{3,32}\?start=reset_password$/).nullable(),
});

export async function fetchTelegramPasswordResetUrl(lang: Language, signal: AbortSignal): Promise<string | null> {
  const { url } = await apiJson("/api/v1/password/telegram", TelegramPasswordResetSchema, { lang, signal });
  return url;
}

export async function resetPasswordSso(token: string, newPassword: string, lang: Language, signal: AbortSignal): Promise<void> {
  await apiVoid("/api/v1/password/reset", {
    method: "POST",
    body: { token, newPassword },
    lang,
    signal,
  });
  if (!signal.aborted) clearStoredTokens();
}

export async function confirmEmailSso(token: string, lang: Language): Promise<void> {
  await apiVoid("/api/v1/email/confirm", { method: "POST", body: { token }, lang });
}

export async function resendVerificationSso(email: string, lang: Language): Promise<void> {
  await apiVoid("/api/v1/email/resend", {
    method: "POST",
    body: { email },
    lang,
  });
}

export async function logoutSso(lang: Language): Promise<void> {
  try {
    await apiVoid("/api/v1/session", { method: "DELETE", lang });
  } finally {
    clearStoredTokens();
  }
}

export async function logoutAllSso(lang: Language): Promise<void> {
  try {
    await apiVoid("/api/v1/sessions", { method: "DELETE", lang });
  } finally {
    clearStoredTokens();
  }
}

export async function listAdminUsers(lang: Language): Promise<SsoUser[]> {
  const page = await apiJson("/api/v1/admin/users?limit=100", AdminUsersPageSchema, { lang });
  return page.items;
}

export async function createAdminUser(
  input: { email: string; displayName: string; password: string; role: SsoRole; leadGroupId?: string },
  lang: Language,
): Promise<SsoUser> {
  return apiJson("/api/v1/admin/users", SsoUserSchema, {
    method: "POST",
    body: input,
    lang,
  });
}

export async function updateAdminUserAccess(
  userId: string,
  patch: { role?: SsoRole; disabled?: boolean; leadGroupId?: string },
  lang: Language,
): Promise<SsoUser> {
  return apiJson(`/api/v1/admin/users/${encodeURIComponent(userId)}`, SsoUserSchema, {
    method: "PATCH",
    body: patch,
    lang,
  });
}


const ProfileDetailsSchema = z.object({ contactEmail: z.string().nullable(), avatar: z.string().nullable() });

export function fetchProfileDetails(lang: Language, signal?: AbortSignal) {
  return apiJson("/api/v1/users/me/details", ProfileDetailsSchema, { lang, signal });
}

export function updateProfileDetails(contactEmail: string, avatar: string, lang: Language) {
  return apiJson("/api/v1/users/me/details", ProfileDetailsSchema, {
    lang, method: "PATCH", body: { contactEmail, avatar },
  });
}

export const studyModes = ["fullTime", "partTime", "correspondence"] as const;
const StudentProfileSchema = z.object({
  fullName: z.string(),
  groupId: z.string(),
  groupName: z.string(),
  studentIdNumber: z.string(),
  studyMode: z.enum(studyModes),
});
const StudentProfileEnvelope = z.object({ studentProfile: StudentProfileSchema.nullable() });
const studentProfilePath = "/api/v1/users/me/student-profile";

export type StudentProfile = z.infer<typeof StudentProfileSchema>;
export type StudentProfileDraft = Pick<StudentProfile, "fullName" | "studentIdNumber"> & {
  group: string;
  studyMode: StudentProfile["studyMode"] | "";
};

export async function fetchStudentProfile(lang: Language, signal: AbortSignal): Promise<StudentProfile | null> {
  const { studentProfile } = await apiJson(studentProfilePath, StudentProfileEnvelope, { lang, signal });
  return studentProfile;
}

export function updateStudentProfile(
  draft: StudentProfileDraft, lang: Language, signal: AbortSignal,
): Promise<StudentProfile> {
  return apiJson(studentProfilePath, StudentProfileSchema, {
    method: "PATCH", body: draft, lang, signal,
  });
}
