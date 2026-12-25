import { expect, test } from "bun:test";
import { FpsInterp, FpsPredictor, Trigger } from "../src/client/fps/predict";
import { drain } from "../src/server/fps";
import type { Feed } from "../src/server/room";
import { DT } from "../src/shared/content";
import { encodeFpsBody, encodeFpsShared, quantizeFps, type FpsSnap } from "../src/shared/fps/protocol";
import { addPlayer, createFps, idleFps, stepFps, strike, stuck, type FpsInput } from "../src/shared/fps/sim";
import type { FpsMapId } from "../src/shared/fps/content";
import { mapAt } from "../src/shared/fps/live";
import { liveMap } from "../src/shared/fps/pods";

/** Cliente e servidor reais ligados por uma rede com atraso, em 60 ticks por segundo. */
function link(rtt: number, seconds: number, think: (o: { t: number; p: FpsPredictor; i: FpsInterp; turned: number }) => Partial<FpsInput>, foe: (t: number) => { x: number; y: number; z: number } | null, jitter = 0, stall = 0, live = false, map: FpsMapId = "cluster", from = 0) {
  // `stall`: a cada 3 s, nada passa durante esse tempo, e depois chega tudo junto.
  const held = (t: number) => (stall && t % 3 > 3 - stall ? Math.ceil(t / 3) * 3 : t);
  let noise = 7, upAt = 0, downAt = 0;
  const wobble = () => { noise = (noise * 16807) % 2147483647; return (noise / 2147483647) * jitter; };
  const guessed = new Set<number>(), real = new Set<number>();
  const s = createFps({ map, seed: 3, duration: 1e6, goal: 1e6 }), me = addPlayer(s, 1), other = addPlayer(s, 2);
  // Pods parados, para medir só a rede; `live` deixa o cluster se mexer.
  if (!live) s.cluster.t = Infinity;
  Object.assign(me, { x: -8, y: 0, z: 16.5, weapon: 2, ammo: Array(9).fill(1e6), protT: 0 });
  if (map !== "cluster") { const [x, y, z] = s.map.spawns[0]; Object.assign(me, map === "aws" ? { x: -22, y: 3, z: -17.5 } : { x, y, z }); }
  s.tick = from * 60;
  const p = new FpsPredictor(), i = new FpsInterp(), feed: Feed<FpsInput> = { queue: [], last: idleFps(), ack: 0 };
  p.map = s.map;
  let warps = 0;
  const up: { at: number; m: FpsInput[] }[] = [], down: { at: number; m: FpsSnap }[] = [];
  const half = rtt / 2;
  let turned = 0;
  let seq = 0, pair: FpsInput[] = [], shots = 0, hits = 0, worst = 0, shown = 0, fixes = 0;
  for (let k = 0; k < seconds * 60; k++) {
    const t = k * DT;
    while (up.length && up[0].at <= t) feed.queue.push(...up.shift()!.m);
    const at = foe(t);
    if (at) Object.assign(other, at, { hp: 100, alive: true, protT: 0, vx: 0, vy: 0, vz: 0, ground: true });
    stepFps(s, new Map([[1, drain(feed)]]));
    for (const e of s.events) { if (e.k === "shot") shots++; if (e.k === "hit") { hits++; real.add(me.shotN); } }
    me.ammo[2] = 6;
    s.events = [];
    if (k % 2 === 0) down.push({ at: (downAt = Math.max(downAt, held(t) + half + wobble())), m: JSON.parse(JSON.stringify({ ...encodeFpsShared(s), a: feed.ack, me: encodeFpsBody(me), w: 0 })) });
    while (down.length && down[0].at <= t) { const m = down.shift()!.m; i.add(m, t); if (m.D) p.map = liveMap(p.map, m.D); p.reconcile(m); if (t > 1) { worst = Math.max(worst, p.correction); fixes += +(p.correction > 0.02); } }
    if (!p.body) continue;
    const input = quantizeFps({ ...idleFps(), weapon: 2, ...think({ t, p, i, turned }), seq: ++seq, view: i.tick(t) });
    const acts = p.push(input);
    if (acts?.warp) { warps++; turned += acts.warp.turn; }
    if (acts?.shot) {
      shown++;
      const b = p.body, foes = i.sample(t)!.players.filter((x) => x.id === 2);
      if (strike(mapAt(p.map, p.tick), { id: 1, n: b.shotN, w: b.weapon, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch }, b.level, foes).size) guessed.add(b.shotN);
    }
    pair.push(input);
    if (pair.length === 2) { up.push({ at: (upAt = Math.max(upAt, held(t) + half + wobble())), m: pair }); pair = []; }
  }
  return { warps, shown, shots, hits, worst, fixes, wrong: [...guessed].filter((n) => !real.has(n)).length / Math.max(1, guessed.size), guessed: guessed.size };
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
    expect(stuck(p.map, p.body!)).toBe(false);
    return { yaw, mf: 1, ms: Math.sin(t), jump: Math.floor(t * 60) % 50 < 2, dash: Math.floor(t * 60) % 170 === 0, fire: Math.floor(t) % 3 === 0 };
  }, () => null);
  console.log("maior correção (m):", r.worst);
  expect(r.worst).toBeLessThan(0.02);
});

test("com 200 ms de rede e o cluster mudando, só quem encosta em um pod na hora da troca é corrigido", () => {
  let yaw = 0;
  const r = link(0.2, 120, ({ t }) => {
    if (Math.floor(t * 60) % 45 === 0) yaw = Math.sin(t * 7.3) * 3;
    return { yaw, mf: 1, ms: Math.sin(t), jump: Math.floor(t * 60) % 50 < 2, dash: Math.floor(t * 60) % 170 === 0 };
  }, () => null, 0, 0, true);
  console.log("correções com pods em movimento:", r.fixes, "de", 120 * 30, "maior (m):", r.worst);
  expect(r.fixes).toBeLessThan(40);
  expect(r.worst).toBeLessThan(4);
});

test("sniper com o gatilho preso: cada tiro aparece uma vez só, com oscilação ou com a rede engasgando", () => {
  for (const [rtt, jitter, stall] of [[0.12, 0, 0], [0.12, 0.03, 0], [0.15, 0, 0], [0.15, 0.03, 0], [0.12, 0.02, 0.3]]) {
    const r = link(rtt, 60, () => ({ fire: true }), () => null, jitter, stall);
    console.log(`rede ${rtt * 1000} ms + ${jitter * 1000}, engasgo ${stall * 1000}: ${r.shown} mostrados, ${r.shots} no servidor`);
    expect(r.shots).toBeGreaterThan(50);
    expect(Math.abs(r.shown - r.shots)).toBeLessThanOrEqual(1);
  }
});

test("o servidor não repete comandos, recupera o atraso e não deixa ninguém andar mais rápido", () => {
  const input = (seq: number, o: Partial<FpsInput> = {}) => ({ ...idleFps(), seq, ...o });
  const f: Feed<FpsInput> = { queue: [input(1, { fire: true })], last: idleFps(), ack: 0 };
  expect(drain(f).length).toBe(1);
  for (let k = 0; k < 20; k++) expect(drain(f)).toEqual([]); // sem notícia, espera
  let seq = 1, used = 1;
  for (let k = 0; k < 20; k++) f.queue.push(input(++seq));
  for (let k = 0; k < 10; k++) used += drain(f).length;
  expect(used).toBeGreaterThan(15); // recupera rápido
  // Entradas em dobro por 20 s: o total fica perto de uma por tick.
  const cheat: Feed<FpsInput> = { queue: [], last: idleFps(), ack: 0 };
  let n = 0;
  for (let k = 0; k < 1200; k++) { cheat.queue.push(input(k * 2 + 1), input(k * 2 + 2)); n += drain(cheat).length; }
  expect(n).toBeLessThan(1200 * 1.02);
  expect(cheat.queue.length).toBeLessThan(15);
  // Sumiu de vez: depois de meio segundo o corpo volta a cair e parar, sem atirar.
  const off: Feed<FpsInput> = { queue: [], last: input(1, { fire: true, mf: 1 }), ack: 1 };
  let last: FpsInput[] = [];
  for (let k = 0; k < 40; k++) last = drain(off);
  expect(last).toMatchObject([{ fire: false, mf: 0 }]);
});

test("clique durante a recarga sai assim que a arma permite, uma vez só", () => {
  const s = createFps({ seed: 3, duration: 1e6, goal: 1e6 }), me = addPlayer(s, 1), g = new Trigger();
  Object.assign(me, { weapon: 1, ammo: Array(9).fill(10) });
  let shots = 0;
  // Cliques de 80 ms; o segundo chega 150 ms antes do fim da recarga.
  for (let k = 0; k < 150; k++) {
    const t = k * DT, down = (at: number) => t >= at && t < at + 0.08, tap = k === 0 || k === 39;
    stepFps(s, new Map([[1, { ...idleFps(), weapon: 1, seq: k, fire: g.pull({ tap, held: down(0) || down(0.65), charges: false }) }]]));
    for (const e of s.events) if (e.k === "shot") { shots++; g.fired(); }
    s.events = [];
  }
  expect(shots).toBe(2);
  expect(g.pull({ tap: true, held: false, charges: true })).toBe(false);
});

for (const [map, from] of [["aws", 0], ["aws", 20], ["oncall", 0], ["oracle", 25]] as const) test(`com 200 ms de rede, ${map} se mexe igual no servidor e no navegador (a partir de ${from} s)`, () => {
  let yaw = 0, base = 0;
  const r = link(0.2, 60, ({ t, p, turned }) => {
    const k = Math.floor(t * 60), b = p.body!;
    expect(stuck(mapAt(p.map, p.tick), b)).toBe(false);
    if (k % 45 === 0) { yaw = Math.sin(t * 7.3) * 3; base = turned; }
    // No mapa dos portais, dá meia-volta depois de sair e entra de novo na mesma porta.
    const door = p.map.portals?.filter((d) => Math.abs(d.y - b.y) < 0.2).sort((c, d) => Math.hypot(c.x - b.x, c.z - b.z) - Math.hypot(d.x - b.x, d.z - b.z))[0];
    if (door) { const out = k % 120 < 60, x = door.x + Math.cos(door.yaw) * (out ? 3 : -1), z = door.z + Math.sin(door.yaw) * (out ? 3 : -1); return { yaw: Math.atan2(z - b.z, x - b.x), mf: Math.min(1, Math.hypot(x - b.x, z - b.z)), jump: k % 170 < 2 }; }
    return { yaw: yaw + turned - base, mf: 1, jump: k % 50 < 2, dash: k % 170 === 0, fire: k % 180 < 60 };
  }, () => null, 0, 0, false, map, from);
  console.log(map, "maior correção (m):", r.worst, "portais:", r.warps);
  expect(r.worst).toBeLessThan(0.05);
  if (map === "aws") expect(r.warps).toBeGreaterThan(10);
});
