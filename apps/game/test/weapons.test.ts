import { expect, test } from "bun:test";
import { DT } from "../src/shared/content";
import { navOf } from "../src/shared/fps/bots";
import { CLUSTER, FPS, WEAPON_IDS, WEAPONS, type WeaponId } from "../src/shared/fps/content";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { addPlayer, createFps, idleFps, stepFps, strike, type FpsPlayer } from "../src/shared/fps/sim";

const at = (p: FpsPlayer, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [], bornAt: 0 });
const idx = (w: WeaponId) => WEAPON_IDS.indexOf(w);
/** Segura o gatilho e conta os tiros. */
function hold(w: WeaponId, seconds: number) {
  const s = createFps({ seed: 1 }), a = addPlayer(s, 1);
  at(a, -12, 0, 19.5); a.ammo = a.ammo.map(() => 500); a.weapon = idx(w);
  const shots: number[] = [];
  for (let k = 0; k < seconds / DT; k++) { stepFps(s, new Map([[1, { ...idleFps(0), weapon: idx(w), fire: true, mf: 1 }]])); if (s.events.some((e) => e.k === "shot")) shots.push(k * DT); s.events = []; }
  return { shots, a };
}

test("toda arma com munição está em todos os mapas, em um lugar aonde se chega", () => {
  for (const map of Object.values(FPS_MAPS)) for (const w of WEAPON_IDS) {
    const nav = navOf(map), spots = map.pickups.filter((p) => p.kind === w);
    expect([w, spots.length > 0]).toEqual([w, WEAPONS[w].ammo > 0]);
    for (const p of spots) for (const [x, y, z] of map.spawns) {
      const end = nav.path({ x, y, z }, p).at(-1);
      expect([w, !!end && Math.hypot(end.p.x - p.x, end.p.z - p.z) < 1.1 && Math.abs(end.p.y - p.y) < 1.2]).toEqual([w, true]);
    }
  }
});

test("pegar uma arma só enche a dela, e a munição acaba", () => {
  const s = createFps({ seed: 1 }), a = addPlayer(s, 1), gun = CLUSTER.pickups.find((p) => p.kind === "python")!;
  at(a, gun.x, gun.y, gun.z);
  stepFps(s, new Map());
  expect(a.ammo).toEqual(WEAPON_IDS.map((w) => (w === "python" ? WEAPONS.python.ammo : 0)));
  at(a, 0.5, 0, 19.5);
  for (let k = 0; k < 60 * 8; k++) stepFps(s, new Map([[1, { ...idleFps(0), weapon: idx("python"), fire: true }]]));
  expect([a.ammo[idx("python")], WEAPON_IDS[a.weapon]]).toEqual([0, "go"]);
});

test("minigun: gira antes, depois dispara sem parar e deixa mais lento", () => {
  const { shots, a } = hold("kubernetes", 2);
  expect(shots[0]).toBeGreaterThan(0.45);
  expect(shots.length).toBeGreaterThan(25);
  expect(Math.max(...shots.slice(1).map((t, i) => t - shots[i]))).toBeLessThan(0.08);
  expect(Math.hypot(a.vx, a.vz)).toBeLessThan(FPS.speed * 0.65);
});

test("marreta: pega quem está à frente e perto, não atrás, longe ou do outro lado da parede", () => {
  const foe = (x: number, z: number) => ({ x, y: 0, z }), o = { id: 1, n: 1, w: idx("terraform"), x: 0, y: 0, z: 16.5, yaw: 0, pitch: -0.1 };
  const front = foe(2.4, 16.5), side = foe(1.8, 17.6), back = foe(-1.5, 16.5), far = foe(4.5, 16.5);
  expect([...strike(CLUSTER, o, 1, [front, side, back, far]).keys()]).toEqual([front, side]);
  const wall = CLUSTER.solids.find((q) => q.mat === "wall" && q.x0 === -15 && q.z0 === -13)!;
  expect(strike(CLUSTER, { ...o, x: wall.x1 + 0.6, z: -12.5, yaw: Math.PI }, 1, [foe(wall.x0 - 0.6, -12.5)]).size).toBe(0);
});

test("chamas: fortes de perto, nada além do alcance", () => {
  const sum = (d: number) => { const f = { x: d, y: 0, z: 16.5 }; let n = 0; for (let k = 0; k < 15; k++) n += strike(CLUSTER, { id: 1, n: k, w: idx("prometheus"), x: 0, y: 0, z: 16.5, yaw: 0, pitch: -0.15 }, 1, [f]).get(f)?.d ?? 0; return n; };
  expect(sum(2)).toBeGreaterThan(110);
  expect(sum(8)).toBeLessThan(sum(2) * 0.6);
  expect(sum(13)).toBe(0);
});
