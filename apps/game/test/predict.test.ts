import { expect, test } from "bun:test";
import { Interpolator, Predictor } from "../src/client/predict";
import { nextInput } from "../src/server/room";
import { encodeBody, encodeShared, quantize, type SnapMsg } from "../src/shared/protocol";
import { addTank, createState, idleInput, random, step, type Input } from "../src/shared/sim";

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
