const portalPages = new Set([
  "/", "/admin", "/ai", "/calendar", "/lead", "/messages", "/notes",
  "/planner", "/profile", "/requests", "/rooms", "/schedule", "/search",
  "/settings", "/settings/integrations", "/study", "/tickets", "/university",
]);
const detailPage = /^\/(?:lesson|room)\/[^/]+$/;
const callInvitation = /^\/live\/join\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function openAuth(mode: "signin" | "register" | "recovery" = "signin"): void {
  const { pathname, search, hash } = location;
  const state = new URLSearchParams({ returnTo: pathname + search + hash });
  location.assign(new URL(`${location.origin}/auth?mode=${mode}#${state}`));
}

export function openAuthAfterSignOut(lang?: "ru" | "en"): void {
  const url = new URL(`${location.origin}/auth`);
  if (lang) url.searchParams.set("lang", lang);
  location.assign(url);
}

export function authDestination(origin: string, hash: string): string {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("returnTo")) {
    return new URL("/calendar", origin).href;
  }

  const target = params.get("returnTo");
  if (!target?.startsWith("/") || !URL.canParse(target, origin)) return "/";

  const url = new URL(target, origin);
  if (url.origin !== origin || url.username || url.password) return "/";

  const path = url.pathname.endsWith("/") && url.pathname !== "/" ? url.pathname.slice(0, -1) : url.pathname;
  if (
    portalPages.has(path) || detailPage.test(path) ||
    path === "/calls" || path === "/notifications" || callInvitation.test(path)
  ) {
    return url.href;
  }
  return "/";
}
