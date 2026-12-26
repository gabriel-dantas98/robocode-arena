/** IA dos bots: lê o estado, respeita linha de visão e devolve a mesma entrada de um jogador. */
import { BOT_LEVELS, CLASSES, DT, MAPS, RULES, maxHp, type BotLevel, type MapDef, type MapId } from "./content";
import {
  angleDiff, blocked, clearLine, enemies, hiddenFrom, idleInput, random, worldOf, type Input, type State, type Tank, type World,
} from "./sim";

type Pt = { x: number; z: number };

// ───────────────────────── navegação ─────────────────────────

class NavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly free: Uint8Array;
  constructor(readonly map: MapDef) {
    this.cols = map.hw * 2;
    this.rows = map.hd * 2;
    this.free = new Uint8Array(this.cols * this.rows);
    // As caixas contam como sólidas: se forem destruídas, a rota só deixa de ser a menor.
    const w: World = { map, crates: map.crates.map(() => ({ hp: 1 })) };
    for (let i = 0; i < this.free.length; i++) {
      const p = this.center(i);
      this.free[i] = blocked(w, p.x, p.z, 1.3) ? 0 : 1;
    }
  }
  center(i: number): Pt {
    return { x: (i % this.cols) + 0.5 - this.map.hw, z: Math.floor(i / this.cols) + 0.5 - this.map.hd };
  }
  /** Célula livre mais próxima do ponto. */
  cell(p: Pt): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(p.x + this.map.hw)));
    const cz = Math.max(0, Math.min(this.rows - 1, Math.floor(p.z + this.map.hd)));
    for (let r = 0; r < 8; r++) {
      let best = -1, bestD = Infinity;
      for (let z = cz - r; z <= cz + r; z++) {
        for (let x = cx - r; x <= cx + r; x++) {
          if (x < 0 || z < 0 || x >= this.cols || z >= this.rows) continue;
          const i = z * this.cols + x;
          if (!this.free[i]) continue;
          const c = this.center(i);
          const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
          if (d < bestD) { bestD = d; best = i; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  path(from: Pt, to: Pt): Pt[] {
    const start = this.cell(from), goal = this.cell(to);
    if (start < 0 || goal < 0) return [];
    const g = new Float32Array(this.free.length).fill(Infinity);
    const prev = new Int32Array(this.free.length).fill(-1);
    const done = new Uint8Array(this.free.length);
    const gx = goal % this.cols, gz = Math.floor(goal / this.cols);
    const h = (i: number) => {
      const dx = Math.abs((i % this.cols) - gx), dz = Math.abs(Math.floor(i / this.cols) - gz);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    const heap: [number, number][] = [[h(start), start]];
    g[start] = 0;
    while (heap.length) {
      const cur = heapPop(heap)[1];
      if (cur === goal) break;
      if (done[cur]) continue;
      done[cur] = 1;
      const x = cur % this.cols, z = Math.floor(cur / this.cols);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz;
          if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= this.cols || nz >= this.rows) continue;
          const n = nz * this.cols + nx;
          if (!this.free[n] || (dx && dz && (!this.free[z * this.cols + nx] || !this.free[nz * this.cols + x]))) continue;
          const cost = g[cur] + (dx && dz ? 1.414 : 1);
          if (cost >= g[n]) continue;
          g[n] = cost;
          prev[n] = cur;
          heapPush(heap, [cost + h(n), n]);
        }
      }
    }
    if (g[goal] === Infinity) return [];
    const out: Pt[] = [];
    for (let i = goal; i >= 0 && i !== start; i = prev[i]) out.push(this.center(i));
    return out.reverse();
  }
}
function heapPush(h: [number, number][], v: [number, number]): void {
  let i = h.push(v) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}
function heapPop(h: [number, number][]): [number, number] {
  const top = h[0], last = h.pop()!;
  if (!h.length) return top;
  h[0] = last;
  for (let i = 0; ;) {
    let m = i;
    for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c;
    if (m === i) return top;
    [h[m], h[i]] = [h[i], h[m]];
    i = m;
  }
}
const grids = new Map<MapId, NavGrid>();
const gridFor = (id: MapId) => {
  let g = grids.get(id);
  if (!g) grids.set(id, (g = new NavGrid(MAPS[id])));
  return g;
};

// ───────────────────────── decisão ─────────────────────────

export class Bot {
  private rng: { rng: number };
  private target = 0;
  private seenFor = 0;
  private lastSeen: Pt | null = null;
  /** Posição percebida do alvo, atualizada só a cada tempo de reação. */
  private seen = { x: 0, z: 0, vx: 0, vz: 0 };
  private seenT = 0;
  private aim = 0;
  private err = 0;
  private errT = 0;
  private strafe = 1;
  private strafeT = 0;
  private path: Pt[] = [];
  private pathT = 0;
  private goal: Pt | null = null;
  private stuckT = 0;
  private anchor: Pt = { x: 0, z: 0 };
  private wasAlive = false;
  private dodge: Pt | null = null;
  private dodgeT = 0;
  private zoneSeen = 0;
  private zoneMissed = new Set<number>();

  constructor(readonly level: BotLevel, seed: number) {
    this.rng = { rng: seed >>> 0 };
  }
  private rand(a: number, b: number) { return a + random(this.rng) * (b - a); }

  think(s: State, me: Tank): Input {
    const out = idleInput(this.aim);
    if (!me.alive) { this.wasAlive = false; return out; }
    if (!this.wasAlive) {
      this.wasAlive = true;
      this.aim = me.turret;
      this.target = 0; this.path = []; this.goal = null; this.lastSeen = null; this.seenFor = 0;
      this.anchor = { x: me.x, z: me.z };
    }
    const w = worldOf(s);
    const lv = BOT_LEVELS[this.level];
    const c = CLASSES[me.cls], full = maxHp(me);
    const smart = this.level !== "intern", pro = this.level === "senior";

    // Alvo: o inimigo visível mais próximo, com preferência por manter o atual.
    let foe: Tank | null = null, best = Infinity;
    for (const t of s.tanks) {
      if (!t.alive || !enemies(me, t)) continue;
      const d = Math.hypot(t.x - me.x, t.z - me.z);
      const cost = d * (t.id === this.target ? 0.7 : 1) + (pro ? t.hp * 0.05 : 0) + (t.protT > 0 ? 15 : 0);
      if (cost < best && d < 45 && clearLine(w, me.x, me.z, t.x, t.z) && !hiddenFrom(s, me, t)) { best = cost; foe = t; }
    }
    if (foe?.id !== this.target) { this.target = foe?.id ?? 0; this.seenFor = 0; this.seenT = 0; }
    if (foe) {
      this.seenFor += DT;
      this.seenT -= DT;
      if (this.seenT <= 0) {
        this.seen = { x: foe.x, z: foe.z, vx: foe.vx, vz: foe.vz };
        this.seenT = lv.reaction / 2;
      }
      this.lastSeen = { x: foe.x, z: foe.z };
    }

    // Mira
    const dist = foe ? Math.hypot(foe.x - me.x, foe.z - me.z) : 0;
    this.errT -= DT;
    if (this.errT <= 0) { this.err = (this.rand(-1, 1) * lv.error * Math.PI) / 180; this.errT = this.rand(0.3, 0.7); }
    let want = this.aim;
    if (foe) {
      const travel = c.attack.speed ? dist / c.attack.speed : RULES.blockDelay;
      const lead = smart ? travel + lv.reaction / 4 : 0;
      want = Math.atan2(this.seen.z + this.seen.vz * lead - me.z, this.seen.x + this.seen.vx * lead - me.x) + this.err;
    } else if (this.path.length) want = Math.atan2(this.path[0].z - me.z, this.path[0].x - me.x);
    const turn = (pro ? 11 : smart ? 8 : 5) * DT;
    this.aim += Math.max(-turn, Math.min(turn, angleDiff(want, this.aim)));
    out.aim = this.aim;
    out.dist = (foe && smart && !c.attack.speed ? Math.hypot(this.seen.x + this.seen.vx * RULES.blockDelay - me.x, this.seen.z + this.seen.vz * RULES.blockDelay - me.z) : dist) || 8;
    out.fire = !!foe && this.seenFor > lv.reaction && Math.abs(angleDiff(want, this.aim)) < 0.15 && dist < c.attack.range + 0.5;

    // Movimento
    const hurt = me.hp < full * 0.4;
    let mx = 0, mz = 0;
    const need = smart ? this.pickPickup(s, me, hurt, !!foe) : null;
    if (need) [mx, mz] = this.follow(s, me, need);
    else if (foe) {
      this.path = [];
      this.strafeT -= DT;
      if (this.strafeT <= 0) { this.strafe = this.rand(-1, 1) < 0 ? -1 : 1; this.strafeT = this.rand(0.7, 1.8); }
      const ux = (foe.x - me.x) / (dist || 1), uz = (foe.z - me.z) / (dist || 1);
      const range = pro && hurt ? c.range * 1.8 : c.range;
      const approach = Math.max(-1, Math.min(1, (dist - range) / 4));
      const side = this.level === "intern" ? 0.35 : 0.9;
      mx = ux * approach - uz * this.strafe * side;
      mz = uz * approach + ux * this.strafe * side;
      if (blocked(w, me.x + mx * 2.2, me.z + mz * 2.2, c.radius)) this.strafeT = Math.min(this.strafeT, 0.12);
    } else {
      const at = this.lastSeen;
      if (at && Math.hypot(at.x - me.x, at.z - me.z) > 2.5) this.goal = at;
      else {
        this.lastSeen = null;
        if (!this.goal || Math.hypot(this.goal.x - me.x, this.goal.z - me.z) < 3) {
          // Patrulha: quase sempre rumo a um inimigo, para a partida não esfriar.
          const foes = s.tanks.filter((t) => t.alive && enemies(me, t));
          const spots = MAPS[s.map].spawns;
          const pool: Pt[] = foes.length && this.rand(0, 1) < 0.75 ? foes : spots;
          const p = pool[Math.floor(this.rand(0, pool.length - 0.001))];
          this.goal = { x: p.x, z: p.z };
        }
      }
      [mx, mz] = this.follow(s, me, this.goal);
    }

    if (smart) {
      // Sai da área marcada pelo Terraform, quando percebe a tempo.
      for (const o of s.zones) if (o.id > this.zoneSeen) {
        this.zoneSeen = o.id;
        if (this.rand(0, 1) > (o.sup ? 0.9 : pro ? 0.6 : 0.22)) this.zoneMissed.add(o.id);
      }
      if (!s.zones.length) this.zoneMissed.clear();
      const z = s.zones.find((o) => !this.zoneMissed.has(o.id) && (o.team < 0 ? o.owner !== me.id : o.team !== me.team) && o.max - o.t > lv.reaction
        && Math.hypot(me.x - o.x, me.z - o.z) < o.r + c.radius);
      if (z) {
        const d = Math.hypot(me.x - z.x, me.z - z.z) || 1;
        mx = (me.x - z.x) / d; mz = (me.z - z.z) / d;
        if (blocked(w, me.x + mx * 1.5, me.z + mz * 1.5, c.radius)) [mx, mz] = [-mz, mx];
        out.dash = pro && z.r > 4;
      }
    }
    if (pro) {
      const d = this.threat(s, me);
      if (d) { this.dodge = d; this.dodgeT = 0.18; }
      this.dodgeT -= DT;
      if (this.dodge && this.dodgeT > 0) {
        mx = this.dodge.x; mz = this.dodge.z;
        out.dash ||= hurt && !!foe;
      }
    }
    // Destrava: sem progresso por 0,8 s, troca de rumo.
    this.stuckT += DT;
    if (this.stuckT > 0.8) {
      if (Math.hypot(me.x - this.anchor.x, me.z - this.anchor.z) < 0.6 && Math.hypot(mx, mz) > 0.3) {
        this.strafe *= -1; this.path = []; this.goal = null; this.lastSeen = null;
        const a = this.rand(-Math.PI, Math.PI);
        this.dodge = { x: Math.cos(a), z: Math.sin(a) };
        this.dodgeT = 0.4;
      }
      this.anchor = { x: me.x, z: me.z };
      this.stuckT = 0;
    }
    if (!pro && this.dodge && this.dodgeT > 0) { this.dodgeT -= DT; mx = this.dodge.x; mz = this.dodge.z; }

    if (foe && me.charge >= 1 && this.rand(0, 1) < (pro ? 0.25 : smart ? 0.04 : 0.006)) out.ability = this.wantsSuper(s, me, dist, me.hp / full);
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    out.mx = mx; out.mz = mz;
    return out;
  }

  private wantsSuper(s: State, me: Tank, dist: number, hp: number): boolean {
    switch (me.cls) {
      case "rust": return dist < 16 && hp < 0.85;
      case "go": return dist < 9;
      case "python": return dist > 4 && dist < RULES.leapRange && hp > 0.35;
      case "docker": return hp < 0.75;
      case "kubernetes": return dist < RULES.podRange + 2;
      case "terraform": return dist < CLASSES.terraform.attack.range;
      case "lambda": return dist > 7 || hp < 0.4;
      case "prometheus": return dist < 30;
      case "otel": return dist < 22;
    }
  }

  private pickPickup(s: State, me: Tank, hurt: boolean, fighting: boolean): Pt | null {
    let best: Pt | null = null, bestD = hurt ? 45 : fighting ? 7 : 16;
    MAPS[s.map].pickups.forEach((p, i) => {
      if (s.pickups[i] > 0) return;
      if (p.kind === "hotfix" ? me.hp > maxHp(me) - 30 : hurt) return;
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }

  private follow(s: State, me: Tank, to: Pt | null): [number, number] {
    if (!to) return [0, 0];
    this.pathT -= DT;
    const end = this.path[this.path.length - 1];
    if (!end || this.pathT <= 0 || Math.hypot(end.x - to.x, end.z - to.z) > 4) {
      this.path = gridFor(s.map).path(me, to);
      this.pathT = this.rand(1, 1.6);
      if (!this.path.length) this.path = [{ x: to.x, z: to.z }];
    }
    const w = worldOf(s), r = CLASSES[me.cls].radius;
    while (this.path.length > 1 && (Math.hypot(this.path[0].x - me.x, this.path[0].z - me.z) < 0.7
      || clearLine(w, me.x, me.z, this.path[1].x, this.path[1].z, r + 0.05))) this.path.shift();
    const p = this.path.length > 1 ? this.path[0] : to;
    const d = Math.hypot(p.x - me.x, p.z - me.z);
    return d < 0.2 ? [0, 0] : [(p.x - me.x) / d, (p.z - me.z) / d];
  }

  /** Direção de esquiva do projétil hostil mais urgente. */
  private threat(s: State, me: Tank): Pt | null {
    const r = CLASSES[me.cls].radius + 0.7;
    let best: Pt | null = null, soonest = 0.45;
    for (const b of s.bullets) {
      if (b.owner === me.id || (b.team >= 0 && b.team === me.team)) continue;
      const rx = me.x - b.x, rz = me.z - b.z;
      const v2 = b.vx * b.vx + b.vz * b.vz;
      const t = (rx * b.vx + rz * b.vz) / v2;
      if (t <= 0 || t > soonest) continue;
      const ox = rx - b.vx * t, oz = rz - b.vz * t;
      const miss = Math.hypot(ox, oz);
      if (miss > r) continue;
      soonest = t;
      const v = Math.sqrt(v2);
      best = miss > 0.05 ? { x: ox / miss, z: oz / miss } : { x: -b.vz / v, z: b.vx / v };
    }
    return best;
  }
}
