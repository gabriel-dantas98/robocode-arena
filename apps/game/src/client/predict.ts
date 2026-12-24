/** Predição do próprio tanque e interpolação dos demais. Sem DOM nem rede: testável em isolamento. */
import { CLASSES, DT, MAPS, TICK_RATE, type MapId } from "../shared/content";
import { BULLET_KINDS, decodeBody, decodeTank, FLAG, type NetTank, type SnapMsg } from "../shared/protocol";
import { collide, controlTank, separate, angleDiff, type Acts, type Body, type BulletKind, type Input, type World } from "../shared/sim";

type Other = { x: number; z: number; cls: Body["cls"] };

export class Predictor {
  body: Body | null = null;
  /** Diferença visual que ainda está sendo suavizada. */
  ox = 0;
  oz = 0;
  /** Tamanho da última correção, para diagnóstico e testes. */
  correction = 0;
  private prev = { x: 0, z: 0 };
  private pending: Input[] = [];
  world!: World;
  others: Other[] = [];

  constructor() { this.setMap("datacenter"); }
  setMap(id: MapId) { this.world = { map: MAPS[id], crates: MAPS[id].crates.map(() => ({ hp: 1 })) }; }
  reset() { this.body = null; this.pending = []; this.ox = this.oz = 0; }

  private advance(i: Input): Acts {
    const b = this.body!;
    const acts = controlTank(this.world, b, i);
    if (b.leapT <= 0) for (const o of this.others) if (separate(b, { ...o }, 0.5)) collide(this.world, b, CLASSES[b.cls].radius);
    return acts;
  }
  push(i: Input): Acts | null {
    if (!this.body?.alive) return null;
    this.prev = { x: this.body.x, z: this.body.z };
    this.pending.push(i);
    if (this.pending.length > 180) this.pending.shift();
    const acts = this.advance(i);
    return acts;
  }
  reconcile(s: SnapMsg) {
    for (let i = 0; i < this.world.crates.length; i++) this.world.crates[i].hp = s.C[i] === "1" ? 1 : 0;
    if (!s.me) return this.reset();
    const next = decodeBody(s.me);
    const old = this.body;
    this.body = next;
    if (!next.alive || !old?.alive) {
      this.pending = [];
      this.ox = this.oz = 0;
      this.prev = { x: next.x, z: next.z };
      return;
    }
    this.pending = this.pending.filter((i) => i.seq > s.a);
    for (const i of this.pending) this.advance(i);
    const dx = old.x - next.x, dz = old.z - next.z;
    this.correction = Math.hypot(dx, dz);
    if (this.correction > 5) { this.ox = this.oz = 0; this.prev = { x: next.x, z: next.z }; return; }
    this.ox += dx; this.oz += dz;
    this.prev.x -= dx; this.prev.z -= dz;
  }
  /** Posição para desenhar; `alpha` é a fração até o próximo tick local. */
  view(alpha: number, dt: number) {
    const b = this.body!;
    const k = Math.exp(-dt * 14);
    this.ox *= k; this.oz *= k;
    return {
      x: this.prev.x + (b.x - this.prev.x) * alpha + this.ox,
      z: this.prev.z + (b.z - this.prev.z) * alpha + this.oz,
    };
  }
}

export type ViewBullet = { id: number; x: number; z: number; vx: number; vz: number; owner: number; kind: BulletKind };
export type ViewZone = { id: number; x: number; z: number; r: number; f: number; owner: number };
export type ViewPod = { id: number; x: number; z: number; a: number; hp: number; owner: number };
export type Sample = { tanks: NetTank[]; bullets: ViewBullet[]; zones: ViewZone[]; pods: ViewPod[]; crates: string; pickups: string; time: number };

const DELAY = 0.1;
const unpackBullet = (b: SnapMsg["B"][number]): ViewBullet =>
  ({ id: b[0], x: b[1] / 100, z: b[2] / 100, vx: b[3] / 10, vz: b[4] / 10, owner: b[5], kind: BULLET_KINDS[b[6]] });

export class Interpolator {
  private snaps: { k: number; msg: SnapMsg; tanks: Map<number, NetTank>; bullets: Map<number, ViewBullet> }[] = [];
  /** tick do servidor ≈ (relógio local + offset) * 60 */
  private offset: number | null = null;

  reset() { this.snaps = []; this.offset = null; }
  add(msg: SnapMsg, now: number) {
    const last = this.snaps.at(-1);
    if (last && msg.k < last.k) this.reset(); // partida nova
    const o = msg.k * DT - now;
    if (this.offset === null || Math.abs(o - this.offset) > 0.5) this.offset = o;
    else this.offset += (o - this.offset) * 0.05;
    this.snaps.push({
      k: msg.k, msg,
      tanks: new Map(msg.T.map((r) => [r[0], decodeTank(r)])),
      bullets: new Map(msg.B.map((b) => [b[0], unpackBullet(b)])),
    });
    if (this.snaps.length > 40) this.snaps.shift();
  }
  renderTick(now: number) { return (now + (this.offset ?? 0) - DELAY) * TICK_RATE; }
  sample(now: number): Sample | null {
    if (!this.snaps.length) return null;
    const at = this.renderTick(now);
    while (this.snaps.length > 2 && this.snaps[1].k <= at) this.snaps.shift();
    const a = this.snaps[0], b = this.snaps[1] ?? a;
    const f = b.k > a.k ? Math.max(0, Math.min(1, (at - a.k) / (b.k - a.k))) : 1;
    const tanks: NetTank[] = [];
    for (const [id, t] of b.tanks) {
      const p = a.tanks.get(id);
      // Teleporte e renascimento não deslizam pelo mapa.
      if (!p || !(p.flags & FLAG.alive) || !(t.flags & FLAG.alive) || Math.hypot(t.x - p.x, t.z - p.z) > 2.6) {
        tanks.push(f < 0.5 && p ? p : t);
        continue;
      }
      tanks.push({
        ...t, x: p.x + (t.x - p.x) * f, z: p.z + (t.z - p.z) * f,
        body: p.body + angleDiff(t.body, p.body) * f, turret: p.turret + angleDiff(t.turret, p.turret) * f,
      });
    }
    const bullets: ViewBullet[] = [];
    for (const [id, t] of b.bullets) {
      const p = a.bullets.get(id);
      if (p) bullets.push({ ...t, x: p.x + (t.x - p.x) * f, z: p.z + (t.z - p.z) * f });
      else if (f > 0.5) bullets.push(t);
    }
    const near = f < 0.5 ? a.msg : b.msg;
    return {
      tanks, bullets,
      zones: near.Z.map((z) => ({ id: z[0], x: z[1] / 100, z: z[2] / 100, r: z[3] / 100, f: z[4] / 100, owner: z[5] })),
      pods: near.U.map((p) => ({ id: p[0], x: p[1] / 100, z: p[2] / 100, a: p[3] / 1000, hp: p[4], owner: p[5] })),
      crates: b.msg.C, pickups: b.msg.P, time: a.msg.r,
    };
  }
}
