function siteUrl(value: string) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Portal links require an HTTP(S) URL.");
  return url;
}

export function gatewayOrigin() {
  const url = siteUrl(process.env.PORTAL_API_ORIGIN ?? "http://127.0.0.1:8000");
  if (url.pathname !== "/" || url.search || url.hash)
    throw new Error("PORTAL_API_ORIGIN requires an HTTP(S) origin.");
  return url.origin;
}

export function accountUrl() {
  return siteUrl(process.env.PORTAL_ACCOUNT_URL ?? "http://localhost:3000/login").href;
}
