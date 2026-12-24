import { expect, test } from "bun:test";
import { cleanName, decodeBody, encodeBody, encodeInput, parseClient, quantize } from "../src/shared/protocol";
import { addTank, createState, idleInput } from "../src/shared/sim";

const me = { name: "Ana", color: "#ff5964", cls: "rust" };
const p = (v: unknown) => parseClient(JSON.stringify(v));

test("recusa mensagens inválidas", () => {
  for (const bad of [
    "", "{", "null", "[]", "x".repeat(5000),
    ...[{ t: "x" }, { t: "in", i: [] }, { t: "in", i: Array(9).fill([1, 0, 0, 0, 0, 0]) }, { t: "in", i: [[1, 101, 0, 0, 0, 0]] },
      { t: "in", i: [[1, null, 0, 0, 0, 0]] }, { t: "in", i: [[1.5, 0, 0, 0, 0, 0]] }, { t: "in", i: [[1, 0, 0, 0, 0, 8]] },
      { t: "cfg", cfg: { fill: 13 } }, { t: "cfg", cfg: { mode: "__proto__" } }, { t: "cfg", cfg: { map: "toString" } }, { t: "team", team: 2 },
      { t: "me", me: { ...me, cls: "constructor" } }, { t: "me", me: { ...me, color: "red" } }, { t: "hello", v: 1, do: "hack", me },
    ].map((x) => JSON.stringify(x)),
  ]) expect(parseClient(bad)).toBeNull();
  expect(parseClient(new Uint8Array(3))).toBeNull();
});
test("aceita as válidas", () => {
  expect(p({ t: "hello", v: 1, do: "join", code: "abcde", token: "", me })).toMatchObject({ t: "hello", code: "ABCDE" });
  expect(p({ t: "cfg", cfg: { mode: "teams", fill: 0, extra: 1 } })).toEqual({ t: "cfg", cfg: { mode: "teams", fill: 0 } });
});
test("nicks", () => {
  expect(cleanName("  Zé\u202e\u0000  da   Silva ")).toBe("Zé da Silva");
  expect(cleanName("a")).toBeNull();
  expect(cleanName("a".repeat(17))).toBeNull();
  expect(cleanName("👩‍🚀x")).not.toBeNull();
});
test("entrada e corpo sobrevivem à ida e volta", () => {
  const i = quantize({ ...idleInput(1.23456), seq: 9, mx: 0.707, dash: true });
  expect(quantize(i)).toEqual(i);
  expect(encodeInput(i)).toEqual([9, 71, 0, 1235, 80, 2]);
  const t = addTank(createState({ mode: "ffa", seed: 1 }), { id: 1, cls: "docker" });
  t.x = 1.234567;
  expect(decodeBody(encodeBody(t))).toMatchObject({ cls: "docker", alive: true, cold: false, x: 1.23457 });
});
