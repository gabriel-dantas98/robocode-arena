/** Predição do próprio tanque e interpolação dos demais. Sem DOM nem rede: testável em isolamento. */
import { CLASSES, DT, MAPS, RULES, TICK_RATE, type MapId } from "../shared/content";
import { BULLET_KINDS, decodeBody, decodeTank, FLAG, type NetTank, type SnapMsg } from "../shared/protocol";
import { advance, blockAt, collide, controlTank, muzzle, separate, angleDiff, volley, type Acts, type Body, type Bullet, type BulletKind, type Field, type Input, type SimEvent, type World } from "../shared/sim";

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
  shots = new Shots();
  /** Segundos entre enviar uma entrada e ver o servidor respondê-la. */
  lag = 0.1;
  private sent = new Map<number, number>();

  constructor() { this.setMap("datacenter"); }
  setMap(id: MapId) { this.world = { map: MAPS[id], crates: MAPS[id].crates.map(() => ({ hp: 1 })) }; this.shots.reset(); }
  reset() { this.shots.reset(); this.sent.clear(); this.body = null; this.pending = []; this.ox = this.oz = 0; }

  private advance(i: Input): Acts {
    const b = this.body!;
    const acts = controlTank(this.world, b, i);
    if (b.leapT <= 0) for (const o of this.others) if (separate(b, { ...o }, 0.5)) collide(this.world, b, CLASSES[b.cls].radius);
    return acts;
  }
  push(i: Input, now = 0): Acts | null {
    if (!this.body?.alive) return null;
    this.prev = { x: this.body.x, z: this.body.z };
    this.pending.push(i);
    this.sent.set(i.seq, now);
    if (this.pending.length > 180) this.pending.shift();
    const acts = this.advance(i);
    return acts;
  }
  reconcile(s: SnapMsg, now = 0) {
    const at = this.sent.get(s.a);
    if (at !== undefined) {
      this.lag += (Math.min(0.5, now - at) - this.lag) * 0.1;
      for (const seq of this.sent.keys()) if (seq <= s.a) this.sent.delete(seq);
    }
    for (let i = 0; i < this.world.crates.length; i++) this.world.crates[i].hp = s.C[i] === "1" ? 1 : 0;
    if (!s.me) return this.reset();
    const next = decodeBody(s.me);
    const old = this.body, fired = next.shotN;
    this.body = next;
    if (!next.alive || !old?.alive) {
      this.pending = [];
      this.ox = this.oz = 0;
      this.prev = { x: next.x, z: next.z };
      this.shots.reconcile(s, fired, fired);
      return;
    }
    this.pending = this.pending.filter((i) => i.seq > s.a);
    for (const i of this.pending) this.advance(i);
    this.shots.reconcile(s, fired, next.shotN);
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

type Shot = { b: Bullet; /** Ritmo do voo: mais lento, para chegar ao fim junto com o do servidor. */ rate: number; held: boolean };
type Foe = Other & { id: number };

/**
 * Projéteis do próprio jogador, desenhados no instante do disparo.
 * Quem decide acertos é o servidor: aqui só se antecipa o voo, e cada estado recebido confirma ou apaga.
 */
export class Shots {
  list: Shot[] = [];
  blocks: { x: number; z: number; r: number; tag: number; ttl: number }[] = [];
  private known = new Set<number>();
  private echoes: { k: string; x: number; z: number; ttl: number }[] = [];
  private ids = { nextId: 1 };
  /** Caixas que um tiro perfurante já atravessou aqui, até o servidor confirmar. */
  private drilled = new Map<number, number>();

  reset() { this.list = []; this.blocks = []; this.known.clear(); this.echoes = []; this.drilled.clear(); }
  private field(w: World): { s: Field; w: World } {
    // Caixas indestrutíveis: só o servidor quebra.
    const crates = w.crates.map((c, i) => ({ hp: c.hp > 0 && !this.drilled.has(i) ? 1e9 : 0, t: 0 }));
    return { s: { events: [], crates, tanks: [], pods: [], over: false, tick: 0, teamScore: [0, 0] }, w: { map: w.map, crates } };
  }
  fire(world: World, body: Body, me: { id: number; team: number }, dist: number, lag: number): SimEvent[] {
    if (body.cls === "terraform") { this.blocks.push({ ...blockAt(world, body, dist), tag: body.shotN * 16, ttl: 1 }); return []; }
    const { s, w } = this.field(world);
    for (const b of volley(this.ids, { ...body, ...me })) {
      this.known.add(b.tag);
      if (this.known.size > 400) this.known.delete(this.known.values().next().value!);
      if (this.fly(s, w, b, muzzle(body))) this.list.push({ b, rate: b.life / (b.life + lag), held: false });
    }
    return this.note(s.events);
  }
  private fly(s: Field, w: World, b: Bullet, dist: number) {
    if (!b.drill) return advance(s, w, b, dist);
    const whole = w.crates.map((c) => c.hp > 0);
    w.crates.forEach((c, i) => { if (whole[i]) c.hp = 1; });
    const alive = advance(s, w, b, dist);
    w.crates.forEach((c, i) => { if (whole[i]) { if (c.hp > 0) c.hp = 1e9; else this.drilled.set(i, 0.6); } });
    return alive;
  }
  private note(events: SimEvent[]) {
    const out = events.filter((e) => e.k === "puff" || e.k === "bounce");
    for (const e of out) if ("x" in e) this.echoes.push({ k: e.k, x: e.x, z: e.z, ttl: 1.2 });
    return out;
  }
  /** Avança o voo e devolve os efeitos de parede para mostrar agora. */
  update(dt: number, world: World, foes: Foe[]): SimEvent[] {
    for (const e of this.echoes) e.ttl -= dt;
    for (const [i, t] of this.drilled) if (t > dt) this.drilled.set(i, t - dt); else this.drilled.delete(i);
    this.echoes = this.echoes.filter((e) => e.ttl > 0);
    for (const b of this.blocks) b.ttl -= dt;
    this.blocks = this.blocks.filter((b) => b.ttl > 0);
    if (!this.list.length) return [];
    const { s, w } = this.field(world);
    this.list = this.list.filter((o) => {
      const { b } = o, t = dt * o.rate;
      b.life -= t;
      if (b.life <= 0) return false;
      if (o.held) return true;
      if (!this.fly(s, w, b, Math.hypot(b.vx, b.vz) * t)) return false;
      if (b.kind === "span") return true;
      // Encostou em um inimigo na tela: some e espera o servidor dizer se acertou.
      const hit = foes.find((f) => f.id !== b.skip && Math.hypot(f.x - b.x, f.z - b.z) < CLASSES[f.cls].radius + RULES.bulletRadius);
      if (hit) { o.held = true; b.skip = hit.id; }
      return true;
    });
    return this.note(s.events);
  }
  /** `fired`: último disparo que o servidor já fez. `expected`: o que ainda se prevê com as entradas pendentes. */
  reconcile(m: SnapMsg, fired: number, expected: number) {
    const live = new Map(m.B.filter((b) => b[7] > 0).map((b) => [b[5] + ":" + b[7], b]));
    this.list = this.list.filter((o) => {
      const { b } = o, n = b.tag >> 4;
      if (n > expected) { this.known.delete(b.tag); return false; }
      if (n > fired) return true;
      const r = live.get(b.owner + ":" + b.tag);
      if (!r) return false;
      if (!o.held) return true;
      // Errou: o do servidor já passou do ponto de contato, então o voo continua dali.
      const x = r[1] / 100, z = r[2] / 100, vx = r[3] / 10, vz = r[4] / 10;
      if ((x - b.x) * vx + (z - b.z) * vz > 0.3 * Math.hypot(vx, vz)) { o.held = false; Object.assign(b, { x, z, vx, vz }); }
      return true;
    });
    this.blocks = this.blocks.filter((b) => b.tag >> 4 <= expected);
  }
  /** Tira do quadro os do servidor que já aparecem previstos e junta os previstos. */
  merge(bullets: ViewBullet[], me: number): ViewBullet[] {
    const out = bullets.filter((b) => b.owner !== me || !this.known.has(b.tag));
    for (const { b, held } of this.list) if (!held) out.push({ id: -b.tag, x: b.x, z: b.z, vx: b.vx, vz: b.vz, owner: b.owner, kind: b.kind, tag: b.tag });
    return out;
  }
  mergeBlocks(zones: ViewZone[], me: number): ViewZone[] {
    this.blocks = this.blocks.filter((b) => !zones.some((z) => z.owner === me && Math.hypot(z.x - b.x, z.z - b.z) < 0.3));
    return [...zones, ...this.blocks.map((b) => ({ id: -b.tag, x: b.x, z: b.z, r: b.r, f: 1, owner: me }))];
  }
  /** O efeito vindo do servidor já foi mostrado na previsão? */
  echo(e: SimEvent): boolean {
    if (e.k !== "puff" && e.k !== "bounce") return false;
    const i = this.echoes.findIndex((o) => o.k === e.k && Math.hypot(o.x - e.x, o.z - e.z) < 1.6);
    if (i >= 0) this.echoes.splice(i, 1);
    return i >= 0;
  }
}

export type ViewBullet = { id: number; x: number; z: number; vx: number; vz: number; owner: number; kind: BulletKind; tag: number };
export type ViewZone = { id: number; x: number; z: number; r: number; f: number; owner: number };
export type ViewPod = { id: number; x: number; z: number; a: number; hp: number; owner: number };
export type Sample = { tanks: NetTank[]; bullets: ViewBullet[]; zones: ViewZone[]; pods: ViewPod[]; crates: string; pickups: string; time: number };

const DELAY = 0.1;
const unpackBullet = (b: SnapMsg["B"][number]): ViewBullet =>
  ({ id: b[0], x: b[1] / 100, z: b[2] / 100, vx: b[3] / 10, vz: b[4] / 10, owner: b[5], kind: BULLET_KINDS[b[6]], tag: b[7] });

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
