import { expect, test } from "bun:test";
import { navOf, shutOf } from "../src/shared/fps/bots";
import { CLUSTER } from "../src/shared/fps/content";
import { liveMap, nodeAt, POD } from "../src/shared/fps/pods";
import { encodeFpsShared } from "../src/shared/fps/protocol";
import { addPlayer, createFps, idleFps, stepFps, stuck } from "../src/shared/fps/sim";

const sites = CLUSTER.sites!, all = liveMap(CLUSTER, "1".repeat(sites.length));
const count = (s: string, c: string) => s.split(c).length - 1;

test("cluster vivo: mesmo com todos os lugares ocupados, ninguém nasce preso e tudo se alcança", () => {
  const nav = navOf(all), shut = shutOf(all);
  const points = [...CLUSTER.spawns.map(([x, y, z]) => ({ x, y, z })), ...CLUSTER.pickups, ...CLUSTER.pads.map((p) => ({ x: p.x, y: 0, z: p.z }))];
  for (const p of points) expect([p, stuck(all, p)]).toEqual([p, false]);
  for (const a of points) for (const b of points) if (a !== b && nav.near(a) !== nav.near(b)) expect([a, b, nav.path(a, b, shut).length > 0]).toEqual([a, b, true]);
});

test("cluster vivo: o total de pods volta sempre ao de réplicas, com aviso, e o node fora do ar fica vazio", () => {
  const s = createFps({ seed: 5, duration: 9999 });
  let was = s.cluster.pods, changes = 0, downs = 0, warned = 0;
  for (let k = 0; k < 60 * 240; k++) {
    stepFps(s, new Map());
    const now = s.cluster.pods;
    if (now !== was) {
      [...now].forEach((c, i) => {
        // Nada aparece nem some sem passar pelo aviso.
        if (c !== was[i]) expect(["12", "20", "03", "31"]).toContain(was[i] + c);
      });
      if (/[23]/.test(now)) warned = s.tick;
      else {
        changes++;
        expect(s.tick - warned).toBeGreaterThanOrEqual(POD.warn * 60 - 2);
        expect(count(now, "1")).toBe(CLUSTER.replicas!);
        if (s.cluster.node >= 0) { downs++; sites.forEach((o, i) => { if (nodeAt((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) === s.cluster.node) expect(now[i]).toBe("0"); }); }
      }
      expect(s.map.solids.length).toBe(CLUSTER.solids.length + count(now, "1") + count(now, "2"));
      was = now;
    }
  }
  expect(changes).toBeGreaterThan(20);
  expect(downs).toBeGreaterThan(3);
  expect(s.events.filter((e) => e.k === "node").length).toBeGreaterThan(6);
  expect(encodeFpsShared(s).D).toHaveLength(sites.length + 1);
  expect(encodeFpsShared(createFps({ seed: 1, map: "aws" })).D).toBeUndefined();
});

test("cluster vivo: quem está no lugar de um pod novo sobe com ele e não fica preso", () => {
  let lifted = 0;
  for (const [i, o] of sites.entries()) for (const [fx, fz] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) {
    const s = createFps({ seed: 1 }), p = addPlayer(s, 1);
    // Todos os outros lugares ocupados, e este prestes a subir.
    s.cluster = { pods: [...sites].map((_, j) => (j === i ? "3" : "1")).join(""), t: 0, rolls: 0, node: -1 };
    s.map = liveMap(s.map, s.cluster.pods);
    Object.assign(p, { x: o.x0 - 0.3 + (o.x1 - o.x0 + 0.6) * fx, y: o.y0, z: o.z0 - 0.3 + (o.z1 - o.z0 + 0.6) * fz, vx: 0, vz: 0, vy: 0, ground: true });
    if (stuck(s.map, p)) continue;
    stepFps(s, new Map());
    expect([o, p.x, p.z, stuck(s.map, p)]).toEqual([o, p.x, p.z, false]);
    if (fx === 0.5) lifted += +(p.y === o.y1);
  }
  expect(lifted).toBeGreaterThan(sites.length - 6);
});

test("cluster vivo: correr por quatro minutos entre pods que mudam nunca prende", () => {
  const s = createFps({ seed: 3, duration: 9999 }), p = addPlayer(s, 1);
  let moved = 0;
  for (let k = 0; k < 60 * 240; k++) {
    const x = p.x, z = p.z;
    stepFps(s, new Map([[1, { ...idleFps(Math.sin(Math.floor(k / 40) * 516) * 3.1), mf: 1, jump: k % 70 < 3, dash: k % 150 === 0 }]]));
    moved += Math.hypot(p.x - x, p.z - z);
    if (stuck(s.map, p)) throw new Error(`preso em ${p.x} ${p.y} ${p.z} tick ${k}`);
    expect(p.y).toBeLessThan(9);
  }
  expect(moved).toBeGreaterThan(400);
});
