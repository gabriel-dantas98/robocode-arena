import { expect, test } from "bun:test";
import { Interpolator, Predictor } from "../src/client/predict";
import { nextInput } from "../src/server/room";
import { encodeBody, encodeShared, quantize, type SnapMsg } from "../src/shared/protocol";
import { CLASS_IDS } from "../src/shared/content";
import { addTank, createState, idleInput, random, step, type Input, type SimEvent } from "../src/shared/sim";

/** Canal ordenado, como TCP: uma mensagem atrasada segura as seguintes. */
function channel<T>(rng: { rng: number }, delay: number) {
  const q: { at: number; m: T }[] = [];
  let last = 0;
  return {
    send(now: number, m: T) {
      let d = delay + (random(rng) - 0.5) * 0.02;
      if (random(rng) < 0.02) d += 0.2;
      last = Math.max(last, now + d);
      q.push({ at: last, m });
    },
    recv(now: number) { const out: T[] = []; while (q.length && q[0].at <= now) out.push(q.shift()!.m); return out; },
  };
}

for (const rtt of [100, 160]) test(`predição converge com ${rtt} ms de ida e volta, variação e atrasos`, () => {
  const rng = { rng: 42 };
  const s = createState({ mode: "ffa", seed: 3 });
  const tank = addTank(s, { id: 1, cls: "lambda" });
  addTank(s, { id: 2, cls: "docker" });
  const member = { queue: [] as Input[], last: idleInput(), ack: 0 };
  const up = channel<Input[]>(rng, rtt / 2000), down = channel<SnapMsg>(rng, rtt / 2000);
  const p = new Predictor(), it = new Interpolator();
  const fixes: number[] = [];
  let batch: Input[] = [], seq = 0, mx = 0, mz = 0;
  for (let k = 0; k < 60 * 40; k++) {
    const now = k / 60;
    for (const b of up.recv(now)) member.queue.push(...b);
    step(s, new Map([[1, nextInput(member)]]));
    s.events = [];
    if (k % 2 === 0) down.send(now, { ...encodeShared(s), a: member.ack, me: encodeBody(tank), w: 0 });
    for (const m of down.recv(now)) { it.add(m, now); p.reconcile(m); if (k > 120) fixes.push(p.correction); }
    if (k % 25 === 0) { const a = random(rng) * 7; mx = Math.cos(a); mz = Math.sin(a); }
    const stop = k > 60 * 38;
    const i = quantize({ ...idleInput(1), seq: ++seq, mx: stop ? 0 : mx, mz: stop ? 0 : mz, dash: !stop && k % 200 === 0 });
    p.push(i);
    batch.push(i);
    if (batch.length === 2) { up.send(now, batch); batch = []; }
    if (k > 60) expect(it.sample(now)!.tanks.length).toBe(2);
  }
  fixes.sort((a, b) => a - b);
  const at = (f: number) => fixes[Math.floor(fixes.length * f)];
  console.log(rtt, "ms, correção (u): p50", at(0.5).toFixed(4), "p95", at(0.95).toFixed(3), "máx", at(0.9999).toFixed(2));
  expect(at(0.5)).toBeLessThan(0.02);
  expect(at(0.95)).toBeLessThan(0.5);
  expect(Math.hypot(p.body!.x - tank.x, p.body!.z - tank.z)).toBeLessThan(0.01);
});

for (const cls of CLASS_IDS) for (const level of [1, 3]) test(`tiro previsto aparece na hora e termina junto com o do servidor: ${cls} v${level}`, () => {
  const rng = { rng: 9 }, rtt = 180;
  const s = createState({ mode: "ffa", seed: 5 });
  const tank = addTank(s, { id: 1, cls });
  tank.level = level;
  const enemy = addTank(s, { id: 2, cls: "docker" });
  const member = { queue: [] as Input[], last: idleInput(), ack: 0 };
  const up = channel<Input[]>(rng, rtt / 2000), down = channel<SnapMsg>(rng, rtt / 2000);
  const p = new Predictor(), it = new Interpolator();
  p.setMap(s.map);
  let batch: Input[] = [], shots = 0, late = 0, walls = 0, echoed = 0, twins = 0, sparks = 0;
  const events: { at: number; e: SimEvent }[] = [];
  const fired = new Set<number>(), shown = new Set<number>();
  for (let k = 0; k < 60 * 30; k++) {
    const now = k / 60;
    for (const b of up.recv(now)) member.queue.push(...b);
    enemy.hp = 1e6; tank.hp = 1e6;
    step(s, new Map([[1, nextInput(member)]]));
    for (const b of s.bullets) if (b.owner === 1 && b.tag) fired.add(b.tag);
    // Como no jogo: os eventos viajam e esperam a interpolação. As camadas do Docker não são previstas.
    for (const e of s.events) if (e.k === "puff" || e.k === "bounce") events.push({ at: now + rtt / 2000 + 0.1, e });
    while (events.length && events[0].at <= now) { walls++; if (p.shots.echo(events.shift()!.e)) echoed++; }
    s.events = [];
    if (k % 2 === 0) down.send(now, { ...encodeShared(s), a: member.ack, me: encodeBody(tank), w: 0 });
    for (const m of down.recv(now)) { it.add(m, now); p.reconcile(m, now); }
    const i = quantize({ ...idleInput((k / 40) % 6), seq: k + 1, mx: Math.cos(k / 70), mz: Math.sin(k / 50), fire: k > 90 && k < 60 * 28, dist: 9 });
    const acts = p.push(i, now), view = it.sample(now);
    if (acts?.shot) {
      shots++;
      const wall = p.shots.fire(p.world, p.body!, { id: 1, team: -1 }, i.dist, p.lag);
      sparks += wall.length;
      if (!p.shots.list.some((o) => o.b.tag >> 4 === p.body!.shotN) && !p.shots.blocks.length && !wall.length) late++;
    }
    sparks += p.shots.update(1 / 60, p.world, view?.tanks.filter((t) => t.id === 2) ?? []).length;
    const drawn = p.shots.merge(view?.bullets ?? [], 1).filter((b) => b.owner === 1 && b.tag);
    for (const b of drawn) shown.add(b.tag);
    twins += drawn.length - new Set(drawn.map((b) => b.tag)).size;
    batch.push(i);
    if (batch.length === 2) { up.send(now, batch); batch = []; }
  }
  console.log(cls, level, { shots, walls, sparks, echoed, lag: Math.round(p.lag * 1000) });
  expect(shots).toBeGreaterThan(8);
  expect(late).toBe(0);
  expect(twins).toBe(0);
  expect(p.shots.list.length + p.shots.blocks.length).toBe(0);
  expect(p.body!.shotN).toBe(tank.shotN);
  // Todo projétil que o servidor criou foi visto pelo jogador.
  expect([...fired].filter((t) => !shown.has(t)).length).toBeLessThanOrEqual(fired.size * 0.03);
  // Faísca prevista e depois repetida pelo servidor: precisa ser rara. A não prevista aparece uma vez, vinda do servidor.
  expect(sparks - echoed).toBeLessThanOrEqual(Math.max(3, sparks * 0.2));
});
