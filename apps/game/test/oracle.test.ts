import { expect, test } from "bun:test";
import { FpsBot } from "../src/shared/fps/bots";
import { sightAt } from "../src/shared/fps/content";
import { FPS_MAPS } from "../src/shared/fps/maps";
import { addPlayer, createFps, sees, stepFps, type FpsPlayer } from "../src/shared/fps/sim";

const map = FPS_MAPS.oracle, { every, warn, lasts } = map.sight!;

test("Oracle: o olho avisa, abre no horário e fecha; nunca abre no começo nem nos outros mapas", () => {
  const at = (t: number) => sightAt(map, Math.round(t * 60));
  expect([0, lasts / 2, every - warn - 0.1].map(at)).toEqual(["shut", "shut", "shut"]);
  for (const n of [1, 2, 5]) expect([every * n - warn + 0.1, every * n, every * n + lasts - 0.1, every * n + lasts + 0.1].map(at)).toEqual(["soon", "open", "open", "shut"]);
  for (const m of Object.values(FPS_MAPS)) if (m !== map) expect(sightAt(m, every * 60)).toBe("shut");
});

test("Oracle: com o olho aberto, o bot vai atrás de quem está escondido; fechado, não sabe onde está", () => {
  const near = (open: boolean) => {
    let sum = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = createFps({ seed, map: "oracle", duration: 600 }), a = addPlayer(s, 1), b = addPlayer(s, 2), bot = new FpsBot("senior", seed);
      const put = (p: FpsPlayer, x: number, z: number) => Object.assign(p, { x, y: 0, z, vx: 0, vy: 0, vz: 0, protT: 0, past: [] });
      put(a, 23.5, -12.5); put(b, -24, 8); b.hp = 1e6;
      expect(sees(s.map, a, b)).toBe(false);
      s.tick = open ? every * 60 : (lasts + 2) * 60;
      let best = Infinity;
      for (let k = 0; k < 60 * 8; k++) { stepFps(s, new Map([[1, bot.think(s, a)]])); if (a.alive) best = Math.min(best, Math.hypot(a.x - b.x, a.z - b.z)); }
      sum += best;
    }
    return sum / 12;
  };
  const open = near(true), shut = near(false);
  console.log(`distância mínima média até quem se esconde: olho aberto ${open.toFixed(1)} m, fechado ${shut.toFixed(1)} m`);
  expect(open).toBeLessThan(shut - 3);
});
