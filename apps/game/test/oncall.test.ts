import { expect, test } from "bun:test";
import { FpsBot } from "../src/shared/fps/bots";
import { fireAt, inFire } from "../src/shared/fps/content";
import { BARS, mapAt, topOf } from "../src/shared/fps/live";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { addPlayer, control, createFps, idleFps, stepFps, stuck, type FpsPlayer } from "../src/shared/fps/sim";

const map = FPS_MAPS.oncall, { every, warn, spread, full, reach, from, top } = map.fires!;
const put = (p: FpsPlayer, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, protT: 0, ground: true, past: [] });

test("Oncall: o pager avisa de onde vem o fogo, que se espalha pelo chão inteiro, apaga e recomeça em outro painel", () => {
  const at = (t: number) => fireAt(map, Math.round(t * 60)), seen = new Set<string>();
  expect([at(0), at(spread / 2)]).toEqual([null, null]);
  for (let n = 1; n <= 4; n++) {
    const a = at(every * n - warn + 0.1), b = at(every * n + 0.1), c = at(every * n + spread / 2), d = at(every * n + spread + 0.1);
    expect([a?.hot, b?.hot, a?.name, at(every * n + spread + full + 0.1)]).toEqual([false, true, b?.name, null]);
    expect([b!.r < 2, c!.r > b!.r, d!.r]).toEqual([true, true, reach]);
    for (const x of [-map.hw, map.hw]) for (const z of [-map.hd, map.hd]) expect(inFire(map, d!, { x, y: 0, z })).toBe(true);
    seen.add(b!.name);
  }
  expect(seen.size).toBe(from.length);
  for (const m of Object.values(FPS_MAPS)) if (m !== map) expect(fireAt(m, every * 60)).toBe(null);
});

test("Oncall: o fogo fere no chão, poupa quem subiu e dá a eliminação a quem acertou por último", () => {
  const s = createFps({ seed: 1, map: "oncall" }), a = addPlayer(s, 1), b = addPlayer(s, 2), c = addPlayer(s, 3);
  s.tick = every * 60;
  expect(fireAt(map, s.tick)!.name).toBe("checkout");
  put(a, -12, 0, -14.5); put(b, -22, 3, -19.5); put(c, 0, 1, 3);
  a.hurtBy = [{ id: 3, tick: s.tick + 120 }];
  for (let k = 0; k < 60; k++) stepFps(s, new Map());
  expect([a.hp < 100, b.hp, c.hp]).toEqual([true, 100, 100]);
  while (a.alive) stepFps(s, new Map());
  expect(s.events.flatMap((e) => (e.k === "kill" ? [e] : []))).toMatchObject([{ id: 1, by: 3, w: -3 }]);
  // Dá tempo de sair: são mais de 5 s até cair.
  expect((s.tick - every * 60) / 60).toBeGreaterThan(5);
  expect([a.score, c.score, b.hp]).toEqual([0, 1, 100]);
});

test("Oncall: com o chão em chamas, ninguém renasce embaixo", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = createFps({ seed, map: "oncall" }), a = addPlayer(s, 1);
    s.tick = (every + spread) * 60;
    a.alive = false; a.respawnT = 0.01;
    stepFps(s, new Map());
    expect([a.alive, a.y >= top]).toEqual([true, true]);
  }
});

test("Oncall: a barra leva quem está em cima e ergue quem encosta, sem prender ninguém", () => {
  const s = createFps({ seed: 1, map: "oncall" }), p = addPlayer(s, 1);
  map.movers!.forEach((v, i) => {
    const x = (v.x0 + v.x1) / 2, z = (v.z0 + v.z1) / 2;
    put(p, x, topOf(map, v, 0), z);
    let low = 9, high = 0;
    for (let k = 1; k < 60 * BARS.every * 6; k++) {
      const now = mapAt(map, k);
      control(now, p, idleFps());
      const y = topOf(map, v, k);
      low = Math.min(low, y); high = Math.max(high, y);
      if (Math.abs(p.y - y) > 0.12 || stuck(now, p)) throw new Error(`barra ${i}, tick ${k}: jogador em ${p.y}, topo em ${y}`);
    }
    // Todas se mexem de verdade.
    expect(high - low).toBeGreaterThan(0.8);
  });
});

test("Oncall: os bots sobem antes de cair", () => {
  let out = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = createFps({ seed, map: "oncall", duration: 600 }), a = addPlayer(s, 1), bot = new FpsBot(seed % 2 ? "intern" : "senior", seed);
    s.tick = every * 60 - 30;
    put(a, -16 + seed, 0, -14.5);
    for (let k = 0; k < 60 * 6; k++) stepFps(s, new Map([[1, bot.think(s, a)]]));
    out += +(a.alive && !inFire(map, fireAt(map, s.tick)!, a));
  }
  console.log(`fora do fogo em 6 s: ${out} de 10`);
  expect(out).toBeGreaterThan(8);
});
