import { expect, test } from "bun:test";
import { FpsInterp, FpsPredictor } from "../src/client/fps/predict";
import { nextInput, type Feed } from "../src/server/room";
import { DT } from "../src/shared/content";
import { encodeFpsBody, encodeFpsShared, quantizeFps, type FpsSnap } from "../src/shared/fps/protocol";
import { addPlayer, createFps, idleFps, stepFps, strike, stuck, type FpsInput } from "../src/shared/fps/sim";
import { CLUSTER } from "../src/shared/fps/content";

/** Cliente e servidor reais ligados por uma rede com atraso, em 60 ticks por segundo. */
function link(rtt: number, seconds: number, think: (o: { t: number; p: FpsPredictor; i: FpsInterp }) => Partial<FpsInput>, foe: (t: number) => { x: number; y: number; z: number } | null, jitter = 0) {
  let noise = 7, upAt = 0, downAt = 0;
  const wobble = () => { noise = (noise * 16807) % 2147483647; return (noise / 2147483647) * jitter; };
  const guessed = new Set<number>(), real = new Set<number>();
  const s = createFps({ seed: 3, duration: 1e6, goal: 1e6 }), me = addPlayer(s, 1), other = addPlayer(s, 2);
  Object.assign(me, { x: -8, y: 0, z: 16.5, weapon: 2, rounds: 1e6, protT: 0 });
  const p = new FpsPredictor(), i = new FpsInterp(), feed: Feed<FpsInput> = { queue: [], last: idleFps(), ack: 0 };
  const up: { at: number; m: FpsInput[] }[] = [], down: { at: number; m: FpsSnap }[] = [];
  const half = rtt / 2;
  let seq = 0, pair: FpsInput[] = [], shots = 0, hits = 0, worst = 0;
  for (let k = 0; k < seconds * 60; k++) {
    const t = k * DT;
    while (up.length && up[0].at <= t) feed.queue.push(...up.shift()!.m);
    const at = foe(t);
    if (at) Object.assign(other, at, { hp: 100, alive: true, protT: 0, vx: 0, vy: 0, vz: 0, ground: true });
    stepFps(s, new Map([[1, nextInput(feed)]]));
    for (const e of s.events) { if (e.k === "shot") shots++; if (e.k === "hit") { hits++; real.add(me.shotN); } }
    me.rounds = 6;
    s.events = [];
    if (k % 2 === 0) down.push({ at: (downAt = Math.max(downAt, t + half + wobble())), m: JSON.parse(JSON.stringify({ ...encodeFpsShared(s), a: feed.ack, me: encodeFpsBody(me), w: 0 })) });
    while (down.length && down[0].at <= t) { const m = down.shift()!.m; i.add(m, t); p.reconcile(m); if (t > 1) worst = Math.max(worst, p.correction); }
    if (!p.body) continue;
    const input = quantizeFps({ ...idleFps(), weapon: 2, ...think({ t, p, i }), seq: ++seq, view: i.tick(t) });
    if (p.push(input)?.shot) {
      const b = p.body, foes = i.sample(t)!.players.filter((x) => x.id === 2);
      if (strike(CLUSTER, { id: 1, n: b.shotN, w: b.weapon, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch }, b.level, foes).size) guessed.add(b.shotN);
    }
    pair.push(input);
    if (pair.length === 2) { up.push({ at: (upAt = Math.max(upAt, t + half + wobble())), m: pair }); pair = []; }
  }
  return { shots, hits, worst, wrong: [...guessed].filter((n) => !real.has(n)).length / Math.max(1, guessed.size), guessed: guessed.size };
}

test("rede de Brasil a EUA, com oscilação: mirar certo acerta, e o acerto mostrado na hora é o que o servidor confirma", () => {
  for (const [rtt, jitter, min] of [[0, 0, 0.99], [0.12, 0.02, 0.97], [0.12, 0.05, 0.97], [0.15, 0.03, 0.97], [0.18, 0.04, 0.97], [0.22, 0.04, 0.9], [0.6, 0, 0]]) {
    const r = link(rtt, 40, ({ t, p, i }) => {
      const foe = i.sample(t)?.players.find((x) => x.id === 2), b = p.body!;
      return foe ? { yaw: Math.atan2(foe.z - b.z, foe.x - b.x), pitch: Math.atan2(foe.y + 1 - b.y - 1.56, foe.x - b.x), fire: true } : {};
    }, (t) => ({ x: 4, y: 0, z: 16.5 + Math.sin(t * 3.4) * 2.4 }), jitter);
    const rate = r.hits / r.shots;
    console.log(`rede ${rtt * 1000} ms + ${jitter * 1000}: acertos ${(rate * 100).toFixed(0)}%, mostrados na hora ${r.guessed}, sem confirmação ${(r.wrong * 100).toFixed(0)}%`);
    expect(r.shots).toBeGreaterThan(30);
    if (min) { expect(rate).toBeGreaterThanOrEqual(min); expect(r.guessed).toBeGreaterThan(30); expect(r.wrong).toBeLessThan(0.1); }
    else expect(rate).toBeLessThan(0.6); // o servidor não volta além de 400 ms
  }
});

test("com 200 ms de rede, andar, pular, dar dash e usar bases não gera correções", () => {
  let yaw = 0;
  const r = link(0.2, 40, ({ t, p }) => {
    if (Math.floor(t * 60) % 45 === 0) yaw = Math.sin(t * 7.3) * 3;
    expect(stuck(CLUSTER, p.body!)).toBe(false);
    return { yaw, mf: 1, ms: Math.sin(t), jump: Math.floor(t * 60) % 50 < 2, dash: Math.floor(t * 60) % 170 === 0, fire: Math.floor(t) % 3 === 0 };
  }, () => null);
  console.log("maior correção (m):", r.worst);
  expect(r.worst).toBeLessThan(0.02);
});
