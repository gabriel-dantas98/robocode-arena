import { expect, test } from "bun:test";
import { FpsBot } from "../src/shared/fps/bots";
import { WEAPON_IDS } from "../src/shared/fps/content";
import { addPlayer, createFps, idleFps, stepFps, type FpsPlayer } from "../src/shared/fps/sim";

const put = (p: FpsPlayer, x: number, y: number, z: number, yaw = 0) => Object.assign(p, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [], bornAt: 0 });
const kills = (s: ReturnType<typeof createFps>) => s.events.flatMap((e) => (e.k === "kill" ? [e] : []));

test("Azure: a mureta segura quem anda; pular por cima derruba, sem ponto para ninguém, e o jogador renasce em uma ilha", () => {
  const s = createFps({ seed: 1, map: "azure" }), a = addPlayer(s, 1), b = addPlayer(s, 2);
  put(a, -9, 4, -18, -Math.PI / 2); put(b, 24, 6, -11);
  const go = (jump: boolean) => { for (let k = 0; k < 120 && a.alive; k++) stepFps(s, new Map([[1, { ...idleFps(-Math.PI / 2), mf: 1, jump }]])); };
  go(false);
  expect([a.alive, a.y]).toEqual([true, 4]);
  go(true);
  expect([a.alive, a.deaths, a.score, b.score]).toEqual([false, 1, 0, 0]);
  expect(kills(s)).toMatchObject([{ id: 1, by: 1, w: -2, as: [] }]);
  for (let k = 0; k < 200; k++) stepFps(s, new Map());
  expect(a.alive).toBe(true);
  expect(a.y).toBeGreaterThan(3.9);
});

test("Azure: quem acertou por último leva a eliminação da queda; depois de 6 s, não leva", () => {
  for (const [ago, score] of [[60, 1], [60 * 7, 0]] as const) {
    const s = createFps({ seed: 1, map: "azure" }), a = addPlayer(s, 1), b = addPlayer(s, 2), c = addPlayer(s, 3);
    s.tick = 1000;
    put(a, -40, 2, 0); put(b, 24, 6, -11); put(c, 23, 6, -12);
    a.hurtBy = [{ id: 3, tick: s.tick - ago }, { id: 2, tick: s.tick - ago }];
    for (let k = 0; k < 40 && a.alive; k++) stepFps(s, new Map());
    expect([ago, a.alive, b.score, b.kills, c.assists]).toEqual([ago, false, score, score, score]);
  }
});

test("Azure: os bots usam pontes e trampolins e quase não caem sozinhos", () => {
  let falls = 0, all = 0, pads = 0;
  for (const mode of ["fps", "gungame"] as const) {
    const s = createFps({ seed: 5, mode, map: "azure", duration: 90, goal: 99 }), bots = new Map<number, FpsBot>();
    for (let id = 1; id <= 8; id++) { addPlayer(s, id); bots.set(id, new FpsBot("mid", id * 7)); }
    while (!s.over) { stepFps(s, new Map(s.players.map((p) => [p.id, bots.get(p.id)!.think(s, p)]))); for (const e of kills(s)) { all++; falls += +(e.by === e.id); expect(e.w).toBeLessThan(WEAPON_IDS.length); } pads += s.events.filter((e) => e.k === "pad").length; s.events = []; }
  }
  console.log(`eliminações ${all}, quedas sozinhos ${falls}, trampolins ${pads}`);
  expect(all).toBeGreaterThan(30);
  expect(pads).toBeGreaterThan(20);
  expect(falls / all).toBeLessThan(0.15);
});
