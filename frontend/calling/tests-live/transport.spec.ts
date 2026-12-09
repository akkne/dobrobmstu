import { expect, test } from "@playwright/test";
import { createHash, randomUUID, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

const certificate = process.env.LIVE_TEST_EDGE_CERT;
if (certificate) {
  const key = new X509Certificate(readFileSync(certificate)).publicKey.export({
    type: "spki",
    format: "der",
  });
  const fingerprint = createHash("sha256").update(key).digest("base64");
  test.use({
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
        "--ignore-certificate-errors-spki-list=" + fingerprint,
      ],
    },
  });
}

test("Opus over direct ICE, TURN UDP and TURN TLS with lease expiry", async ({
  request,
  page,
}) => {
  test.setTimeout(180_000);
  const adminEmail = process.env.LIVE_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.LIVE_TEST_ADMIN_PASSWORD;
  test.skip(
    !adminEmail || !adminPassword,
    "Requires a local SSO administrator",
  );
  const origin = new URL(
    process.env.LIVE_TEST_ORIGIN ?? "https://localhost:8443",
  );
  if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
    throw new Error("Requires local test gateway");
  const api = "/api/v1";
  async function login(email: string, password: string): Promise<string> {
    const response = await request.post(api + "/session", {
      data: { login: email, password },
    });
    expect(response.status()).toBe(200);
    return (await response.json()).accessToken;
  }
  const admin = await login(adminEmail!, adminPassword!);
  const ids: string[] = [];
  const auth = (token: string) => ({ Authorization: "Bearer " + token });
  async function account(role: string): Promise<string> {
    const email = "ice-" + randomUUID() + "@example.test",
      password = randomUUID();
    const res = await request.post(api + "/admin/users", {
      headers: auth(admin),
      data: { role, email, password, displayName: "ICE test" },
    });
    expect(res.status()).toBe(201);
    ids.push((await res.json()).id);
    return login(email, password);
  }
  const room = api + "/live-rooms/" + randomUUID();
  let host = "";
  try {
    host = await account("teacher");
    const student = await account("student");
    expect(
      (
        await request.put(room, {
          headers: auth(host),
          data: { title: "Audio transport acceptance" },
        })
      ).status(),
    ).toBe(201);
    const invite = await (
      await request.get(room + "/invitation", { headers: auth(host) })
    ).json();
    const token = new URLSearchParams(new URL(invite.url).hash.slice(1)).get(
      "invite",
    );
    const join = await request.put(room + "/admissions/" + randomUUID(), {
      headers: auth(student),
      data: { token },
    });
    expect(join.status()).toBe(201);
    const admission: string = (await join.json()).admissionToken;
    await page.goto("/calls");

    for (const mode of ["direct", "udp", "tls"]) {
      await page.reload();
      const result = await page.evaluate(
        async ({ room, host, student, admission, mode }) => {
          const headers = (publish: boolean) =>
            new Headers({
              Authorization: "Bearer " + (publish ? host : student),
              ...(!publish ? { "X-Live-Admission": admission } : {}),
            });
          const peers: RTCPeerConnection[] = [];
          const trace: string[] = [];
          const paths = [
            room + "/connections/" + crypto.randomUUID(),
            room + "/connections/" + crypto.randomUUID(),
          ];
          const heartbeat = setInterval(() => {
            void fetch(room + "/presence", {
              method: "PUT",
              headers: headers(true),
            });
            void fetch(room + "/presence", {
              method: "PUT",
              headers: headers(false),
            });
            void fetch(paths[0] + "/lease", {
              method: "PUT",
              headers: headers(true),
            });
          }, 10000);
          const pause = (delay: number) =>
            new Promise((resolve) => setTimeout(resolve, delay));
          async function waitFor(
            check: () => boolean | Promise<boolean>,
            ms: number,
          ) {
            const until = performance.now() + ms;
            while (!(await check())) {
              if (performance.now() > until)
                throw new Error(
                  "Timed out during " +
                    mode +
                    " transport acceptance: " +
                    trace.join(","),
                );
              await pause(120);
            }
          }
          let player: HTMLAudioElement | undefined;
          async function open(publish: boolean) {
            const path = paths[publish ? 0 : 1],
              h = headers(publish);
            const reservation = await fetch(path, {
              method: "PUT",
              headers: h,
            });
            if (!reservation.ok)
              throw new Error("Reservation " + reservation.status);
            const data = await reservation.json();
            const servers: RTCIceServer[] =
              mode === "direct"
                ? []
                : data.iceServers
                    .filter((s: RTCIceServer) => s.username)
                    .map((s: RTCIceServer) => ({
                      ...s,
                      urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(
                        (url) =>
                          mode === "tls"
                            ? url.startsWith("turns:")
                            : url.endsWith("transport=udp"),
                      ),
                    }));
            const pc = new RTCPeerConnection({
              iceServers: servers,
              iceTransportPolicy: mode === "direct" ? "all" : "relay",
            });
            peers.push(pc);
            trace.push(
              publish ? "publisher" : "subscriber",
              ...servers.map((s) => String(s.urls)),
            );
            pc.onicecandidate = (event) =>
              trace.push(event.candidate?.type ?? "gathered");
            pc.onicecandidateerror = (e) =>
              trace.push(String(e.errorCode) + " at " + e.url);
            pc.oniceconnectionstatechange = () =>
              trace.push(pc.iceConnectionState);
            pc.ontrack = (e) => {
              player = document.createElement("audio");
              player.srcObject = new MediaStream([e.track]);
              void player.play();
            };
            if (publish) {
              const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
              });
              pc.addTransceiver(stream.getAudioTracks()[0], {
                direction: "sendonly",
              });
              await pc.setLocalDescription(await pc.createOffer());
            } else {
              await pc.setRemoteDescription(data.remoteDescription);
              await pc.setLocalDescription(await pc.createAnswer());
            }
            await waitFor(
              () =>
                pc.localDescription?.sdp.includes(
                  mode === "direct" ? " typ host" : " typ relay",
                ) ?? false,
              12000,
            );
            h.set("Content-Type", "application/json");
            const desc = await fetch(path + "/description", {
              method: "PUT",
              headers: h,
              body: JSON.stringify(pc.localDescription),
            });
            if (!desc.ok) throw new Error("Description " + desc.status);
            const answer = await desc.json();
            if (answer.remoteDescription)
              await pc.setRemoteDescription(answer.remoteDescription);
            await waitFor(() => pc.connectionState === "connected", 10000);
            return pc;
          }
          try {
            await open(true);
            const receiver = await open(false);
            const foreign = await fetch(paths[0] + "/lease", {
              method: "PUT",
              headers: headers(false),
            });
            let packets = 0,
              energy = 0,
              candidate = "",
              relay = "";
            async function sample() {
              const stats = await receiver.getStats();
              const rows = [...stats.values()];
              const inbound = rows.find((s) => s.type === "inbound-rtp"),
                transport = rows.find((s) => s.type === "transport");
              const pair = stats.get(transport?.selectedCandidatePairId),
                local = stats.get(pair?.localCandidateId);
              packets = inbound?.packetsReceived ?? 0;
              energy = inbound?.totalAudioEnergy ?? 0;
              candidate = local?.candidateType ?? "";
              relay = local?.relayProtocol ?? "";
              return packets > 5 && energy > 0;
            }
            await waitFor(sample, 12000);
            const metrics = {
              packets,
              energy,
              candidate,
              relay,
              foreign: foreign.status,
              expired: 0,
            };
            if (mode === "tls") {
              await waitFor(async () => {
                const r = await fetch(room + "/participants", {
                  headers: headers(true),
                });
                if (!r.ok) return false;
                const roster = await r.json();
                return roster.items.some(
                  (p: { role: string; audio: string }) =>
                    p.role === "listener" && p.audio === "waiting",
                );
              }, 55000);
              metrics.expired = (
                await fetch(paths[1] + "/lease", {
                  method: "PUT",
                  headers: headers(false),
                })
              ).status;
              await sample();
              const previous = packets;
              await pause(1400);
              await sample();
              if (packets !== previous)
                throw new Error("RTP continued after lease expiry");
            }
            return metrics;
          } finally {
            clearInterval(heartbeat);
            for (const pc of peers) {
              for (const sender of pc.getSenders()) sender.track?.stop();
              pc.close();
            }
            player?.remove();
            for (const i of [1, 0])
              await fetch(paths[i], {
                method: "DELETE",
                headers: headers(i === 0),
              });
          }
        },
        { room, host, student, admission, mode },
      );
      expect(result.foreign).toBe(404);
      if (mode === "direct") expect(result.candidate).not.toBe("relay");
      else {
        expect(result.candidate).toBe("relay");
        expect(result.relay).toBe(mode);
      }
      if (mode === "tls") expect(result.expired).toBe(410);
      console.log(mode, result);
    }
  } finally {
    if (host) await request.put(room + "/end", { headers: auth(host) });
    for (const id of ids)
      await request.delete(api + "/admin/users/" + id, {
        headers: auth(admin),
      });
  }
});
