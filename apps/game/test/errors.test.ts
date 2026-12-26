import { expect, test } from "bun:test";
import { CLASS_IDS } from "../src/shared/content";
import { COMMON, ERRORS, errorOf } from "../src/shared/errors";

test("cada tecnologia tem seus erros, e o mesmo evento dá sempre o mesmo", () => {
  for (const tech of CLASS_IDS) {
    const seen = new Set<string>();
    for (let k = 0; k < 400; k++) { const o = { id: k % 9, by: 3, x: k * 0.37 - 20, z: 9 - k * 0.11, tech, falls: 1 }; seen.add(errorOf(o)); expect(errorOf(o)).toBe(errorOf({ ...o })); }
    expect([...seen].sort()).toEqual([...new Set([...ERRORS[tech], ...COMMON])].sort());
  }
});
test("cabeça é kernel panic; três quedas seguidas é loop", () => {
  const o = { id: 1, by: 2, x: 0, z: 0, falls: 1 };
  expect(errorOf({ ...o, head: true })).toBe("Kernel panic");
  expect(errorOf({ ...o, head: true, falls: 3 })).toBe("CrashLoopBackOff");
  expect(COMMON).toContain(errorOf(o));
  const ora = Array.from({ length: 200 }, (_, k) => errorOf({ ...o, x: k * 0.37, map: "oracle" })).filter((e) => e.startsWith("ORA-"));
  expect(ora.length).toBeGreaterThan(60);
});
