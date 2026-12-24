import { describe, expect, test } from "bun:test";
import { MAP_IDS } from "../src/shared/content";
import { match } from "./match";

describe("partidas só com bots", () => {
  for (const level of ["intern", "mid", "senior"] as const)
    for (const mode of ["ffa", "teams"] as const)
      test(`${level} / ${mode}`, () => {
        for (const seed of [1, 2]) {
          const { s, stuck } = match([level], mode, seed);
          const kills = s.tanks.reduce((a, t) => a + t.kills, 0);
          expect(kills).toBeGreaterThan(10);
          expect(stuck).toBeLessThan(6);
        }
      }, 30_000);
  for (const map of MAP_IDS.slice(1)) test(`mapa ${map}`, () => {
    const { s, stuck } = match(["mid", "senior"], "teams", 3, 10, 200, map);
    expect(s.tanks.reduce((a, t) => a + t.kills, 0)).toBeGreaterThan(10);
    expect(stuck).toBeLessThan(6);
  }, 30_000);
  test("doze tanques", () => { expect(match(["mid"], "teams", 9, 12).s.over).toBe(true); }, 30_000);
});

test("mesma semente e entradas geram o mesmo estado", () => {
  expect(JSON.stringify(match(["senior"], "ffa", 7, 6, 60).s)).toBe(JSON.stringify(match(["senior"], "ffa", 7, 6, 60).s));
}, 30_000);

