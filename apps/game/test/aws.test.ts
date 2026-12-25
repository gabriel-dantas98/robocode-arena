import { expect, test } from "bun:test";
import { type FpsMap } from "../src/shared/fps/content";
import { mapAt, PORTAL, ROUTES } from "../src/shared/fps/live";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { addPlayer, control, createFps, fly, idleFps, legsOf, stepFps, strike, stuck, type FpsPlayer } from "../src/shared/fps/sim";

const map = FPS_MAPS.aws, doors = map.portals!;
const put = (p: FpsPlayer, k: number, away: number, side = 0) => {
  const d = doors[k], c = Math.cos(d.yaw), s = Math.sin(d.yaw);
  return Object.assign(p, { x: d.x + c * away - s * side, y: d.y, z: d.z + s * away + c * side, yaw: Math.atan2(-s, -c), pitch: 0, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [] });
};
const each = (f: (now: FpsMap, k: number) => void) => { for (let n = 0; n < 4; n++) { const now = mapAt(map, (n * ROUTES.every + 1) * 60); doors.forEach((_, k) => f(now, k)); } };

test("AWS: cada zona leva a uma face do balanceador e volta; as rotas mudam no horário", () => {
  const seen = new Set<string>();
  each((now, k) => { expect([now.links![now.links![k]], k < 4]).toEqual([k, now.links![k] >= 4]); if (!k) seen.add(String(now.links)); });
  expect(seen.size).toBe(4);
  expect(mapAt(map, ROUTES.every * 60 - 1).links).toEqual(mapAt(map, 0).links);
  expect(mapAt(map, ROUTES.every * 60).links).not.toEqual(mapAt(map, 0).links);
});

test("AWS: atravessar mantém a velocidade, sai olhando para fora e não prende nem devolve", () => {
  const s = createFps({ seed: 1, map: "aws" }), p = addPlayer(s, 1);
  each((now, k) => {
    put(p, k, 2.5, 0.3);
    let warps = 0, before = 0;
    for (let t = 0; t < 60; t++) {
      const v = Math.hypot(p.vx, p.vz), a = control(now, p, { ...idleFps(p.yaw), mf: 1 });
      if (a.warp) { warps++; before = v; expect(Math.abs(Math.hypot(p.vx, p.vz) - before)).toBeLessThan(1); expect(before).toBeGreaterThan(7); const q = doors[now.links![k]]; expect(Math.cos(p.yaw - q.yaw)).toBeCloseTo(1, 5); }
      expect([k, t, stuck(now, p)]).toEqual([k, t, false]);
    }
    expect([k, warps]).toEqual([k, 1]);
  });
});

test("AWS: o tiro atravessa o portal e o dano cai com a distância somada", () => {
  const s = createFps({ seed: 1, map: "aws" }), a = addPlayer(s, 1), b = addPlayer(s, 2), c = addPlayer(s, 3);
  each((now, k) => {
    put(a, k, 1.6); put(b, now.links![k], 1.6); Object.assign(c, { x: 0, y: 30, z: 0 }); Object.assign(c, { x: 0, y: 30, z: 0 });
    const legs = legsOf(now, { x: a.x, y: a.y + 1.5, z: a.z, dx: Math.cos(a.yaw), dy: 0, dz: Math.sin(a.yaw) }, 40);
    expect([legs.length, +legs[0].len.toFixed(2), +legs[1].off.toFixed(2)]).toEqual([2, 1.6, 1.6]);
    // O alvo está do outro lado; quem não está na linha não leva nada.
    const hits = strike(now, { x: a.x, y: a.y, z: a.z, yaw: a.yaw, pitch: 0, w: 2, id: 1, n: 1 }, 1, [b, c]);
    expect([k, [...hits.keys()].map((p) => p.id)]).toEqual([k, [2]]);
  });
  // Pelo servidor, com a mesma arma.
  s.tick = 60; put(a, 0, 1.6); put(b, s.map.links![0], 1.6); put(c, 1, 5);
  a.ammo[2] = 5; a.weapon = 2; a.warmT = 9;
  const yaw = a.yaw;
  for (let k = 0; k < 60 && !s.events.some((e) => e.k === "shot"); k++) stepFps(s, new Map([[1, { ...idleFps(yaw), weapon: 2, fire: true }]]));
  expect(s.events.find((e) => e.k === "hit")).toMatchObject({ id: 2 });
});

test("AWS: a granada atravessa e segue do outro lado; as pontas da porta barram", () => {
  each((now, k) => {
    const d = doors[k], q = doors[now.links![k]], c = Math.cos(d.yaw), s = Math.sin(d.yaw);
    const o = { x: d.x + c * 2, y: d.y + 1.4, z: d.z + s * 2, vx: -c * 12, vy: 1, vz: -s * 12 };
    for (let t = 0; t < 20; t++) fly(now, o);
    expect([k, Math.hypot(o.x - q.x, o.z - q.z) < 4, (o.x - q.x) * Math.cos(q.yaw) + (o.z - q.z) * Math.sin(q.yaw) > 0]).toEqual([k, true, true]);
    const side = PORTAL.half + 0.2, ray = { x: d.x + c * 2 - s * side, y: d.y + 1.4, z: d.z + s * 2 + c * side, dx: -c, dy: 0, dz: -s };
    expect(legsOf(now, ray, 40).length).toBe(1);
  });
});
