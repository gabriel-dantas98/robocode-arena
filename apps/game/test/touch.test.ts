import { expect, test } from "bun:test";
import { assist } from "../src/client/fps/assist";
import { FPS, type FpsMap } from "../src/shared/fps/content";

const map = (solids: object[] = []) => ({ solids }) as unknown as FpsMap;
const me = { x: 0, y: 0, z: 0 }, foe = { x: 20, y: 0, z: 0 }, chest = Math.atan2(1.1 - FPS.eye, 20);

test("mira em cima do alvo libera o tiro automático e desacelera", () => {
  const a = assist(map(), me, { yaw: 0, pitch: chest }, [foe], 70);
  expect(a.on).toBe(true);
  expect(a.slow).toBeLessThan(1);
  expect(Math.abs(a.yaw)).toBe(0);
});
test("perto do alvo puxa para ele, sem atirar; longe não ajuda", () => {
  const near = assist(map(), me, { yaw: 0.07, pitch: chest }, [foe], 70);
  expect(near.on).toBe(false);
  expect(near.yaw).toBeLessThan(0);
  expect(assist(map(), me, { yaw: 0.4, pitch: chest }, [foe], 70)).toEqual({ on: false, slow: 1, yaw: 0, pitch: 0 });
});
test("o puxão converge, sem passar do alvo", () => {
  const look = { yaw: 0.08, pitch: chest };
  for (let i = 0; i < 60; i++) { const a = assist(map(), me, look, [foe], 70); look.yaw += a.yaw / 60; look.pitch += a.pitch / 60; }
  expect(look.yaw).toBeGreaterThanOrEqual(0);
  expect(look.yaw).toBeLessThan(FPS.hitHalf / 20);
});
test("parede e alcance da arma bloqueiam a ajuda", () => {
  const wall = map([{ x0: 9, x1: 10, y0: 0, y1: 5, z0: -5, z1: 5 }]);
  expect(assist(wall, me, { yaw: 0, pitch: chest }, [foe], 70)).toEqual({ on: false, slow: 1, yaw: 0, pitch: 0 });
  expect(assist(map(), me, { yaw: 0, pitch: chest }, [foe], 11).on).toBe(false);
});
