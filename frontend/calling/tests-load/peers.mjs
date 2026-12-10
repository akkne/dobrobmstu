import { negotiate } from "./transport.mjs";

const participants = new Map();
const audio = new AudioContext();
const silence = audio.createGain();
silence.gain.value = 0;
silence.connect(audio.destination);
const sourceMarkers = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function listen(actor, track) {
  const stream = new MediaStream([track]);
  const player = document.createElement("audio");
  player.srcObject = stream;
  player.volume = 0.001;
  document.body.append(player);
  void player.play();
  const source = audio.createMediaStreamSource(stream);
  const analyser = audio.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  analyser.connect(silence);
  const fft = new Float32Array(analyser.frequencyBinCount);
  let marking = false;
  actor.monitor = setInterval(() => {
    analyser.getFloatFrequencyData(fft);
    const bin = f => Math.round(f / (audio.sampleRate / analyser.fftSize));
    const base = fft[bin(470)];
    const mark = fft[bin(1500)];
    if (Math.max(base, mark) > -50 && !actor.firstSound) actor.firstSound = Date.now();
    const high = mark > -50 && mark > base + 8;
    if (high && !marking) actor.markers.push(Date.now());
    marking = high;
  }, 50);
}

function publish() {
  const destination = audio.createMediaStreamDestination();
  const oscillator = audio.createOscillator();
  oscillator.frequency.value = 470;
  const gain = audio.createGain();
  gain.gain.value = 0.18;
  oscillator.connect(gain).connect(destination);
  oscillator.start();
  setInterval(() => {
    sourceMarkers.push(Date.now());
    oscillator.frequency.setValueAtTime(1500, audio.currentTime);
    oscillator.frequency.setValueAtTime(470, audio.currentTime + 0.5);
  }, 5000);
  return destination.stream.getAudioTracks()[0];
}

export async function connect({ index, room, bearer, invite }) {
  await audio.resume();
  const actor = { bearer, markers: [], errors: [], firstSound: 0 };
  participants.set(index, actor);
  const request = async (path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + actor.bearer);
    if (actor.admission) headers.set("X-Live-Admission", actor.admission);
    return fetch(path, { ...init, headers, credentials: "omit", redirect: "error" });
  };
  actor.roster = async () => {
    const response = await request(room + "/participants");
    if (!response.ok) throw new Error("Roster " + response.status);
    const snapshot = await response.json();
    return { count: snapshot.count, members: snapshot.items.map(p => [p.userId, p.displayName]) };
  };
  actor.chat = async key => {
    const path = room + "/chat/messages";
    const text = "Local lecture load check";
    const response = index
      ? await request(path + "?limit=1")
      : await request(path + "/" + key, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    if (response.status !== (index ? 200 : 201)) throw new Error("Chat " + response.status);
    const data = await response.json();
    const message = index ? data.items[0] : data;
    if (message?.clientMessageId !== key || message.text !== text || !message.seq) throw new Error("Chat message mismatch");
    return { id: message.id, seq: message.seq };
  };
  const path = room + "/connections/" + crypto.randomUUID();
  actor.started = Date.now();
  if (index > 0) {
    const response = await request(room + "/admissions/" + crypto.randomUUID(), {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: invite }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error("admission " + response.status + " " + data.code);
    actor.admission = data.admissionToken;
  }
  const heartbeat = async () => {
    try {
      for (const endpoint of [room + "/presence", ...(actor.pc ? [path + "/lease"] : [])]) {
        const response = await request(endpoint, { method: "PUT", signal: AbortSignal.timeout(9000) });
        if (!response.ok) throw new Error("heartbeat " + response.status + " " + (await response.json()).code);
      }
    } catch (error) { actor.errors.push(String(error)); }
  };
  actor.timer = setInterval(heartbeat, 13000);
  await negotiate(request, path, AbortSignal.timeout(35000), index ? null : publish(), pc => {
    actor.pc = pc;
    pc.ontrack = event => listen(actor, event.track);
  });
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    if (index ? actor.firstSound : actor.pc.connectionState === "connected") return actor.firstSound - actor.started;
    await sleep(50);
  }
  const inbound = [...(await actor.pc.getStats()).values()].find(s => s.type === "inbound-rtp");
  throw new Error("Audio timeout; peer " + index + ", ICE " + actor.pc.iceConnectionState + ", packets " + inbound?.packetsReceived + ", energy " + inbound?.totalAudioEnergy + ", context " + audio.state);
}

export function chat(index, key) { return participants.get(index).chat(key); }

export function roster(index) { return participants.get(index).roster(); }

export function renew(index, bearer) { participants.get(index).bearer = bearer; }

export async function sample() {
  const rows = [];
  for (const [index, actor] of participants) {
    const stats = await actor.pc.getStats();
    const reports = [...stats.values()];
    const rtp = reports.find(row => row.type === (index ? "inbound-rtp" : "outbound-rtp") && row.kind === "audio");
    const transport = reports.find(row => row.type === "transport");
    const pair = stats.get(transport?.selectedCandidatePairId);
    rows.push({ index, state: actor.pc.connectionState, packets: rtp?.packetsReceived ?? rtp?.packetsSent ?? 0,
      bytes: rtp?.bytesReceived ?? rtp?.bytesSent ?? 0, lost: rtp?.packetsLost ?? 0, energy: rtp?.totalAudioEnergy ?? 0,
      local: stats.get(pair?.localCandidateId)?.candidateType, remote: stats.get(pair?.remoteCandidateId)?.candidateType,
      codec: stats.get(rtp?.codecId)?.mimeType, markers: actor.markers.splice(0), errors: actor.errors.splice(0) });
  }
  return { rows, markers: sourceMarkers.splice(0) };
}
