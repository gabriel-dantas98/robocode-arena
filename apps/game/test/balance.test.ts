import { expect, test } from "bun:test";
import { MAP_IDS } from "../src/shared/content";
import { match } from "./match";

test("dificuldade maior vence", () => {
  let hi = 0, lo = 0;
  for (let seed = 1; seed <= 6; seed++) {
    // ids pares = intern, ímpares = senior
    const { s } = match(["intern", "senior"], "ffa", seed, 6, 120);
    for (const t of s.tanks) if (t.id % 2) hi += t.kills; else lo += t.kills;
  }
  expect(hi).toBeGreaterThan(lo * 1.5);
}, 60_000);

test("equilíbrio entre classes", () => {
  const k: Record<string, number> = {};
  for (let seed = 20; seed < 32; seed++)
    for (const t of match(["mid"], "ffa", seed, 8, 150, MAP_IDS[seed % 4]).s.tanks) k[t.cls] = (k[t.cls] ?? 0) + t.kills;
  console.log("eliminações por classe", k);
  const v = Object.values(k);
  expect(Math.max(...v) / Math.min(...v)).toBeLessThan(1.8);
}, 90_000);
