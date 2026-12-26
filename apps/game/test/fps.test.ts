import { expect, test } from "bun:test";
import { FpsBot, navOf, shutOf } from "../src/shared/fps/bots";
import { CLUSTER, WEAPON_IDS, WEAPONS } from "../src/shared/fps/content";
import { decodeFpsBody, decodeFpsInput, encodeFpsBody, encodeFpsInput, quantizeFps } from "../src/shared/fps/protocol";
import { addPlayer, control, createFps, idleFps, pastOf, raysOf, stepFps, stuck, type FpsInput, type FpsPlayer } from "../src/shared/fps/sim";
import { mapAt } from "../src/shared/fps/live";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { parseClient } from "../src/shared/protocol";

const put = (p: FpsPlayer, x: number, y: number, z: number, yaw = 0) => Object.assign(p, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [], bornAt: 0 });

for (const map of Object.values(FPS_MAPS)) {
test(`${map.id}: nascer, power-ups e bases ficam livres e todos se alcançam`, () => {
  const nav = navOf(map);
  const points = [...map.spawns.map(([x, y, z]) => ({ x, y, z })), ...map.pickups, ...map.pads.map((p) => ({ x: p.x, y: p.y ?? 0, z: p.z }))];
  // Nos mapas que se mexem, em cada fase.
  for (const t of map.movers ? [1, 8, 36, 64, 92] : [1]) {
    const now = mapAt(map, t * 60), shut = shutOf(now);
    for (const p of points) expect([t, p, stuck(now, p)]).toEqual([t, p, false]);
    // Ida e volta até o primeiro ponto basta: por ele, todos se alcançam.
    for (const a of points) for (const b of map.movers ? [points[0]] : points) if (nav.near(a) !== nav.near(b)) expect([t, a, b, nav.path(a, b, shut).length > 0, nav.path(b, a, shut).length > 0]).toEqual([t, a, b, true, true]);
  }
});

test(`${map.id}: andar sem parar nunca atravessa nem prende em parede`, () => {
  const s = createFps({ seed: 1, map: map.id }), p = addPlayer(s, 1);
  let yaw = 0, moved = 0;
  for (let k = 0; k < 60 * 240; k++) {
    if (k % 40 === 0) yaw = Math.sin(k * 12.9) * 3.1;
    const x = p.x, z = p.z;
    const now = mapAt(map, k);
    control(now, p, { ...idleFps(yaw), mf: 1, jump: k % 70 < 3, dash: k % 150 === 0 });
    moved += Math.hypot(p.x - x, p.z - z);
    if (stuck(now, p)) throw new Error(`preso em ${p.x} ${p.y} ${p.z} tick ${k}`);
    expect(p.y).toBeLessThan(map.abyss ? 13 : 9);
    // Sem chão, quem cai recomeça de um ponto de partida.
    if (map.abyss && p.y < map.abyss) { const [sx, sy, sz] = map.spawns[k % map.spawns.length]; Object.assign(p, { x: sx, y: sy, z: sz, vy: 0 }); }
  }
  expect(moved).toBeGreaterThan(400);
});

}

test("escada sobe andando e o impulso leva ao andar de cima, em todos os mapas", () => {
  const s = createFps({ seed: 1, map: "cluster" }), p = addPlayer(s, 1);
  put(p, -8, 0, -19.5, Math.PI);
  for (let k = 0; k < 70; k++) control(CLUSTER, p, { ...idleFps(Math.PI), mf: 1 });
  expect(p.y).toBeCloseTo(3, 1);
  for (const map of Object.values(FPS_MAPS)) for (const pad of map.pads) {
    put(p, pad.x, pad.y ?? 0, pad.z);
    const yaw = Math.atan2(pad.to[2] - pad.z, pad.to[0] - pad.x);
    for (let k = 0; k < 90; k++) {
      const left = (pad.to[0] - p.x) * Math.cos(yaw) + (pad.to[2] - p.z) * Math.sin(yaw), v = p.vx * Math.cos(yaw) + p.vz * Math.sin(yaw);
      control(map, p, { ...idleFps(yaw), mf: k > 12 ? Math.max(-1, Math.min(1, left - v * 0.3)) : 0 });
    }
    expect([map.id, pad.x, +p.y.toFixed(1)]).toEqual([map.id, pad.x, pad.to[1]]);
  }
});

test("tiro acerta onde o alvo estava na tela, até o limite de 400 ms", () => {
  for (const [delay, hit] of [[0, true], [24, true], [45, false]] as const) {
    const s = createFps({ seed: 1 }), a = addPlayer(s, 1), b = addPlayer(s, 2);
    put(a, -8, 0, 16.5); put(b, 8, 0, 16.5);
    a.ammo[2] = 5; a.weapon = 2; a.warmT = 9;
    for (let k = 0; k < 60; k++) { b.z = 16.5 - 0.05 * k; b.past.push({ k: s.tick - 60 + k, x: 8, y: 0, z: b.z }); }
    s.tick = 1000; b.past.forEach((h, i) => { h.k = 1000 - 59 + i; });
    const seen = pastOf(b, 1000 - delay), yaw = Math.atan2(seen.z - a.z, seen.x - a.x);
    for (let k = 0; k < 14 && !s.events.some((e) => e.k === "shot"); k++) { s.tick = 999; b.past = b.past.filter((h) => h.k <= 1000); stepFps(s, new Map([[1, { ...idleFps(yaw), weapon: 2, fire: true, pitch: -0.04, view: 1000 - delay }], [2, idleFps()]])); }
    expect([delay, s.events.some((e) => e.k === "hit")]).toEqual([delay, hit]);
  }
});

test("cabeça dói mais, parede protege e recém-nascido não se fere", () => {
  const s = createFps({ seed: 1 }), a = addPlayer(s, 1), b = addPlayer(s, 2);
  const fire = (pitch: number) => {
    Object.assign(a, { ammo: Array(9).fill(5), weapon: 2, warmT: 9, cd: 0, charge: 0, switchT: 0 });
    b.hp = 100; b.alive = true; s.events = [];
    for (let k = 0; k < 20 && !s.events.some((e) => e.k === "shot"); k++) stepFps(s, new Map([[1, { ...idleFps(0), weapon: 2, fire: true, pitch }]]));
    return s.events.find((e) => e.k === "hit");
  };
  put(a, -3, 0, 16.5); put(b, 3, 0, 16.5);
  expect(fire(0)).toMatchObject({ head: true, d: WEAPONS.lambda.damage * 2 });
  put(b, 3, 0, 16.5);
  expect(fire(-0.12)).toMatchObject({ head: false, d: WEAPONS.lambda.damage });
  put(a, -5, 0, 0); put(b, 5, 0, 0);
  expect(fire(0)).toBeUndefined();
  put(a, -3, 0, 16.5); put(b, 3, 0, 16.5); b.protT = 1;
  expect(fire(0)).toBeUndefined();
});

test("mensagens: ida e volta sem perda e lixo recusado", () => {
  const i: FpsInput = quantizeFps({ seq: 9, mf: 0.5, ms: -1, yaw: 9, pitch: -1.2, fire: true, jump: false, dash: true, nade: true, weapon: 2, view: 812.25 });
  expect(decodeFpsInput(encodeFpsInput(i))).toEqual(i);
  for (const bad of [null, [], [1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [1, 101, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 72, 0], [1, 0, 0, NaN, 0, 0, 0], [1, 0, 0, 0, 16000, 0, 0]]) expect(decodeFpsInput(bad)).toBeNull();
  expect(parseClient(JSON.stringify({ t: "fi", i: [encodeFpsInput(i)] }))).toMatchObject({ t: "fi" });
  expect(parseClient(JSON.stringify({ t: "fi", i: [[1]] }))).toBeNull();
  const p = addPlayer(createFps({ seed: 2 }), 1);
  expect(decodeFpsBody(encodeFpsBody(p)).x).toBeCloseTo(p.x, 4);
  expect(raysOf({ id: 1, n: 3, w: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 })).toEqual(raysOf({ id: 1, n: 3, w: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
});

const used = new Set<string>();
for (const level of ["intern", "mid", "senior"] as const) {
  test(`partida só de bots (${level}) termina, usa as armas do mapa e os dois andares`, () => {
    const s = createFps({ seed: 7 }), bots = new Map<number, FpsBot>();
    for (let id = 1; id <= 8; id++) { addPlayer(s, id); bots.set(id, new FpsBot(level, id * 31)); }
    const kills = WEAPON_IDS.map(() => 0), shots = WEAPON_IDS.map(() => 0);
    let high = 0, n = 0, still = 0;
    while (!s.over) {
      const before = s.players.map((p) => [p.x, p.z]);
      stepFps(s, new Map(s.players.map((p) => [p.id, bots.get(p.id)!.think(s, p)])));
      for (const e of s.events) if (e.k === "kill") kills[e.w]++; else if (e.k === "shot") shots[e.w]++;
      s.events = [];
      s.players.forEach((p, i) => { if (!p.alive) return; n++; if (p.y > 2.5) high++; if (Math.hypot(p.x - before[i][0], p.z - before[i][1]) < 0.01) still++; });
    }
    const fired = WEAPON_IDS.filter((_, i) => shots[i] > 0);
    fired.forEach((w) => used.add(w));
    expect(fired.length).toBeGreaterThan(5);
    expect(Math.min(kills[0], kills[1])).toBeGreaterThan(0);
    expect(still / n).toBeLessThan(0.15);
    expect(high / n).toBeGreaterThan(0.1);
  });
}
test("nas três partidas, os bots usam todas as armas do mapa", () => {
  expect(WEAPON_IDS.filter((w) => w !== "terraform" && !used.has(w))).toEqual([]);
});
