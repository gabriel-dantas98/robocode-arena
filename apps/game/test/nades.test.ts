import { expect, test } from "bun:test";
import { FpsBot } from "../src/shared/fps/bots";
import { NADE, WEAPON_IDS } from "../src/shared/fps/content";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { decodeFpsInput, encodeFpsBody, decodeFpsBody, encodeFpsInput, quantizeFps } from "../src/shared/fps/protocol";
import { addPlayer, castWorld, control, createFps, fly, idleFps, launch, stepFps, type FpsPlayer } from "../src/shared/fps/sim";

const put = (p: FpsPlayer, x: number, z: number, yaw = 0) => Object.assign(p, { x, y: 0, z, yaw, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [], bornAt: 0 });
const duel = () => { const s = createFps({ seed: 1, map: "aws" }), a = addPlayer(s, 1), b = addPlayer(s, 2); s.events = []; return { s, a, b }; };

test("granada: 2 por vida, uma por vez, e mais uma a cada eliminação até 3", () => {
  const { s, a, b } = duel();
  put(a, -14, 18); put(b, 20, 18);
  const hold = new Map([[1, { ...idleFps(), nade: true }]]);
  for (let k = 0; k < 30; k++) stepFps(s, hold);
  expect(a.nades).toBe(1);
  for (let k = 0; k < 120; k++) stepFps(s, hold);
  expect([a.nades, s.events.filter((e) => e.k === "nade").length]).toEqual([0, 2]);
  for (let k = 0; k < 100; k++) stepFps(s, new Map());
  expect([s.nades.length, s.events.filter((e) => e.k === "boom").length]).toEqual([0, 2]);
  a.nades = NADE.max;
  put(b, a.x + 3, a.z); b.hp = 1; b.alive = true;
  stepFps(s, new Map([[1, { ...idleFps(), fire: true }]]));
  for (let k = 0; k < 20 && b.alive; k++) stepFps(s, new Map([[1, { ...idleFps(), fire: true }]]));
  expect([b.alive, a.nades]).toEqual([false, NADE.max]);
});

test("granada: pega quem está à vista, não quem está atrás da parede nem quem lançou, e o motivo é próprio", () => {
  const { s, a, b } = duel(), c = addPlayer(s, 3);
  // Encosta de propósito uma granada prestes a explodir, com `c` do outro lado de um bloco de EC2.
  put(a, -14.8, -5); put(b, -14.8, -2.6); put(c, -11.4, -4.5);
  expect(castWorld(s.map, { x: -14.8, y: 0.3, z: -4, dx: 1, dy: 0, dz: 0 }, 5)).toBeLessThan(1);
  a.nades = 1; b.hp = 40;
  s.nades.push({ id: 1, n: 1, x: -14.8, y: 0.2, z: -4, vx: 0, vy: 0, vz: 0, t: 0.02 });
  const hp = [a.hp, c.hp];
  for (let k = 0; k < 3; k++) stepFps(s, new Map());
  expect([a.hp, c.hp, b.alive]).toEqual([...hp, false]);
  expect(s.events.find((e) => e.k === "kill")).toMatchObject({ id: 2, by: 1, w: -1 });
  expect([a.score, a.nades]).toEqual([1, 2]);
});

for (const map of Object.values(FPS_MAPS)) test(`${map.id}: a granada quica sem atravessar nada e para no fim`, () => {
  const s = createFps({ seed: 1, map: map.id }), p = addPlayer(s, 1), r = NADE.half - 0.001;
  for (const [x, y, z] of map.spawns) for (let k = 0; k < 24; k++) {
    Object.assign(p, { x, y, z, yaw: (k / 24) * Math.PI * 2, pitch: -1.2 + (k % 6) * 0.45 });
    const o = launch(p);
    for (let t = 0; t < 60 * 8; t++) {
      fly(s.map, o);
      if (o.y < r || s.map.solids.some((b) => o.x + r > b.x0 && o.x - r < b.x1 && o.y + r > b.y0 && o.y - r < b.y1 && o.z + r > b.z0 && o.z - r < b.z1)) throw new Error(`dentro de algo em ${o.x} ${o.y} ${o.z}`);
    }
    expect(Math.hypot(o.vx, o.vz)).toBeLessThan(1);
  }
});

test("o voo previsto no navegador é o mesmo do servidor, mesmo com o arredondamento da rede", () => {
  const { s, a } = duel(), i = quantizeFps({ ...idleFps(0.7), pitch: 0.3, mf: 1, nade: true, seq: 1, weapon: 8 });
  put(a, -14, 18);
  expect([i.nade, i.weapon, decodeFpsInput(encodeFpsInput(i))]).toEqual([true, 8, i]);
  expect(decodeFpsInput([1, 0, 0, 0, 0, WEAPON_IDS.length << 3, 0])).toBeNull();
  const local = decodeFpsBody(encodeFpsBody(a));
  expect(control(s.map, local, i).nade).toBe(true);
  const o = launch(local);
  stepFps(s, new Map([[1, i]]));
  for (let k = 0; k < 85; k++) { fly(s.map, o); if (k < 84) stepFps(s, new Map()); }
  const real = s.nades[0];
  expect(Math.hypot(o.x - real.x, o.y - real.y, o.z - real.z)).toBeLessThan(0.02);
});

test("Gun Game não tem granada; no FPS os bots usam e derrubam com ela", () => {
  const g = createFps({ seed: 1, mode: "gungame" }), p = addPlayer(g, 1);
  for (let k = 0; k < 10; k++) stepFps(g, new Map([[1, { ...idleFps(), nade: true }]]));
  expect([p.nades, g.nades.length]).toEqual([0, 0]);
  let thrown = 0, kills = 0, all = 0;
  for (const map of ["cluster", "onprem"] as const) {
    const s = createFps({ seed: 9, map, duration: 90, goal: 99 }), bots = new Map<number, FpsBot>();
    for (let id = 1; id <= 8; id++) { addPlayer(s, id); bots.set(id, new FpsBot("mid", id * 7)); }
    while (!s.over) { stepFps(s, new Map(s.players.map((q) => [q.id, bots.get(q.id)!.think(s, q)]))); for (const e of s.events) { thrown += +(e.k === "nade"); if (e.k === "kill") { all++; kills += +(e.w < 0); } } s.events = []; }
  }
  console.log(`granadas ${thrown}, eliminações com elas ${kills} de ${all}`);
  expect(thrown).toBeGreaterThan(20);
  expect(kills).toBeGreaterThan(2);
  expect(kills / all).toBeLessThan(0.35);
});
