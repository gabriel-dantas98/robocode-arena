import { expect, test } from "bun:test";
import { FpsBot } from "../src/shared/fps/bots";
import { fireAt, inFire } from "../src/shared/fps/content";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { addPlayer, createFps, stepFps, type FpsPlayer } from "../src/shared/fps/sim";

const map = FPS_MAPS.oncall, { every, warn, lasts, zones } = map.fires!;
const put = (p: FpsPlayer, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, protT: 0, past: [] });

test("Oncall: o pager avisa a mesma área que vai pegar fogo, e todas têm a sua vez", () => {
  const at = (t: number) => fireAt(map, Math.round(t * 60)), seen = new Set<number>();
  expect([at(0), at(lasts / 2)]).toEqual([null, null]);
  for (let n = 1; n <= 4; n++) {
    const a = at(every * n - warn + 0.1), b = at(every * n + 0.1);
    expect([a?.hot, b?.hot, a?.zone, at(every * n + lasts + 0.1)]).toEqual([false, true, b?.zone, null]);
    seen.add(b!.zone);
  }
  expect(seen.size).toBe(zones.length);
  for (const m of Object.values(FPS_MAPS)) if (m !== map) expect(fireAt(m, every * 60)).toBe(null);
});

test("Oncall: o fogo fere no chão, poupa quem subiu e dá a eliminação a quem acertou por último", () => {
  const s = createFps({ seed: 1, map: "oncall" }), a = addPlayer(s, 1), b = addPlayer(s, 2), c = addPlayer(s, 3);
  s.tick = every * 60;
  expect(zones[fireAt(map, s.tick)!.zone].name).toBe("checkout");
  put(a, -12, 0, -14.5); put(b, -22, 3, -19.5); put(c, 0, 1, 3);
  // Levou o tiro 2 s depois de o fogo começar.
  a.hurtBy = [{ id: 3, tick: s.tick + 120 }];
  stepFps(s, new Map());
  expect([a.hp < 100, b.hp, c.hp]).toEqual([true, 100, 100]);
  while (a.alive) stepFps(s, new Map());
  expect(s.events.flatMap((e) => (e.k === "kill" ? [e] : []))).toMatchObject([{ id: 1, by: 3, w: -3 }]);
  // Dá tempo de sair: são mais de 5 s até cair.
  expect((s.tick - every * 60) / 60).toBeGreaterThan(5);
  expect([a.score, c.score, b.hp]).toEqual([0, 1, 100]);
});

test("Oncall: os bots saem da área antes de cair", () => {
  let out = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = createFps({ seed, map: "oncall", duration: 600 }), a = addPlayer(s, 1), bot = new FpsBot(seed % 2 ? "intern" : "senior", seed);
    s.tick = every * 60 - 30;
    put(a, -16 + seed, 0, -14.5);
    for (let k = 0; k < 60 * 6; k++) stepFps(s, new Map([[1, bot.think(s, a)]]));
    out += +(a.alive && !inFire(map, fireAt(map, s.tick)!.zone, a));
  }
  console.log(`fora do fogo em 6 s: ${out} de 10`);
  expect(out).toBeGreaterThan(8);
});
