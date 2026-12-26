/** Bots do modo em primeira pessoa: navegam pelos dois andares e devolvem a mesma entrada de uma pessoa. */
import { angleDiff } from "../sim";
import { DT, type BotLevel } from "../content";
import { mapAt, routeIn, topOf } from "./live";
import { fireAt, FPS, FPS_BOTS, NADE, sightAt, WEAPON_IDS, WEAPONS, type FpsMap, type FpsPickup, type WeaponId } from "./content";
import { ammoOf, fpsMaxHp, idleFps, sees, stuck, type FpsInput, type FpsPlayer, type FpsState } from "./sim";

type Pt = { x: number; y: number; z: number };
const dy = (a: Pt, b: Pt) => a.y - b.y;
/** Ponto da grade; em uma barra móvel, a altura muda com o tempo. */
type Node = Pt & { bar?: number; /** Portal: quem anda até aqui atravessa. */ gate?: number };
type Step = { p: Node; jump: boolean };
type Edge = { to: number; cost: number; jump: boolean };

/** Pontos da grade ao alcance do fogo. */
const burning = new WeakMap<FpsMap, Uint8Array>();
function hotOf(m: FpsMap) {
  const base = m.base ?? m;
  let u = burning.get(base);
  if (!u) burning.set(base, (u = Uint8Array.from(navOf(m).nodes, (n) => +(n.y < m.fires!.top))));
  return u;
}

/** Grade de 1 m com um ponto por piso em que se cabe em pé. */
export class FpsNav {
  readonly nodes: Node[] = [];
  readonly edges: Edge[][] = [];
  private cells = new Map<number, number[]>();
  constructor(readonly map: FpsMap) {
    const { hw, hd } = map;
    for (let z = -hd; z < hd; z++) for (let x = -hw; x < hw; x++) {
      const cx = x + 0.5, cz = z + 0.5, list: number[] = [];
      const tops = new Set([0, ...map.solids.filter((s) => cx > s.x0 && cx < s.x1 && cz > s.z0 && cz < s.z1).map((s) => s.y1)]);
      for (const y of tops) if ((map.abyss ? y > map.abyss : y < 6) && !stuck(map, { x: cx, y, z: cz })) { list.push(this.nodes.length); const bar = map.movers?.findIndex((s) => s.kind === "bar" && s.y1 === y && cx > s.x0 && cx < s.x1 && cz > s.z0 && cz < s.z1) ?? -1; this.nodes.push({ x: cx, y, z: cz, ...(bar >= 0 && { bar }) }); }
      this.cells.set(this.key(x, z), list);
    }
    this.nodes.forEach((n, i) => {
      const out: Edge[] = [], x = Math.floor(n.x), z = Math.floor(n.z);
      const reach = (dx: number, dz: number) => (this.cells.get(this.key(x + dx, z + dz)) ?? []).filter((j) => {
        const dy = this.nodes[j].y - n.y;
        // Subir pulando exige espaço para a cabeça.
        return dy <= FPS.step || (dy <= 1.25 && !stuck(map, { ...n, y: n.y + dy + 0.05 }));
      });
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const j of reach(dx, dz)) {
        const dy = this.nodes[j].y - n.y;
        if (dy < -FPS.step && stuck(map, { x: this.nodes[j].x, y: n.y, z: this.nodes[j].z })) continue;
        out.push({ to: j, cost: 1 + (dy > FPS.step ? 2 : 0) + (dy < -1 ? 0.5 : 0), jump: dy > FPS.step });
      }
      const flat = (dx: number, dz: number) => (this.cells.get(this.key(x + dx, z + dz)) ?? []).find((j) => Math.abs(this.nodes[j].y - n.y) < 0.05);
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const j = flat(dx, dz);
        if (j !== undefined && flat(dx, 0) !== undefined && flat(0, dz) !== undefined) out.push({ to: j, cost: 1.414, jump: false });
      }
      for (const p of map.pads) if (Math.abs(n.y - (p.y ?? 0)) < 0.1 && Math.hypot(p.x - n.x, p.z - n.z) < 0.8) out.push({ to: this.near({ x: p.to[0], y: p.to[1], z: p.to[2] }), cost: 5, jump: false });
      this.edges.push(out);
    });
  }
  private key(x: number, z: number) { return (z + 100) * 1000 + x + 100; }
  near(p: Pt): number {
    const x = Math.floor(p.x), z = Math.floor(p.z);
    let best = -1, bestD = Infinity;
    for (let r = 0; r < 4 && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of this.cells.get(this.key(x + a, z + b)) ?? []) {
      const n = this.nodes[i], d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * (n.y > p.y + 0.6 ? 6 : 2);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  private doorway: number[] | null = null;
  /** Ponto da grade à frente de cada portal. */
  private doors() { return (this.doorway ??= this.map.portals!.map((p) => this.near({ x: p.x + Math.cos(p.yaw) * 1.1, y: p.y, z: p.z + Math.sin(p.yaw) * 1.1 }))); }
  /** Caminho mais curto, sem o ponto de partida. */
  path(from: Pt, to: Pt, shut?: Uint8Array, links?: number[]): Step[] {
    const a = this.near(from), b = this.near(to);
    if (a < 0 || b < 0 || a === b) return [];
    const goal = this.nodes[b], g = new Float32Array(this.nodes.length).fill(Infinity), prev = new Int32Array(this.nodes.length).fill(-1), leap = new Uint8Array(this.nodes.length);
    // Portais: da porta de entrada à de saída, conforme a rota de agora. Com eles, a distância em linha reta não serve de estimativa.
    const doors = links ? this.doors() : null, warp = new Map(doors?.map((d, k) => [d, doors[links![k]]])), by = new Map(doors?.map((d, k) => [d, k]));
    const h = (i: number) => doors ? 0 : Math.hypot(this.nodes[i].x - goal.x, this.nodes[i].z - goal.z);
    const heap: [number, number][] = [[h(a), a]];
    g[a] = 0;
    while (heap.length) {
      const [, i] = heap[0], end = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) { const l = 2 * k + 1, r = l + 1, c = r < heap.length && heap[r][0] < heap[l][0] ? r : l; if (c >= heap.length || heap[c][0] >= end[0]) break; heap[k] = heap[c]; k = c; }
        heap[k] = end;
      }
      if (i === b) break;
      const out = warp.has(i) ? [...this.edges[i], { to: warp.get(i)!, cost: 2, jump: false }] : this.edges[i];
      for (const e of out) {
        if (shut?.[e.to]) continue;
        const c = g[i] + e.cost;
        if (c >= g[e.to]) continue;
        g[e.to] = c; prev[e.to] = i; leap[e.to] = +e.jump;
        const it: [number, number] = [c + h(e.to), e.to];
        let k = heap.push(it) - 1;
        while (k) { const up = (k - 1) >> 1; if (heap[up][0] <= it[0]) break; heap[k] = heap[up]; k = up; }
        heap[k] = it;
      }
    }
    if (prev[b] < 0) return [];
    const out: Step[] = [];
    for (let i = b; i !== a; i = prev[i]) {
      out.push({ p: this.nodes[i], jump: !!leap[i] });
      if (warp.get(prev[i]) === i && Math.hypot(this.nodes[i].x - this.nodes[prev[i]].x, this.nodes[i].z - this.nodes[prev[i]].z) > 3) { const k = by.get(prev[i])!, p = this.map.portals![k]; out.push({ p: { x: p.x, y: p.y, z: p.z, gate: k }, jump: false }); }
    }
    return out.reverse();
  }
}
const navs = new Map<FpsMap, FpsNav>();
/** Em um mapa vivo, a grade é a do mapa sem pods; `shutOf` diz o que está tapado agora. */
export const navOf = (map: FpsMap) => { const m = map.base ?? map; let n = navs.get(m); if (!n) navs.set(m, (n = new FpsNav(barred(m)))); return n; };
/** Para a grade, as barras do gráfico ficam a 1 m; as partições não contam, porque `shutOf` as trata. */
const barred = (m: FpsMap): FpsMap => { const bars = m.movers?.filter((v) => v.kind === "bar").map((v) => ({ ...v, y1: 1 })); return bars?.length ? { ...m, movers: bars, solids: [...m.solids, ...bars] } : m; };
const shuts = new WeakMap<FpsMap, Uint8Array>();
export function shutOf(m: FpsMap): Uint8Array | undefined {
  if (!m.base) return undefined;
  let u = shuts.get(m);
  if (!u) { const pods = { ...m, solids: m.moving ? m.moving.filter((v) => v.kind === "gate" && v.y1 > 0.4) : m.solids.slice(m.base.solids.length) }; shuts.set(m, (u = Uint8Array.from(navOf(m).nodes, (n) => +stuck(pods, n)))); }
  return u;
}

/** Distância que cada arma prefere manter. */
const KEEP: Partial<Record<WeaponId, number>> = { rust: 4, prometheus: 1, docker: 8 };
/** O que usar de perto, a meia distância e de longe, em ordem de preferência. */
const PICK: WeaponId[][] = [["rust", "prometheus", "kubernetes", "python", "otel", "go"], ["kubernetes", "python", "docker", "otel", "go"], ["lambda", "otel", "python", "kubernetes", "go"]];
const choose = (me: FpsPlayer, d: number) => {
  // Entre 7 e 9 m e entre 11 e 14 m, continua com a que está na mão.
  const at = d < 7 ? 0 : d > 14 ? 2 : d >= 9 && d <= 11 ? 1 : -1, now = WEAPON_IDS[me.weapon];
  if (at < 0 && now !== "go" && ammoOf(me, me.weapon) > 0 && d < WEAPONS[now].range) return me.weapon;
  return WEAPON_IDS.indexOf(PICK[at < 0 ? 1 : at].find((w) => ammoOf(me, WEAPON_IDS.indexOf(w)) > 0)!);
};

/** Há onde pisar, ou parede, neste ponto? Só importa em mapas sem chão. */
const floor = (m: FpsMap, me: Pt, x: number, z: number) => m.solids.some((s) => x > s.x0 - 0.2 && x < s.x1 + 0.2 && z > s.z0 - 0.2 && z < s.z1 + 0.2 && s.y0 <= me.y + 0.6 && s.y1 > m.abyss!);

/** Inclinação que faz a granada cair no ponto, ou nulo se está perto ou longe demais. */
function lob(me: Pt, to: Pt): number | null {
  const d = Math.hypot(to.x - me.x, to.z - me.z), drop = to.y - me.y - FPS.eye;
  if (d < 6 || d > 20) return null;
  for (let a = -0.5; a < 0.8; a += 0.05) { const t = d / (Math.cos(a) * NADE.speed); if (t < NADE.fuse && (Math.sin(a) * NADE.speed + NADE.up) * t - (NADE.gravity / 2) * t * t >= drop) return a; }
  return null;
}

export class FpsBot {
  private rng: number;
  private foe = -1;
  private seenFor = 0;
  private lostFor = 9;
  private last: Pt | null = null;
  private route: Step[] = [];
  private planAt = 0;
  private goalAt = 0;
  private goal: Pt | FpsPickup | null = null;
  private side = 1;
  private sideAt = 0;
  private err = { a: 0, p: 0, at: 0 };
  private yaw = 0; private pitch = 0;
  private stillFor = 0;
  /** Pontos da grade que estão pegando fogo, ou quase. */
  private hot: Uint8Array | undefined;
  private wasHot = false;
  private fleeing = false;
  /** Última vez em que usou o olho do mapa. */
  private told = 0;
  private was: Pt = { x: 0, y: 0, z: 0 };

  constructor(private readonly level: BotLevel, seed: number) { this.rng = seed >>> 0; }
  private rand() { this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0; return this.rng / 4294967296; }

  think(s: FpsState, me: FpsPlayer): FpsInput {
    const i = idleFps(me.yaw), L = FPS_BOTS[this.level];
    if (!me.alive) { this.route = []; this.goal = null; this.foe = -1; this.yaw = me.yaw; return i; }
    if (s.tick - me.bornAt < 2) this.yaw = me.yaw;

    // Quem está à vista. O alvo atual tem preferência, para não ficar trocando.
    if ((s.tick + me.id) % 6 === 0 || this.foe >= 0) {
      let best: FpsPlayer | null = null, bestD = Infinity;
      for (const t of s.players) {
        if (t === me || !t.alive || t.protT > 0 || ((s.tick + me.id) % 6 !== 0 && t.id !== this.foe)) continue;
        const d = Math.hypot(t.x - me.x, t.y - me.y, t.z - me.z) * (t.id === this.foe ? 0.6 : 1);
        const front = Math.abs(angleDiff(Math.atan2(t.z - me.z, t.x - me.x), this.yaw)) < 1.3 || d < 7 || me.calmT < 1;
        if (d < bestD && front && sees(s.map, me, t)) { best = t; bestD = d; }
      }
      if (best) { if (best.id !== this.foe) this.seenFor = 0; this.foe = best.id; this.last = { x: best.x, y: best.y, z: best.z }; this.lostFor = 0; }
      else { this.foe = -1; this.seenFor = 0; }
    }
    this.lostFor += DT;
    // O oráculo abriu o olho: boa parte dos bots vai atrás do mais próximo, cada um com seu tempo de reação.
    if (s.map.sight && this.foe < 0 && (s.tick / 60) % s.map.sight.every > L.react && sightAt(s.map, s.tick) === "open") {
      const turn = Math.floor(s.tick / 60 / s.map.sight.every);
      if (turn !== this.told) {
        this.told = turn;
        const near = s.players.filter((t) => t !== me && t.alive).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
        if (near && this.rand() < 0.4 + 0.5 * L.strafe) { this.last = { x: near.x, y: near.y, z: near.z }; this.lostFor = 2; this.goal = null; }
      }
    }
    const foe = s.players.find((t) => t.id === this.foe && t.alive);
    // Incidente: quem está no chão sobe no que estiver mais perto. O estagiário só acredita quando já está queimando.
    const fire = fireAt(s.map, s.tick);
    this.hot = fire && (fire.hot || this.level !== "intern") ? hotOf(s.map) : undefined;
    const stay = !!this.hot && me.ground && me.y < s.map.fires!.top;
    if (stay && !this.fleeing) {
      const nodes = navOf(s.map).nodes;
      let best = -1, bestD = Infinity;
      for (let k = 0; k < nodes.length; k++) { const d = this.hot![k] ? Infinity : Math.hypot(nodes[k].x - me.x, nodes[k].z - me.z) + Math.abs(nodes[k].y - me.y) * 2; if (d < bestD) { bestD = d; best = k; } }
      if (best >= 0) { this.goal = nodes[best]; this.goalAt = s.tick + 60 * 4; this.planAt = 0; }
    }
    if (this.hot && !stay && !this.wasHot) this.planAt = 0;
    this.fleeing = stay; this.wasHot = !!this.hot;

    this.travel(s, me, !!foe);
    let dirX = 0, dirZ = 0;
    // Saiu de um portal: o resto da rota vale a partir daqui.
    if (Math.hypot(me.x - this.was.x, me.z - this.was.z) > 3) { const k = this.route.findIndex((r) => r.p.gate !== undefined); this.route = k >= 0 ? this.route.slice(k + 1) : []; this.planAt = this.route.length ? this.planAt : 0; this.was = { x: me.x, y: me.y, z: me.z }; }
    const step = this.route[0], next = step && step.p.bar !== undefined ? { jump: true, p: { ...step.p, y: topOf(s.map.base!, s.map.base!.movers![step.p.bar], s.tick) } } : step;
    if (next) {
      const dx = next.p.x - me.x, dz = next.p.z - me.z, d = Math.hypot(dx, dz);
      if (d < 0.45 && Math.abs(next.p.y - me.y) < 1 && next.p.gate === undefined) this.route.shift();
      else { dirX = dx / (d || 1); dirZ = dz / (d || 1); i.jump = next.jump && next.p.y > me.y + (next.p.bar === undefined ? 0.3 : 0.5) && d < 1.6; }
    }

    const ahead = { x: dirX, z: dirZ };
    let wantYaw = next ? Math.atan2(dirZ, dirX) : this.yaw, wantPitch = 0;
    if (foe) {
      this.seenFor += DT;
      const dx = foe.x - me.x, dz = foe.z - me.z, d = Math.hypot(dx, dz);
      if (s.tick > this.err.at) this.err = { a: (this.rand() - 0.5) * 2 * L.error, p: (this.rand() - 0.5) * 1.4 * L.error, at: s.tick + 20 + this.rand() * 25 };
      wantYaw = Math.atan2(dz, dx) + this.err.a;
      wantPitch = Math.atan2(foe.y + 1.05 - (me.y + FPS.eye), d) + this.err.p;
      if (s.tick > this.sideAt) { this.side = this.rand() < 0.5 ? -1 : 1; this.sideAt = s.tick + 25 + this.rand() * 50; }
      // Contorna o alvo sem abandonar o caminho.
      const ax = dx / (d || 1), az = dz / (d || 1), gun = WEAPON_IDS[me.weapon], keep = KEEP[gun] ?? 11, push = d > keep + 3 ? 0.5 : d < keep - 3 ? -0.8 : 0;
      // Indo buscar um item, segue o caminho e só ginga.
      const errand = (this.fleeing || (!!this.goal && "kind" in this.goal)) && !!next, go = errand ? 1 : 0.7, dodge = L.strafe * (errand ? 0.35 : 1);
      dirX = dirX * go + (-az * this.side + ax * (errand ? 0 : push)) * dodge;
      dirZ = dirZ * go + (ax * this.side + az * (errand ? 0 : push)) * dodge;
      const melee = !!WEAPONS[gun].arc;
      if (melee && Math.abs(dy(foe, me)) < 1.5) { dirX = ax - az * this.side * 0.35; dirZ = az + ax * this.side * 0.35; if (d > 4 && d < 8 && this.rand() < 0.04 * L.strafe) i.dash = true; }
      const off = Math.abs(angleDiff(wantYaw, this.yaw)) + Math.abs(wantPitch - this.pitch);
      // Rajadas de 0,6 s com 0,4 s de pausa.
      const burst = gun !== "go" || (s.tick + me.id * 13) % 60 < 36;
      i.fire = burst && this.seenFor > L.react && off < (melee ? 0.6 : me.charge > 0 || me.warmT > 0 ? 0.3 : 0.1) && d < WEAPONS[gun].range;
      if (this.level === "senior" && me.calmT < 0.3 && this.rand() < 0.03) i.dash = true;
      i.weapon = choose(me, d);
    } else i.weapon = this.lostFor < 4 && ammoOf(me, me.weapon) > 0 ? me.weapon : choose(me, 10);
    // Mapa sem chão: antes de pisar fora, volta à rota ou ao piso mais próximo.
    // No ar, só pensa em onde vai cair.
    if (s.map.abyss && !me.ground && next) { const l = Math.hypot(ahead.x, ahead.z) || 1; [dirX, dirZ] = [ahead.x / l, ahead.z / l]; }
    if (s.map.abyss && me.ground) {
      const step = (x: number, z: number) => { const l = Math.hypot(x, z) || 1; return floor(s.map, me, me.x + me.vx * 0.12 + (x / l) * 0.6, me.z + me.vz * 0.12 + (z / l) * 0.6); };
      if (!step(dirX, dirZ)) {
        const home = navOf(s.map).nodes[navOf(s.map).near(me)];
        [dirX, dirZ] = next && step(ahead.x, ahead.z) ? [ahead.x, ahead.z] : home ? [home.x - me.x, home.z - me.z] : [0, 0];
        this.side = -this.side;
      }
      const l = Math.hypot(dirX, dirZ) || 1;
      if (i.dash && [1.5, 3, 4.5, 5.5].some((d) => !floor(s.map, me, me.x + (dirX / l) * d, me.z + (dirZ / l) * d))) i.dash = false;
    }
    const k = 1 - Math.exp(-L.turn * DT);
    this.yaw += angleDiff(wantYaw, this.yaw) * k;
    this.pitch += (wantPitch - this.pitch) * k;
    i.yaw = this.yaw;
    i.pitch = this.pitch;
    const c = Math.cos(i.yaw), n = Math.sin(i.yaw), len = Math.max(1, Math.hypot(dirX, dirZ));
    i.mf = (dirX * c + dirZ * n) / len;
    i.ms = (-dirX * n + dirZ * c) / len;

    // Granada: em quem está à vista, ou onde alguém acabou de se esconder.
    const spot = foe && this.seenFor > L.react ? foe : !foe && this.lostFor > 0.25 && this.lostFor < 1.5 ? this.last : null;
    if (spot && me.nades > 0 && me.nadeCd <= 0 && this.rand() < (foe ? 0.006 : 0.02) * L.strafe) {
      const throwAt = lob(me, spot);
      if (throwAt !== null) { i.nade = true; i.yaw = Math.atan2(spot.z - me.z, spot.x - me.x) + (this.rand() - 0.5) * L.error; i.pitch = throwAt; }
    }

    // Preso em um canto: pula e refaz a rota.
    this.stillFor = (dirX || dirZ) && Math.hypot(me.x - this.was.x, me.z - this.was.z) < 0.02 ? this.stillFor + DT : 0;
    this.was = { x: me.x, y: me.y, z: me.z };
    if (this.stillFor > 0.4) { i.jump = true; this.side = -this.side; }
    if (this.stillFor > 1) { this.route = []; this.goal = null; this.stillFor = 0; }
    return i;
  }

  private travel(s: FpsState, me: FpsPlayer, fighting: boolean) {
    const nav = navOf(s.map);
    if (!this.goal && s.tick < this.planAt) return;
    if (!this.goal || s.tick > this.goalAt || Math.hypot(this.goal.x - me.x, this.goal.z - me.z) < 1) {
      this.goalAt = s.tick + 60 * 8;
      const open = s.map.pickups.filter((_, i) => s.pickups[i] <= 0), near = (l: typeof open) => l.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      const health = me.hp < fpsMaxHp(me.level) * 0.5 ? near(open.filter((p) => p.kind === "health")) : undefined;
      const gun = this.rand() < 0.75 ? (this.rand() < 0.5 ? near : (l: typeof open) => l[Math.floor(this.rand() * l.length)])(open.filter((p) => p.kind !== "health" && !ammoOf(me, WEAPON_IDS.indexOf(p.kind)) && (p.kind !== "lambda" || this.rand() < 0.7))) : undefined;
      const hunt = this.last && this.lostFor < 6 ? this.last : null;
      this.goal = health ?? (WEAPONS[WEAPON_IDS[me.weapon]].arc ? hunt : null) ?? (this.rand() < 0.5 ? gun : undefined) ?? (fighting ? null : hunt) ?? gun ?? nav.nodes[Math.floor(this.rand() * nav.nodes.length)];
      this.planAt = 0;
    }
    if (s.tick >= this.planAt && me.ground) {
      this.planAt = s.tick + 70 + Math.floor(this.rand() * 30);
      // Fora do fogo, não entra nele; dentro, o caminho até a saída passa por onde der.
      const hot = this.fleeing ? undefined : this.hot, blocked = shutOf(s.map);
      this.route = nav.path(me, this.goal, hot ?? blocked, s.map.portals && routeIn(s.tick) > 2 ? s.map.links : undefined);
      // Sem caminho agora: tenta outro destino daqui a pouco.
      if (!this.route.length) { this.goal = null; this.planAt = s.tick + 12; }
    }
  }
}
