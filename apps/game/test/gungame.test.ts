import { expect, test } from "bun:test";
import { MODES } from "../src/shared/content";
import { FpsBot } from "../src/shared/fps/bots";
import { CLUSTER, FPS, LADDER, RUNG, WEAPON_IDS, WEAPONS } from "../src/shared/fps/content";
import { decodeFpsBody, decodePlayer, encodeFpsBody, encodeFpsShared } from "../src/shared/fps/protocol";
import { addPlayer, createFps, idleFps, stepFps, strike, type FpsPlayer, type FpsState } from "../src/shared/fps/sim";

const at = (p: FpsPlayer, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [], bornAt: 0 });
/** Atira até derrubar o alvo, parado na frente. */
function frag(s: FpsState, a: FpsPlayer, b: FpsPlayer) {
  const n = a.kills;
  // Perto o bastante para a marreta.
  at(a, -1.2, 0, 16.5); at(b, 1.2, 0, 16.5);
  Object.assign(b, { alive: true, hp: 1, respawnT: 0 });
  for (let k = 0; k < 200 && a.kills === n; k++) stepFps(s, new Map([[a.id, { ...idleFps(0), fire: true, pitch: -0.1 }]]));
  expect(a.kills).toBe(n + 1);
}

test("a cada duas eliminações vem a próxima arma, e a última termina a partida", () => {
  expect(MODES.gungame.goal).toBe(LADDER.length * RUNG);
  const s = createFps({ seed: 3, mode: "gungame" }), a = addPlayer(s, 1), b = addPlayer(s, 2), used: string[] = [];
  for (let k = 0; k < MODES.gungame.goal; k++) { frag(s, a, b); used.push(WEAPON_IDS[a.weapon]); }
  expect(used).toEqual(LADDER.flatMap((w) => Array(RUNG).fill(w)));
  expect(s.over && s.winner).toBe(1);
  expect(s.events.filter((e) => e.k === "gun").map((e) => e.k === "gun" && WEAPON_IDS[e.w])).toEqual(LADDER.slice(1));
  // A versão não dá vantagem.
  expect([a.level, ...a.ammo]).toEqual([1, ...WEAPON_IDS.map(() => 0)]);
});

test("morrer não perde a arma; no mapa só há vida", () => {
  const s = createFps({ seed: 3, mode: "gungame" }), a = addPlayer(s, 1), b = addPlayer(s, 2);
  for (let k = 0; k < RUNG * 2; k++) frag(s, a, b);
  Object.assign(a, { alive: false, hp: 0, respawnT: 0.02 });
  for (let k = 0; k < 5; k++) stepFps(s, new Map());
  expect([a.alive, WEAPON_IDS[a.weapon]]).toEqual([true, LADDER[2]]);
  const gun = CLUSTER.pickups.find((p) => p.kind === "rust")!;
  at(a, gun.x, gun.y, gun.z);
  stepFps(s, new Map());
  expect(a.ammo[1]).toBe(0);
  const net = encodeFpsShared(s);
  expect([...net.P].map((c) => c === "2")).toEqual(CLUSTER.pickups.map((p) => p.kind !== "health"));
  expect(decodeFpsBody(encodeFpsBody(a)).lock).toBe(a.lock);
  a.weapon = 8; a.level = 4;
  expect(decodePlayer(encodeFpsShared(s).T[0])).toMatchObject({ weapon: 8, level: 4 });
});

test("explosão do Docker: direto dói mais, perto machuca, longe e atrás de parede não", () => {
  const w = WEAPONS.docker, foe = (x: number, z: number) => ({ x, y: 0, z });
  const o = { id: 1, n: 1, w: WEAPON_IDS.indexOf("docker"), x: -8, y: 0, z: 16.5, yaw: 0, pitch: -0.05 };
  const hit = foe(2, 16.5), near = foe(2, 18), far = foe(2, 21.5);
  const r = strike(CLUSTER, o, 1, [hit, near, far]);
  expect(r.get(hit)!.d).toBeCloseTo(w.damage);
  expect(r.get(near)!.d).toBeGreaterThan(15);
  expect(r.get(near)!.d).toBeLessThan(w.blast!.damage);
  expect(r.has(far)).toBe(false);
  // Tiro no chão, à frente do alvo.
  const floor = strike(CLUSTER, { ...o, pitch: -Math.atan2(FPS.eye, 9) }, 1, [hit]);
  expect(floor.get(hit)!.d).toBeGreaterThan(20);
  // Parede da borda oeste do nó: x de -15 a -14, z de -13 a -12.
  const wall = CLUSTER.solids.find((q) => q.mat === "wall" && q.x0 === -15 && q.z0 === -13)!;
  const blocked = strike(CLUSTER, { ...o, x: -5, z: -12.5, yaw: Math.PI, pitch: 0 }, 1, [foe(wall.x0 - 0.6, -12.5)]);
  expect(blocked.size).toBe(0);
});

test("partida só de bots passa por todas as armas e termina", () => {
  const s = createFps({ seed: 11, mode: "gungame" }), bots = new Map<number, FpsBot>(), kills = WEAPON_IDS.map(() => 0);
  for (let id = 1; id <= 8; id++) { addPlayer(s, id); bots.set(id, new FpsBot("senior", id * 31)); }
  while (!s.over) {
    stepFps(s, new Map(s.players.map((p) => [p.id, bots.get(p.id)!.think(s, p)])));
    for (const e of s.events) if (e.k === "kill") kills[e.w]++;
    s.events = [];
  }
  expect(Math.min(...kills)).toBeGreaterThan(0);
});
