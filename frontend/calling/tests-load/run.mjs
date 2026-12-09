import { chromium, request as playwrightRequest } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import ts from "typescript";

const listeners = Number(process.env.LIVE_LOAD_LISTENERS ?? 100);
const seconds = Number(process.env.LIVE_LOAD_SECONDS ?? 1800);
if (!Number.isInteger(listeners) || listeners < 1 || listeners > 100 || !Number.isInteger(seconds) || seconds < 10)
  throw new Error("Set LIVE_LOAD_LISTENERS to 1..100 and LIVE_LOAD_SECONDS to at least 10.");
const origin = new URL(process.env.LIVE_LOAD_ORIGIN ?? "https://localhost:8443");
if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) throw new Error("This test requires a loopback gateway.");
const secret = process.env.LIVE_TEST_ADMIN_PASSWORD;
const email = process.env.LIVE_TEST_ADMIN_EMAIL;
if (!email || !secret) throw new Error("Load LIVE_TEST_ADMIN_EMAIL and LIVE_TEST_ADMIN_PASSWORD.");
const api = await playwrightRequest.newContext({ baseURL: origin.origin, ignoreHTTPSErrors: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const url = "/api/v1";
const accounts = [];
const room = url + "/live-rooms/" + randomUUID();
const actorPages = new Map();
let browser, admin, host, createdRoom = false;
const report = { listeners, targetSeconds: seconds, origin: origin.origin, startedAt: new Date().toISOString(),
  firstSoundMs: [], samples: [], overflow: null, targetReached: false };
const resultFile = process.env.LIVE_LOAD_RESULT ?? "test-results-load/live-load.json";

async function call(method, path, token, body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await api.fetch(path, { method, data: body, headers: token ? { Authorization: "Bearer " + token } : {} });
    let data;
    try { data = await response.json(); } catch { data = null; }
    const status = response.status();
    await response.dispose();
    if (status === 429 && attempt < 3) { await pause(61000); continue; }
    return { status, data };
  }
}
async function need(method, path, token, body) {
  const { status, data } = await call(method, path, token, body);
  if (status < 200 || status >= 300) throw new Error(method + " " + path.split("/").slice(0, 4).join("/") + " " + status + " " + data?.code);
  return data;
}
const login = (login, password) => need("POST", url + "/session", null, { login, password });
async function provision(role, index) {
  const email = "lecture-load-" + randomUUID() + "@example.test";
  const password = randomUUID();
  const profile = await need("POST", url + "/admin/users", admin.accessToken, { email, password, displayName: "Load " + index, role });
  const actor = { id: profile.id, index };
  accounts.push(actor);
  Object.assign(actor, await login(email, password));
  return actor;
}

const p95 = values => values.length ? [...values].sort((a,b) => a-b)[Math.ceil(values.length * 0.95) - 1] : null;
const transport = ts.transpileModule(await readFile(new URL("../src/media/transport.ts", import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const peers = await readFile(new URL("./peers.mjs", import.meta.url), "utf8");
await mkdir(dirname(resultFile), { recursive: true });

try {
  admin = await login(email, secret);
  host = await provision("teacher", 0);
  const students = [];
  for (let i = 1; i <= listeners + (listeners === 100 ? 1 : 0); i++) {
    students.push(await provision("student", i));
    if (i % 20 === 0) console.log("Provisioned", i);
    // Keep login and renewal below the SSO public 60-per-minute limit.
    if (listeners > 10) await pause(1250);
  }
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.route(origin.origin + "/load/**", route => {
    const path = new URL(route.request().url()).pathname;
    return path.endsWith("transport.mjs") ? route.fulfill({ contentType: "text/javascript", body: transport })
      : path.endsWith("peers.mjs") ? route.fulfill({ contentType: "text/javascript", body: peers })
      : route.fulfill({ contentType: "text/html", body: '<!doctype html><script type="module">import * as p from "./peers.mjs"; window.peers = p;</script>' });
  });
  const pages = [];
  for (let i = 0; i <= Math.ceil(listeners / 10); i++) {
    const page = await context.newPage();
    await page.goto(origin.origin + "/load/index.html");
    await page.waitForFunction(() => !!window.peers);
    pages.push(page);
  }
  await need("PUT", room, host.accessToken, { title: "Local RTP load verification" });
  createdRoom = true;
  const invite = new URL((await need("GET", room + "/invitation", host.accessToken)).url).hash.slice("#invite=".length);
  async function connect(actor) {
    const page = pages[actor.index ? Math.ceil(actor.index / 10) : 0];
    actorPages.set(actor.index, page);
    const ms = await page.evaluate(args => window.peers.connect(args),
      { index: actor.index, bearer: actor.accessToken, room, invite });
    if (actor.index) report.firstSoundMs.push(ms);
  }
  await connect(host);
  for (let i = 0; i < listeners; i += 4) {
    await Promise.all(students.slice(i, Math.min(i + 4, listeners)).map(connect));
    console.log("Connected", Math.min(i + 4, listeners), "/", listeners);
  }
  if (listeners === 100) {
    const extra = await call("PUT", room + "/admissions/" + randomUUID(), students[100].accessToken, { token: invite });
    report.overflow = { status: extra.status, code: extra.data?.code };
    if (extra.status !== 409 || extra.data?.code !== "room_full") throw new Error("Overflow admission mismatch");
  }
  const [hostRoster, listenerRoster] = await Promise.all([0,1].map(i =>
    actorPages.get(i).evaluate(index => window.peers.roster(index), i)));
  report.roster = hostRoster.count;
  report.listenerRoster = listenerRoster.count;
  report.rostersMatch = JSON.stringify(hostRoster) === JSON.stringify(listenerRoster);
  if (!report.rostersMatch || hostRoster.count !== listeners + 1 || new Set(hostRoster.members.map(([id]) => id)).size !== listeners + 1)
    throw new Error("Incomplete or inconsistent roster");
  if (process.env.LIVE_LOAD_CHAT_PROBE === "1") {
    const key = randomUUID();
    const sent = await actorPages.get(0).evaluate(key => window.peers.chat(0, key), key);
    const seen = await actorPages.get(1).evaluate(key => window.peers.chat(1, key), key);
    report.chatVerified = Boolean(sent.id && seen.id === sent.id && seen.seq === sent.seq);
    if (!report.chatVerified) throw new Error("Chat read did not confirm the stored message");
  }
  const source = [];
  const detections = new Map();
  const previous = new Map();
  const start = Date.now();
  for (;;) {
    for (const actor of [admin, ...accounts]) {
      if (Date.parse(actor.accessExpiresAt) - Date.now() < 85000) {
        Object.assign(actor, await need("POST", url + "/session/refresh", null, { refreshToken: actor.refreshToken }));
        const page = actorPages.get(actor.index);
        if (page) await page.evaluate(([i,t]) => window.peers.renew(i,t), [actor.index, actor.accessToken]);
      }
    }
    const groups = await Promise.all(pages.map(page => page.evaluate(() => window.peers.sample())));
    const rows = groups.flatMap(group => group.rows);
    source.push(...groups.flatMap(group => group.markers));
    const receivers = rows.filter(row => row.index > 0);
    for (const row of receivers) {
      if (!detections.has(row.index)) detections.set(row.index, []);
      detections.get(row.index).push(...row.markers);
    }
    const stalled = receivers.filter(r => previous.has(r.index) && (!r.energy || r.energy <= previous.get(r.index).energy || r.packets <= previous.get(r.index).packets)).length;
    const total = field => receivers.reduce((sum,row) => sum + row[field], 0);
    const sample = { elapsedMs: Date.now() - start, connected: receivers.filter(r => r.state === "connected").length,
      stalled, opus: receivers.filter(r => r.codec?.toLowerCase() === "audio/opus").length,
      relay: receivers.filter(r => r.local === "relay" || r.remote === "relay").length,
      packets: total("packets"), bytes: total("bytes"), lost: total("lost"), publisherBytes: rows.find(r => !r.index)?.bytes,
      heartbeatErrors: rows.reduce((n,r) => n + r.errors.length, 0) };
    report.samples.push(sample);
    for (const row of receivers) previous.set(row.index, row);
    console.log(JSON.stringify(sample));
    if (sample.connected !== listeners || sample.stalled || sample.opus !== listeners || sample.heartbeatErrors)
      throw new Error("Disconnected, stalled, non-Opus peer or failed heartbeat");
    if (Date.now() - start >= seconds * 1000) break;
    await pause(Math.min(15000, Math.max(1000, seconds * 1000 - (Date.now() - start))));
  }
  const delays = [];
  const validMarkers = source.filter(t => t >= start && t <= Date.now() - 1500);
  for (const t of validMarkers) for (const times of detections.values()) {
    const received = times.find(at => at >= t && at < t + 4500);
    if (received) delays.push(received - t);
  }
  report.markers = { observed: delays.length, expected: validMarkers.length * listeners, p95Ms: p95(delays) };
  report.firstSoundP95Ms = p95(report.firstSoundMs);
  report.targetReached = true;
} catch (error) {
  report.failure = error.message.replace(/https?:\/\/[^ ]+/g, "[endpoint]");
  process.exitCode = 1;
} finally {
  const cleanup = { accountsCreated: accounts.length, accountsDeleted: 0, roomEnded: !createdRoom };
  try {
    if (createdRoom) await need("PUT", room + "/end", host.accessToken);
  } catch { cleanup.roomEnded = false; }
  await browser?.close();
  if (createdRoom) {
    for (let i = 0; i < 30; i++) {
      const current = await call("GET", room, host.accessToken).catch(() => null);
      if (current?.data?.state === "ended") { cleanup.roomEnded = true; break; }
      await pause(2000);
    }
  }
  if (admin) {
    try {
      if (Date.parse(admin.accessExpiresAt) < Date.now() + 30000) admin = await login(email, secret);
      for (const account of accounts) {
        const removal = await call("DELETE", url + "/admin/users/" + account.id, admin.accessToken).catch(() => null);
        if (removal?.status === 204) cleanup.accountsDeleted++;
      }
    } catch { /* Report the observed cleanup count below. */ }
  }
  report.cleanup = cleanup;
  if (!cleanup.roomEnded || cleanup.accountsCreated !== cleanup.accountsDeleted) {
    report.failure ??= "Incomplete test fixture cleanup";
    process.exitCode = 1;
  }
  await api.dispose();
  report.finishedAt = new Date().toISOString();
  await writeFile(resultFile, JSON.stringify(report, null, 2));
  console.log("Result", resultFile, report.failure ?? "completed");
}
