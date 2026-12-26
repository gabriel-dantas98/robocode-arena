import { describe, expect, test } from "bun:test";
import { CLASSES, CLASS_IDS, DT, LEVEL_XP, MAPS, RULES, TICK_RATE, maxHp, type ClassId } from "../src/shared/content";
import {
  addTank, blocked, createState, damage, gain, hiddenFrom, idleInput, step, worldOf, type Input, type State, type Tank,
} from "../src/shared/sim";

const ticks = (sec: number) => Math.round(sec * TICK_RATE);
function setup(mode: "ffa" | "teams" = "ffa", a: ClassId = "prometheus", b: ClassId = "docker") {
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
const hp = (c: ClassId) => CLASSES[c].hp, dmg = (c: ClassId) => CLASSES[c].attack.damage;
const D = hp("docker"), P = hp("prometheus");
const evs = (s: State, k: string) => s.events.filter((e) => e.k === k) as any[];

const superReady = (cls: ClassId) => { const x = setup("ffa", cls); x.t1.charge = 1; return x; };

describe("Distributed Trace", () => {
  test("atravessa parede, fere uma vez, revela o alvo e some na borda", () => {
    const { s, t1, t2 } = superReady("otel");
    put(t1, -26.05, 0); put(t2, -21.5, 0);
    run(s, 1, 1, { ability: true, aim: 0 });
    run(s, ticks(0.5), 1);
    expect(t2.hp).toBe(D - RULES.traceDamage);
    expect(t2.revealT).toBeGreaterThan(RULES.markTime - 1);
    run(s, ticks(2), 1);
    expect([t2.hp <= D - RULES.traceDamage, s.bullets.length]).toEqual([true, 0]);
  });
  test("o Borrow Checker devolve o feixe", () => {
    const { s, t1, t2 } = superReady("otel");
    t2.cls = "rust"; t2.ownT = 2;
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 1, 1, { ability: true, aim: 0 });
    run(s, ticks(0.8), 1);
    expect([t2.hp, t1.hp < hp("otel")]).toEqual([D, true]);
  });
});

describe("mapas", () => {
  for (const m of Object.values(MAPS)) test(m.name, () => {
    const w = { map: m, crates: m.crates.map(() => ({ hp: 1 })) }, all = [...m.walls, ...m.crates];
    expect([m.spawns.length, m.pickups.length]).toEqual([12, 5]);
    for (const p of [...m.spawns, ...m.pickups]) expect(blocked(w, p.x, p.z, 1.3)).toBe(false);
    // Os dois lados são iguais.
    for (const list of [all, m.clouds, m.spawns])
      for (const b of list) expect(list.some((o) => Math.abs(o.x + b.x) + Math.abs(o.z + b.z) < 1e-6)).toBe(true);
    // Nenhum vão estreito onde um tanque possa ficar preso.
    for (const a of all) for (const b of all) {
      if (a === b) continue;
      const gap = Math.hypot(Math.max(0, Math.abs(a.x - b.x) - a.hw - b.hw), Math.max(0, Math.abs(a.z - b.z) - a.hd - b.hd));
      expect(gap < 1e-9 || gap > 2.6).toBe(true);
    }
  });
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
    const { s, t1 } = setup("ffa", "lambda");
    put(t1, -26, 0);
    for (let k = 0; k < 300; k++) {
      run(s, 1, 1, { mx: 1, dash: true });
      expect(t1.x).toBeLessThan(-24.99 - 0.89);
    }
  });
  test("dash tem recarga", () => {
    const { s } = setup();
    run(s, ticks(3.9), 1, { mz: 1, dash: true });
    expect(evs(s, "dash").length).toBe(1);
    run(s, ticks(0.3), 1, { mz: 1, dash: true });
    expect(evs(s, "dash").length).toBe(2);
  });
  test("tanques não se sobrepõem", () => {
    const { s, t1, t2 } = setup();
    put(t1, -36, 0); put(t2, -34, 0);
    run(s, 60, 1, { mx: 1 });
    expect(Math.hypot(t1.x - t2.x, t1.z - t2.z)).toBeGreaterThan(2.1);
  });
});

describe("ataques", () => {
  test("gasta carga, respeita o intervalo e recarrega", () => {
    const { s, t1, t2 } = setup();
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 1, 1, { fire: true, aim: 0 });
    expect(t1.ammo).toBeCloseTo(2, 1);
    run(s, ticks(0.5), 1, { fire: true, aim: 0 });
    expect([t1.shots, t2.hp]).toEqual([1, D - dmg("prometheus")]);
    run(s, ticks(5));
    expect(t1.ammo).toBe(3);
  });
  test("sem carga não atira", () => {
    const { s, t1 } = setup();
    run(s, ticks(1.8), 1, { fire: true, aim: Math.PI });
    expect(t1.shots).toBe(3);
  });
  test("todos os tanques ferem um alvo à frente", () => {
    for (const cls of CLASS_IDS) {
      const { s, t1, t2 } = setup("ffa", cls, "docker");
      put(t1, -12, 25); put(t2, -7, 25);
      run(s, 1, 1, { fire: true, aim: 0, dist: 5 });
      run(s, ticks(0.9), 1, { aim: 0 });
      expect(t2.hp).toBeLessThan(D);
      expect(t1.charge).toBeGreaterThan(0.05);
    }
  });
  test("o ricochete não fere quem atirou, e o tiro respeita o alcance", () => {
    const { s, t1 } = setup("ffa", "go");
    put(t1, -20, 25);
    run(s, 1, 1, { fire: true, aim: Math.PI / 2 });
    run(s, ticks(1), 1, { aim: Math.PI / 2 });
    expect(evs(s, "bounce").length).toBe(4);
    expect(evs(s, "shot").length).toBe(4);
    expect([t1.hp, s.bullets.length]).toEqual([hp("go"), 0]);
  });
  test("não atira através de parede encostada; Terraform passa por cima", () => {
    for (const [cls, passes] of [["prometheus", false], ["terraform", true]] as const) {
      const { s, t1, t2 } = setup("ffa", cls);
      put(t1, -26.05, 0); put(t2, -21.5, 0);
      run(s, 1, 1, { fire: true, aim: 0, dist: 4.5 });
      run(s, ticks(0.8), 1);
      expect(t2.hp < D).toBe(passes);
    }
  });
  test("o span do OpenTelemetry atravessa tanques, para na parede e só a v3 fura caixas", () => {
    const { s, t1, t2 } = setup("ffa", "otel");
    const t3 = addTank(s, { id: 3, cls: "docker", team: 2 });
    t3.protT = 0;
    put(t1, -20, 25); put(t2, -12, 25); put(t3, -6, 25);
    run(s, 1, 1, { fire: true, aim: 0 });
    run(s, ticks(0.8), 1);
    expect([t2.hp, t3.hp]).toEqual([D - dmg("otel"), D - dmg("otel")]);
    expect([t1.shots, t1.hits]).toEqual([1, 1]);
    const c = MAPS.datacenter.crates[0];
    for (const level of [1, 3]) {
      const a = setup("ffa", "otel");
      a.t1.level = level;
      put(a.t1, c.x, c.z + 4); put(a.t2, c.x, c.z - 4);
      run(a.s, 1, 1, { fire: true, aim: -Math.PI / 2 });
      run(a.s, ticks(0.8), 1);
      expect(a.t2.hp < D).toBe(level === 3);
      expect(a.s.crates[0].hp > 0).toBe(level === 1);
    }
  });
  test("sem fogo amigo em times", () => {
    const { s, t1, t2 } = setup("teams");
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 40, 1, { fire: true, aim: 0 });
    expect(t2.hp).toBe(D);
  });
  test("veneno do Python continua ferindo, e o contêiner do Docker abre em camadas", () => {
    const a = setup("ffa", "python");
    put(a.t1, -20, 25); put(a.t2, -10, 25);
    run(a.s, 1, 1, { fire: true, aim: 0 });
    run(a.s, ticks(4), 1);
    expect(a.t2.hp).toBeCloseTo(D - dmg("python") - 6 * RULES.poisonDamage);
    expect(a.t1.hits).toBe(1);
    const b = setup("ffa", "docker");
    put(b.t1, -36, 0);
    run(b.s, 1, 1, { fire: true, aim: 0 });
    while (b.s.bullets.some((x) => x.kind === "container")) run(b.s, 1);
    expect(b.s.bullets.filter((x) => x.kind === "layer").length).toBe(5);
  });
  test("destrói caixas, que voltam só com o espaço livre", () => {
    const { s, t1 } = setup();
    const i = MAPS.datacenter.crates.findIndex((c) => c.x === -30 && c.z === 0);
    put(t1, -36, 0);
    run(s, ticks(0.9), 1, { fire: true, aim: 0 });
    expect(s.crates[i].hp).toBe(0);
    put(t1, -30, 0);
    run(s, ticks(26));
    expect(s.crates[i].hp).toBe(0);
    put(t1, -36, 0);
    run(s, 2);
    expect(s.crates[i].hp).toBe(RULES.crateHp);
  });
});

describe("supers", () => {
  const ready = (a: ClassId, b: ClassId = "docker", mode: "ffa" | "teams" = "ffa") => {
    const o = setup(mode, a, b);
    o.t1.charge = 1;
    return o;
  };
  test("só sai carregado, e dano carrega", () => {
    const { s, t1, t2 } = setup("ffa", "go");
    run(s, 1, 1, { ability: true });
    expect(evs(s, "super").length).toBe(0);
    damage(s, t2, CLASSES.go.super.cost - 1, 1);
    run(s, 1);
    expect(t1.charge).toBeGreaterThan(0.99);
    run(s, 60);
    run(s, 1, 1, { ability: true });
    expect(evs(s, "super").length + +(t1.charge < 0.1)).toBe(2);
  });
  test("Rust devolve o tiro para quem atirou", () => {
    const { s, t1, t2 } = ready("rust", "prometheus");
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 1, 1, { ability: true });
    run(s, 1, 2, { fire: true, aim: Math.PI });
    run(s, 40);
    expect([t1.hp, t2.hp]).toEqual([hp("rust"), P - dmg("prometheus")]);
  });
  test("Go dispara em todas as direções", () => {
    const { s, t1 } = ready("go");
    put(t1, -28, 24.5);
    run(s, 1, 1, { ability: true });
    expect(s.bullets.length).toBe(16);
  });
  test("Python salta a parede, cai em lugar livre e fere no pouso", () => {
    const { s, t1, t2 } = ready("python");
    put(t1, -28, 0); put(t2, -18, 0);
    run(s, 1, 1, { ability: true, aim: 0, dist: 8 });
    expect(t1.leapT).toBeGreaterThan(0);
    run(s, ticks(0.6));
    expect(t1.x).toBeGreaterThan(-22);
    expect(blocked(worldOf(s), t1.x, t1.z, 0.99)).toBe(false);
    expect(t2.hp).toBe(D - RULES.leapDamage);
  });
  test("salto cai em lugar livre em todos os mapas", () => {
    for (const m of Object.values(MAPS)) for (let k = 0; k < 60; k++) {
      const s = createState({ mode: "ffa", seed: k, map: m.id }), t = addTank(s, { id: 1, cls: "python" });
      t.charge = 1;
      run(s, 1, 1, { ability: true, aim: k, dist: 3 + (k % 12) });
      run(s, 30, 1, { aim: k });
      expect(blocked(worldOf(s), t.x, t.z, 0.95)).toBe(false);
    }
  });
  test("Docker protege aliados próximos", () => {
    const { s, t1, t2 } = ready("docker", "go", "teams");
    put(t1, -36, 0); put(t2, -33, 0);
    run(s, 1, 1, { ability: true });
    expect([t1.shield, t2.shield]).toEqual([60, 60]);
  });
  test("Kubernetes sobe pods, que atiram, quebram e expiram", () => {
    const { s, t1, t2 } = ready("kubernetes");
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 1, 1, { ability: true });
    expect(s.pods.length).toBe(2);
    run(s, ticks(1.5));
    expect(t2.hp).toBeLessThan(D);
    run(s, ticks(11));
    expect(s.pods.length).toBe(0);
  });
  test("Terraform avisa antes de explodir", () => {
    const { s, t1, t2 } = ready("terraform");
    put(t1, -20, 25); put(t2, -10, 25);
    run(s, 1, 1, { ability: true, aim: 0, dist: 10 });
    run(s, ticks(1));
    expect(t2.hp).toBe(D);
    run(s, ticks(0.2));
    expect(t2.hp).toBe(D - RULES.destroyDamage);
  });
  test("Lambda some até atacar, e o ataque dobra", () => {
    const { s, t1, t2 } = ready("lambda");
    put(t1, -20, 25); put(t2, -10, 25);
    t1.revealT = 0;
    run(s, 1, 1, { ability: true });
    expect(hiddenFrom(s, t2, t1)).toBe(true);
    run(s, 1, 1, { fire: true, aim: 0 });
    expect(hiddenFrom(s, t2, t1)).toBe(false);
    run(s, 30);
    expect(D - t2.hp).toBeGreaterThan(dmg("lambda") * 2);
    expect(t1.cold).toBe(false);
  });
  test("Prometheus revela e persegue", () => {
    const { s, t1, t2 } = ready("prometheus");
    put(t1, -34, 24.5); put(t2, -19, 25);
    run(s, 1, 1, { ability: true, aim: -0.7 });
    expect(t2.revealT).toBeGreaterThan(4);
    run(s, ticks(1.6));
    expect(t2.hp).toBeLessThan(D);
    // Acerto de super não infla a precisão.
    expect([t1.shots, t1.hits]).toEqual([0, 0]);
  });
});

describe("nuvens e recuperação", () => {
  test("nuvem esconde de longe, não de perto nem depois de atirar", () => {
    const { s, t1, t2 } = setup();
    const c = MAPS.datacenter.clouds[0];
    put(t1, c.x, c.z); put(t2, c.x + 8, c.z);
    expect(hiddenFrom(s, t2, t1)).toBe(true);
    put(t2, c.x + 3, c.z);
    expect(hiddenFrom(s, t2, t1)).toBe(false);
    put(t2, c.x + 8, c.z);
    run(s, 1, 1, { fire: true, aim: Math.PI });
    expect(hiddenFrom(s, t2, t1)).toBe(false);
  });
  test("vida volta depois de 4 s em paz", () => {
    const { s, t2 } = setup();
    damage(s, t2, 100, 1);
    run(s, ticks(3.9));
    expect(t2.hp).toBe(D - 100);
    run(s, ticks(9));
    expect(t2.hp).toBe(D);
  });
});

describe("evolução", () => {
  test("sobe de versão por eliminação e não perde ao cair", () => {
    const { s, t1, t2 } = setup();
    const need = Math.ceil(LEVEL_XP[0] / 2);
    for (let k = 0; k < need; k++) { damage(s, t2, 999, 1); run(s, ticks(5.2)); }
    expect([t1.xp, t1.level, maxHp(t1)]).toEqual([need * 2, 2, Math.round(P * 1.1)]);
    damage(s, t1, 999, 2);
    expect([t2.xp, t1.level]).toEqual([3, 2]); // 2 pela eliminação e 1 por derrubar alguém acima
    run(s, ticks(3.2));
    expect([t1.hp, t1.ammo]).toEqual([maxHp(t1), 4]);
  });
  test("semver: assistência é patch, eliminação é minor, evolução é major", () => {
    const { s, t1 } = setup(), v = () => [t1.level, t1.minor, t1.patch];
    gain(s, t1, 1, "patch"); gain(s, t1, 1, "patch");
    expect(v()).toEqual([1, 0, 2]);
    gain(s, t1, 2, "minor");
    expect(v()).toEqual([1, 1, 0]);
    gain(s, t1, 1, "patch");
    expect(v()).toEqual([2, 0, 0]);
    gain(s, t1, 99, "minor"); gain(s, t1, 2, "minor"); gain(s, t1, 1, "patch");
    expect(v()).toEqual([4, 1, 1]);
  });
  test("v3 muda o ataque e v4 muda o super", () => {
    const { s, t1 } = setup("ffa", "rust");
    gain(s, t1, 99, "minor");
    expect([t1.level, evs(s, "level").length]).toEqual([4, 3]);
    t1.charge = 1;
    run(s, 1, 1, { ability: true, fire: true, aim: 0 });
    expect([s.bullets.length, t1.ownT]).toEqual([7, 4]);
  });
});

describe("power-ups", () => {
  test("cura até o máximo, volta em 15 s e não é gasto com vida cheia", () => {
    const { s, t1 } = setup();
    put(t1, -28, -12);
    run(s, 2);
    expect(evs(s, "pickup").length).toBe(0);
    t1.hp = P - 20;
    run(s, 1);
    expect(t1.hp).toBe(P);
    const calm = () => { t1.calmT = 0; };
    t1.hp = 10;
    for (let k = 0; k < ticks(14.9); k++) { calm(); run(s, 1); }
    expect(t1.hp).toBe(10);
    for (let k = 0; k < ticks(0.2); k++) { calm(); run(s, 1); }
    expect(t1.hp).toBe(60);
  });
  test("firewall absorve e expira; overclock acelera a recarga", () => {
    const { s, t1 } = setup();
    put(t1, 0, 0);
    run(s, 1);
    damage(s, t1, 60, 2);
    expect([t1.shield, t1.hp]).toEqual([0, P - 10]);
    t1.shield = 50; t1.shieldT = 0.05;
    run(s, 5);
    expect(t1.shield).toBe(0);
    t1.ammo = 0;
    put(t1, 28, -12);
    run(s, 1);
    run(s, 60);
    expect(t1.ammo).toBeCloseTo(1 / (CLASSES.prometheus.attack.reload * RULES.overclockFactor), 1);
  });
});

describe("placar e fim", () => {
  test("eliminação, assistência, renascimento e proteção", () => {
    const { s, t1, t2 } = setup();
    const t3 = addTank(s, { id: 3, cls: "lambda" });
    damage(s, t2, 10, 3);
    damage(s, t2, 999, 1);
    expect([t1.score, t1.kills, t3.assists, t2.deaths]).toEqual([1, 1, 1, 1]);
    run(s, ticks(2.9));
    expect(t2.alive).toBe(false);
    run(s, ticks(0.2));
    expect([t2.alive, t2.hp]).toEqual([true, D]);
    damage(s, t2, 50, 1);
    expect(t2.hp).toBe(D);
    run(s, 1, 2, { fire: true });
    damage(s, t2, 50, 1);
    expect(t2.hp).toBe(D - 50);
  });
  test("assistência expira em 5 s", () => {
    const { s, t2 } = setup();
    const t3 = addTank(s, { id: 3, cls: "lambda" });
    damage(s, t2, 10, 3);
    run(s, ticks(5.1));
    damage(s, t2, 999, 1);
    expect(t3.assists).toBe(0);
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
  for (let i = 0; i < 12; i++) addTank(s, { id: i, cls: "lambda", team: i % 2 });
  for (const t of s.tanks) expect(t.x < 0 ? 0 : 1).toBe(t.team);
  expect(new Set(s.tanks.map((t) => `${t.x},${t.z}`)).size).toBe(12);
});
