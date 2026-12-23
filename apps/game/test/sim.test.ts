import { describe, expect, test } from "bun:test";
import { CLASSES, DT, MAPS, RULES, TICK_RATE, type ClassId } from "../src/shared/content";
import {
  addTank, blocked, createState, damage, idleInput, step, worldOf, type Input, type State, type Tank,
} from "../src/shared/sim";

const ticks = (sec: number) => Math.round(sec * TICK_RATE);
function setup(mode: "ffa" | "teams" = "ffa", a: ClassId = "stackoverflow", b: ClassId = "techdebt") {
  const s = createState({ mode, seed: 1 });
  const t1 = addTank(s, { id: 1, cls: a, team: 0 });
  const t2 = addTank(s, { id: 2, cls: b, team: mode === "teams" ? 0 : 1 });
  for (const t of [t1, t2]) t.protT = 0;
  put(t1, -36, 0); put(t2, 36, 24);
  s.events = [];
  return { s, t1, t2 };
}
const put = (t: Tank, x: number, z: number) => { t.x = x; t.z = z; t.vx = t.vz = 0; };
const run = (s: State, n: number, id = 0, i: Partial<Input> = {}) => {
  for (let k = 0; k < n; k++) step(s, new Map(id ? [[id, { ...idleInput(), ...i }]] : []));
};
const evs = (s: State, k: string) => s.events.filter((e) => e.k === k) as any[];

describe("mapa", () => {
  const w = worldOf(createState({ mode: "ffa", seed: 1 }));
  test("pontos livres, simétrico e com as quantidades da spec", () => {
    const m = MAPS.datacenter;
    expect([m.spawns.length, m.pickups.length]).toEqual([12, 5]);
    for (const p of [...m.spawns, ...m.pickups]) expect(blocked(w, p.x, p.z, 1.3)).toBe(false);
    for (const b of [...m.walls, ...m.crates])
      expect([...m.walls, ...m.crates].some((o) => o.x === -b.x + 0 && o.z === -b.z + 0 || (o.x + b.x === 0 && o.z + b.z === 0))).toBe(true);
  });
});

test("nenhum vão estreito onde um tanque possa ficar preso", () => {
  const all = [...MAPS.datacenter.walls, ...MAPS.datacenter.crates];
  for (const a of all) for (const b of all) {
    if (a === b) continue;
    const gx = Math.max(0, Math.abs(a.x - b.x) - a.hw - b.hw), gz = Math.max(0, Math.abs(a.z - b.z) - a.hd - b.hd);
    const gap = Math.hypot(gx, gz);
    expect(gap === 0 || gap > 2.6).toBe(true);
  }
});

describe("movimento", () => {
  test("atinge a velocidade da classe, e a diagonal não é mais rápida", () => {
    const { s, t1 } = setup();
    put(t1, -20, 25);
    run(s, 60, 1, { mx: 1, mz: 0 });
    expect(Math.hypot(t1.vx, t1.vz)).toBeCloseTo(10, 1);
    put(t1, -36, -6);
    run(s, 40, 1, { mx: 1, mz: 1 });
    expect(Math.hypot(t1.vx, t1.vz)).toBeLessThan(10.01);
  });
  test("não atravessa paredes, nem com dash", () => {
    const { s, t1 } = setup("ffa", "segfault");
    put(t1, -26, 0);
    for (let k = 0; k < 300; k++) {
      run(s, 1, 1, { mx: 1, dash: true });
      expect(t1.x).toBeLessThan(-24.99 - 0.89);
    }
  });
  test("dash tem recarga", () => {
    const { s } = setup();
    run(s, ticks(2.9), 1, { mz: 1, dash: true });
    expect(evs(s, "dash").length).toBe(1);
    run(s, ticks(0.3), 1, { mz: 1, dash: true });
    expect(evs(s, "dash").length).toBe(2);
  });
  test("tanques não se sobrepõem", () => {
    const { s, t1, t2 } = setup();
    put(t1, -36, 0); put(t2, -34, 0);
    run(s, 60, 1, { mx: 1 });
    expect(Math.hypot(t1.x - t2.x, t1.z - t2.z)).toBeGreaterThan(2.2);
  });
});

describe("tiros", () => {
  test("acerta, aplica dano e respeita o intervalo", () => {
    const { s, t1, t2 } = setup();
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, ticks(0.8), 1, { fire: true, aim: 0 });
    expect(t2.hp).toBe(160 - 28);
    expect(t1.shots).toBe(1);
  });
  test("ricocheteia o número de vezes da classe e pode ferir o autor", () => {
    const { s, t1 } = setup();
    put(t1, -20, 25);
    run(s, 1, 1, { fire: true, aim: Math.PI / 2 }); // parede a 3 u, volta
    run(s, ticks(0.5));
    expect(evs(s, "bounce").length).toBe(1);
    expect(t1.hp).toBe(100 - 28);
    s.events = []; put(t1, 36, -24);
    run(s, ticks(1)); s.events = [];
    run(s, 1, 1, { fire: true, aim: -Math.PI / 4 });
    put(t1, 0, 4);
    run(s, ticks(2.6));
    expect(evs(s, "bounce").length).toBe(2);
    expect(s.bullets.length).toBe(0);
  });
  test("não atira através de parede encostada", () => {
    const { s, t1, t2 } = setup();
    put(t1, -26.05, 0); put(t2, -21.5, 0);
    run(s, 10, 1, { fire: true, aim: 0 });
    expect(t2.hp).toBe(160);
  });
  test("sem fogo amigo em times", () => {
    const { s, t1, t2 } = setup("teams");
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 40, 1, { fire: true, aim: 0 });
    expect(t2.hp).toBe(160);
  });
  test("destrói caixas, que voltam só com o espaço livre", () => {
    const { s, t1 } = setup();
    const i = MAPS.datacenter.crates.findIndex((c) => c.x === -30 && c.z === 0);
    put(t1, -36, 0);
    run(s, ticks(1.5), 1, { fire: true, aim: 0 });
    expect(s.crates[i].hp).toBe(60 - 2 * 28);
    run(s, ticks(0.6), 1, { fire: true, aim: 0 });
    expect(s.crates[i].hp).toBe(0);
    put(t1, -30, 0);
    run(s, ticks(26));
    expect(s.crates[i].hp).toBe(0);
    put(t1, -36, 0);
    run(s, 2);
    expect(s.crates[i].hp).toBe(RULES.crateHp);
  });
});

describe("habilidades", () => {
  test("Ponteiro Nulo teleporta 8 u e para antes de paredes", () => {
    const { s, t1 } = setup("ffa", "segfault");
    put(t1, -20, 25);
    run(s, 1, 1, { ability: true, aim: 0, dist: 30 });
    expect(t1.x).toBeCloseTo(-12, 1);
    t1.abilityCd = 0; put(t1, -28, 3);
    run(s, 1, 1, { ability: true, aim: 0, dist: 30 });
    expect(t1.x).toBeLessThan(-25.8);
    expect(blocked(worldOf(s), t1.x, t1.z, 0.89)).toBe(false);
  });
  test("teleporte sem espaço não gasta a recarga", () => {
    const { s, t1 } = setup("ffa", "segfault");
    put(t1, -25.95, 0);
    run(s, 1, 1, { ability: true, aim: 0 });
    expect(t1.abilityCd).toBe(0);
  });
  test("Copia e Cola triplica só o próximo disparo", () => {
    const { s, t1 } = setup();
    put(t1, -20, 25);
    run(s, 1, 1, { ability: true });
    run(s, 1, 1, { fire: true });
    expect(s.bullets.length).toBe(3);
    run(s, ticks(0.95), 1, { fire: true });
    expect(t1.shots).toBe(4);
  });
  test("Legado reduz dano em 60%", () => {
    const { s, t2 } = setup();
    run(s, 1, 2, { ability: true });
    damage(s, t2, 50, 1);
    expect(t2.hp).toBeCloseTo(140);
    run(s, ticks(3.1));
    damage(s, t2, 50, 1);
    expect(t2.hp).toBeCloseTo(90);
  });
});

describe("power-ups", () => {
  test("cura até o máximo, volta em 15 s e não é gasto com vida cheia", () => {
    const { s, t1 } = setup();
    put(t1, -28, -12);
    run(s, 2);
    expect(evs(s, "pickup").length).toBe(0);
    t1.hp = 70;
    run(s, 1);
    expect(t1.hp).toBe(100);
    t1.hp = 10;
    run(s, ticks(14.9));
    expect(t1.hp).toBe(10);
    run(s, ticks(0.2));
    expect(t1.hp).toBe(60);
  });
  test("firewall absorve e expira; overclock acelera", () => {
    const { s, t1 } = setup();
    put(t1, 0, 0);
    run(s, 1);
    damage(s, t1, 60, 2);
    expect([t1.shield, t1.hp]).toEqual([0, 90]);
    t1.shield = 50; t1.shieldT = 0.05;
    run(s, 5);
    expect(t1.shield).toBe(0);
    put(t1, 28, -12);
    run(s, 2);
    t1.fireCd = 0;
    run(s, 1, 1, { fire: true });
    expect(t1.fireCd).toBeCloseTo(0.54);
  });
});

describe("placar e fim", () => {
  test("eliminação, assistência, renascimento e proteção", () => {
    const { s, t1, t2 } = setup();
    const t3 = addTank(s, { id: 3, cls: "segfault" });
    damage(s, t2, 10, 3);
    damage(s, t2, 999, 1);
    expect([t1.score, t1.kills, t3.assists, t2.deaths]).toEqual([1, 1, 1, 1]);
    run(s, ticks(2.9));
    expect(t2.alive).toBe(false);
    run(s, ticks(0.2));
    expect([t2.alive, t2.hp]).toEqual([true, 160]);
    damage(s, t2, 50, 1);
    expect(t2.hp).toBe(160);
    run(s, 1, 2, { fire: true });
    damage(s, t2, 50, 1);
    expect(t2.hp).toBe(110);
  });
  test("assistência expira em 5 s", () => {
    const { s, t2 } = setup();
    const t3 = addTank(s, { id: 3, cls: "segfault" });
    damage(s, t2, 10, 3);
    run(s, ticks(5.1));
    damage(s, t2, 999, 1);
    expect(t3.assists).toBe(0);
  });
  test("autoeliminação tira ponto do jogador e do time", () => {
    const { s, t1 } = setup("teams");
    damage(s, t1, 999, 1);
    expect([t1.score, s.teamScore[0]]).toEqual([-1, -1]);
  });
  test("termina na meta", () => {
    const { s, t1, t2 } = setup();
    t1.score = 19;
    damage(s, t2, 999, 1);
    run(s, 1);
    expect([s.over, s.winner]).toEqual([true, 1]);
  });
  test("tempo esgotado: líder vence; empate vai à prorrogação", () => {
    const { s, t1, t2 } = setup();
    s.time = 3 * DT; t1.score = 1;
    run(s, 4);
    expect([s.over, s.winner]).toEqual([true, 1]);

    const b = setup();
    b.s.time = 3 * DT;
    run(b.s, 4);
    expect([b.s.over, b.s.overtime]).toEqual([false, true]);
    damage(b.s, b.t2, 999, 1);
    run(b.s, 1);
    expect([b.s.over, b.s.winner]).toEqual([true, 1]);

    const c = setup();
    c.s.time = 3 * DT;
    run(c.s, ticks(61));
    expect([c.s.over, c.s.winner]).toEqual([true, -1]);
  });
});

test("times nascem em lados opostos", () => {
  const s = createState({ mode: "teams", seed: 5 });
  for (let i = 0; i < 12; i++) addTank(s, { id: i, cls: "segfault", team: i % 2 });
  for (const t of s.tanks) expect(t.x < 0 ? 0 : 1).toBe(t.team);
  expect(new Set(s.tanks.map((t) => `${t.x},${t.z}`)).size).toBe(12);
});

test("classes conforme a spec", () => {
  expect(Object.values(CLASSES).map((c) => [c.hp, c.speed, c.damage])).toEqual([[80, 13, 12], [100, 10, 28], [160, 7.5, 22]]);
});
