import { cookies } from "next/headers";

export async function preferences() {
  const values = await cookies();
  return {
    locale: values.get("portal_language")?.value === "en" ? "en" as const : "ru" as const,
    theme: values.get("portal_theme")?.value === "dark" ? "dark" as const : "light" as const,
  };
}
