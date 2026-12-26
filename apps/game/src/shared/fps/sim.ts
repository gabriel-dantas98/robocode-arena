/** Simulação em primeira pessoa. O movimento e os tiros são os mesmos no navegador e no servidor. */
import { DT, LEVEL_XP, MAX_LEVEL, MODES } from "../content";
import { fireAt, inFire, FPS, LADDER, NADE, rungOf, WEAPON_IDS, WEAPONS, type FpsMap, type FpsMapId, type Solid } from "./content";
import { FPS_MAPS } from "./maps";
import { mapAt, portalFor, PORTAL, beside, through } from "./live";
import { liveMap, POD, startPods, stepPods } from "./pods";

export type FpsInput = {
  seq: number;
  /** Frente e lado, no referencial de quem joga. */
  mf: number; ms: number; yaw: number; pitch: number;
  fire: boolean; jump: boolean; dash: boolean; /** Lança uma granada. */ nade: boolean;
  /** Arma pedida: índice em `WEAPON_IDS`. */ weapon: number;
  /** Tick do servidor que estava na tela; é nele que o tiro é conferido. */ view: number;
};
export const idleFps = (yaw = 0): FpsInput => ({ seq: 0, mf: 0, ms: 0, yaw, pitch: 0, fire: false, jump: false, dash: false, nade: false, weapon: 0, view: 0 });

/** Tudo o que o navegador prevê. */
export type FpsBody = {
  alive: boolean; level: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; pitch: number;
  ground: boolean; dashT: number; dashCd: number; dashX: number; dashZ: number;
  weapon: number; switchT: number; cd: number; charge: number; warmT: number; /** Munição de cada arma, na ordem de `WEAPON_IDS`. */ ammo: number[]; protT: number;
  /** Gun Game: índice da arma imposta, mais 1; 0 deixa escolher. */ lock: number;
  /** Granadas na mão, espera até a próxima e quantas já lançou. */ nades: number; nadeCd: number; nadeN: number;
  /** Tiros dados: semeia a dispersão, igual nos dois lados. */ shotN: number;
};
export type FpsPlayer = FpsBody & {
  id: number; hp: number; respawnT: number; calmT: number; bornAt: number;
  score: number; kills: number; deaths: number; assists: number; dealt: number; streak: number; bestStreak: number; shots: number; hits: number;
  xp: number; minor: number; patch: number; hurtBy: { id: number; tick: number }[];
  /** Posições recentes, da mais velha à mais nova. */ past: { k: number; x: number; y: number; z: number }[];
};
export type FpsEvent =
  | { k: "shot"; id: number; n: number; w: number; x: number; y: number; z: number; yaw: number; pitch: number }
  | { k: "hit"; id: number; by: number; d: number; head: boolean; x: number; y: number; z: number }
  | { k: "kill"; id: number; by: number; as: number[]; /** Arma; -1 é a granada, -2 a queda do mapa e -3 o fogo. */ w: number; head: boolean; x: number; y: number; z: number }
  /** Granada lançada, com a velocidade: cada navegador refaz o voo. */
  | ({ k: "nade"; id: number; n: number } & Flight)
  | { k: "boom"; id: number; n: number; x: number; y: number; z: number }
  | { k: "spawn"; id: number }
  | { k: "pickup"; id: number; i: number }
  | { k: "dash"; id: number; x: number; y: number; z: number }
  | { k: "pad"; id: number; x: number; y: number; z: number }
  /** Atravessou um portal e saiu neste ponto. */
  | { k: "warp"; id: number; from: number; to: number; x: number; y: number; z: number }
  | { k: "level"; id: number; level: number }
  /** Gun Game: passou para a arma `w`. */
  | { k: "gun"; id: number; w: number }
  /** Mapa vivo: um node saiu do ar ou voltou. */
  | { k: "node"; i: number; ready: boolean }
  | { k: "overtime" };
export type FpsState = {
  /** Gun Game. */ guns: boolean;
  map: FpsMap; tick: number; time: number; goal: number; overtime: boolean; over: boolean; winner: number;
  players: FpsPlayer[]; /** Segundos até voltar; 0 é disponível. */ pickups: number[]; events: FpsEvent[]; rng: number;
  nades: (Flight & { id: number; n: number; /** Segundos até explodir. */ t: number })[];
  /** Pods de pé, segundos até a próxima mudança, trocas feitas e o node fora do ar (-1: nenhum). */ cluster: { pods: string; t: number; rolls: number; node: number };
};

export function createFps(o: { seed: number; duration?: number; goal?: number; mode?: "fps" | "gungame"; map?: FpsMapId }): FpsState {
  const base = FPS_MAPS[o.map ?? "cluster"], pods = startPods(base), map = mapAt(liveMap(base, pods), 0), mode = MODES[o.mode ?? "fps"], guns = o.mode === "gungame";
  return {
    guns,
    map, tick: 0, time: o.duration ?? mode.duration, goal: o.goal ?? mode.goal, overtime: false, over: false, winner: -1,
    players: [], pickups: map.pickups.map((p) => (guns && p.kind !== "health" ? Infinity : 0)), events: [], nades: [], rng: o.seed >>> 0, cluster: { pods, t: POD.rest, rolls: 0, node: -1 },
  };
}
const mix = (n: number) => {
  let t = (n + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const random = (s: FpsState) => mix((s.rng = (s.rng + 0x6d2b79f5) >>> 0));

export const fpsMaxHp = (level: number) => FPS.hp + FPS.hpPerLevel * (level - 1);
export const dashTime = (level: number) => (level >= 3 ? 1.5 : FPS.dashCooldown);

// ───────────────────────── colisão ─────────────────────────

type Pos = { x: number; y: number; z: number };
const EPS = 1e-3;
const touches = (s: Solid, p: Pos) =>
  p.x + FPS.half > s.x0 && p.x - FPS.half < s.x1 && p.z + FPS.half > s.z0 && p.z - FPS.half < s.z1 && p.y + FPS.height > s.y0 && p.y < s.y1;
export const stuck = (m: FpsMap, p: Pos) => p.y < 0 || m.solids.some((s) => touches(s, p));

/** Anda em um eixo e encosta no que estiver no caminho. */
function slide(m: FpsMap, p: Pos, axis: "x" | "y" | "z", d: number): boolean {
  if (!d) return false;
  p[axis] += d;
  let hit = false;
  for (const s of m.solids) {
    if (!touches(s, p)) continue;
    hit = true;
    if (axis === "y") p.y = d > 0 ? s.y0 - FPS.height - EPS : s.y1;
    else p[axis] = d > 0 ? s[`${axis}0`] - FPS.half - EPS : s[`${axis}1`] + FPS.half + EPS;
  }
  if (axis === "y" && p.y <= 0 && d < 0) { p.y = 0; hit = true; }
  return hit;
}
function walk(m: FpsMap, b: FpsBody, dx: number, dz: number) {
  const from = { x: b.x, y: b.y, z: b.z };
  const hx = slide(m, b, "x", dx), hz = slide(m, b, "z", dz);
  if ((hx || hz) && b.ground) {
    // Degrau: tenta o mesmo passo mais alto e fica com ele se avançar mais.
    const up = { ...from };
    if (!slide(m, up, "y", FPS.step)) {
      const ux = slide(m, up, "x", dx), uz = slide(m, up, "z", dz);
      slide(m, up, "y", -FPS.step);
      if (Math.abs(up.x - from.x) + Math.abs(up.z - from.z) > Math.abs(b.x - from.x) + Math.abs(b.z - from.z) + EPS) {
        b.x = up.x; b.y = up.y; b.z = up.z;
        if (ux) b.vx = 0;
        if (uz) b.vz = 0;
        return;
      }
    }
  }
  if (hx) b.vx = 0;
  if (hz) b.vz = 0;
}

/** Peça móvel que cresceu no lugar do corpo: a barra leva para cima; a partição empurra para o lado livre mais perto. */
function ride(m: FpsMap, b: FpsBody) {
  for (const s of m.moving ?? []) {
    if (!touches(s, b)) continue;
    if (s.kind === "bar" && s.y1 - b.y <= 0.6) { b.y = s.y1; b.vy = Math.max(0, b.vy); b.ground = b.vy <= 0; continue; }
    const r = FPS.half + EPS, sides = [{ x: s.x0 - r, z: b.z }, { x: s.x1 + r, z: b.z }, { x: b.x, z: s.z0 - r }, { x: b.x, z: s.z1 + r }].map((q) => ({ ...q, y: b.y }));
    const to = sides.filter((q) => !stuck(m, q)).sort((q, w) => Math.hypot(q.x - b.x, q.z - b.z) - Math.hypot(w.x - b.x, w.z - b.z))[0];
    Object.assign(b, to ?? { y: s.y1, ground: true });
  }
}

// ───────────────────────── movimento e gatilho ─────────────────────────

/** Granada no ar. */
export type Flight = { x: number; y: number; z: number; vx: number; vy: number; vz: number };
export function launch(b: FpsBody): Flight {
  const c = Math.cos(b.pitch) * NADE.speed;
  return { x: b.x, y: b.y + FPS.eye - 0.1, z: b.z, vx: Math.cos(b.yaw) * c + b.vx * 0.4, vy: Math.sin(b.pitch) * NADE.speed + NADE.up, vz: Math.sin(b.yaw) * c + b.vz * 0.4 };
}
/** Um tick de voo, quicando no que encontrar. Devolve a força da batida. */
export function fly(m: FpsMap, o: Flight): number {
  const r = NADE.half;
  let knock = 0;
  for (const s of m.moving ?? []) if (o.x > s.x0 - r && o.x < s.x1 + r && o.z > s.z0 - r && o.z < s.z1 + r && o.y > s.y0 && o.y < s.y1 + r) o.y = s.y1 + r + EPS;
  const gate = portalFor(m, o, o.vx, o.vz, 0.3, 0);
  if (gate >= 0) {
    const a = m.portals![gate], b = m.portals![m.links![gate]], t = through(a, b), { lat } = beside(a, o), c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    [o.vx, o.vz] = t.dir(o.vx, o.vz);
    o.x = b.x + c * 0.35 + s * lat; o.y += b.y - a.y; o.z = b.z + s * 0.35 - c * lat;
  }
  o.vy -= NADE.gravity * DT;
  for (const [a, v] of [["x", "vx"], ["z", "vz"], ["y", "vy"]] as const) {
    const was = o[a];
    o[a] += o[v] * DT;
    if (o.y >= r && !m.solids.some((s) => o.x + r > s.x0 && o.x - r < s.x1 && o.y + r > s.y0 && o.y - r < s.y1 && o.z + r > s.z0 && o.z - r < s.z1)) continue;
    o[a] = was;
    knock = Math.max(knock, Math.abs(o[v]));
    o[v] *= -NADE.bounce;
    if (a === "y") { o.vx *= NADE.grip; o.vz *= NADE.grip; if (Math.abs(o.vy) < 1) o.vy = 0; }
  }
  return knock;
}

export type FpsActs = { nade: boolean; shot: boolean; dash: boolean; pad: boolean; jump: boolean; /** Portal atravessado, e quanto a visão girou. */ warp: { from: number; to: number; turn: number } | null };
const cool = (v: number) => (v > DT * 1.001 ? v - DT : 0);
export const ammoOf = (b: Pick<FpsBody, "ammo" | "lock">, w: number) => (b.lock ? (w === b.lock - 1 ? Infinity : 0) : WEAPONS[WEAPON_IDS[w]].ammo ? b.ammo[w] : Infinity);

export function control(m: FpsMap, b: FpsBody, i: FpsInput): FpsActs {
  const acts: FpsActs = { nade: false, shot: false, dash: false, pad: false, jump: false, warp: null };
  if (!b.alive) return acts;
  for (const k of ["dashCd", "switchT", "cd", "warmT", "protT", "nadeCd"] as const) b[k] = cool(b[k]);
  b.yaw = i.yaw;
  b.pitch = i.pitch;
  ride(m, b);

  let { mf, ms } = i;
  const len = Math.hypot(mf, ms);
  if (len > 1) { mf /= len; ms /= len; }
  const c = Math.cos(i.yaw), s = Math.sin(i.yaw);
  const wx = c * mf - s * ms, wz = s * mf + c * ms;
  if (i.dash && b.dashCd <= 0 && b.dashT <= 0) {
    b.dashX = len > 0.05 ? wx / Math.hypot(wx, wz) : c;
    b.dashZ = len > 0.05 ? wz / Math.hypot(wx, wz) : s;
    b.dashT = FPS.dashTime;
    b.dashCd = dashTime(b.level);
    acts.dash = true;
  }
  if (b.dashT > 0) {
    b.dashT = cool(b.dashT);
    const v = b.dashT > 0 ? FPS.dashSpeed : FPS.speed;
    b.vx = b.dashX * v; b.vz = b.dashZ * v;
    b.vy = Math.max(0, b.vy);
  } else {
    const k = Math.min(1, (b.ground ? FPS.accel : FPS.airAccel) * DT), v = FPS.speed * ((i.fire && WEAPONS[WEAPON_IDS[b.weapon]].slow) || 1);
    b.vx += (wx * v - b.vx) * k;
    b.vz += (wz * v - b.vz) * k;
  }
  if (i.jump && b.ground) { b.vy = FPS.jump; b.ground = false; acts.jump = true; }
  if (b.ground) for (const p of m.pads) if (Math.abs(b.y - (p.y ?? 0)) < 0.1 && Math.hypot(p.x - b.x, p.z - b.z) < 0.9) { b.vy = FPS.padSpeed; b.ground = false; acts.pad = true; }

  const dx = b.vx, dz = b.vz;
  walk(m, b, b.vx * DT, b.vz * DT);
  if (b.dashT <= 0) b.vy -= FPS.gravity * DT;
  const was = b.ground, vy = b.vy, y = b.y;
  b.ground = false;
  if (slide(m, b, "y", vy * DT)) { b.ground = vy <= 0; b.vy = 0; }
  else if (was && vy <= 0) {
    // Descer escada sem perder o chão.
    const down = { x: b.x, y: b.y, z: b.z };
    if (slide(m, down, "y", -FPS.step)) { b.y = down.y; b.vy = 0; b.ground = true; }
    else b.y = y + vy * DT;
  }

  // Portal: sai do outro lado com a mesma velocidade, olhando para fora.
  const gate = portalFor(m, b, dx, dz, 0.55, FPS.height);
  if (gate >= 0) {
    const to = m.links![gate], p = m.portals![gate], q = m.portals![to], t = through(p, q), { lat } = beside(p, b), n = Math.cos(q.yaw), k = Math.sin(q.yaw);
    b.x = q.x + n * 0.6 + k * lat; b.y += q.y - p.y; b.z = q.z + k * 0.6 - n * lat;
    [b.vx, b.vz] = t.dir(dx, dz);
    [b.dashX, b.dashZ] = t.dir(b.dashX, b.dashZ);
    b.yaw = Math.atan2(Math.sin(b.yaw + t.turn), Math.cos(b.yaw + t.turn));
    acts.warp = { from: gate, to, turn: t.turn };
  }

  if (i.nade && b.nades > 0 && b.nadeCd <= 0) { b.nades--; b.nadeN++; b.nadeCd = NADE.wait; b.protT = 0; acts.nade = true; }

  // Arma: troca, carga e disparo.
  const want = b.lock ? b.lock - 1 : i.weapon;
  if (want !== b.weapon && ammoOf(b, want) > 0) { b.weapon = want; b.switchT = FPS.switchTime; b.charge = b.warmT = 0; }
  if (ammoOf(b, b.weapon) <= 0 && b.cd <= 0) { b.weapon = 0; b.switchT = FPS.switchTime; b.charge = b.warmT = 0; }
  const w = WEAPONS[WEAPON_IDS[b.weapon]];
  if (b.switchT > 0 || b.cd > 0) return acts;
  if (!i.fire) { b.charge = 0; return acts; }
  const wait = b.warmT > 0 ? w.warm : w.cold;
  if (wait > 0) { b.charge += DT / wait; /* A folga cobre o arredondamento da rede: sem ela o navegador refaz a carga e repete o tiro. */ if (b.charge < 0.999) return acts; }
  b.charge = 0;
  b.cd = w.interval;
  b.protT = 0;
  if (w.ammo && !b.lock) b.ammo[b.weapon]--;
  if (w.hot) b.warmT = w.hot;
  if (w.lunge && b.dashT <= 0) { b.vx += Math.cos(b.yaw) * w.lunge; b.vz += Math.sin(b.yaw) * w.lunge; }
  b.shotN++;
  acts.shot = true;
  return acts;
}

// ───────────────────────── tiros ─────────────────────────

export type Ray = { x: number; y: number; z: number; dx: number; dy: number; dz: number };
/** Raios de um tiro. A dispersão sai do número do tiro, então navegador e servidor traçam os mesmos. */
export function raysOf(o: { id: number; n: number; w: number; x: number; y: number; z: number; yaw: number; pitch: number }): Ray[] {
  const w = WEAPONS[WEAPON_IDS[o.w]];
  return Array.from({ length: w.pellets }, (_, k) => {
    const seed = o.id * 7919 + o.n * 104729 + k * 31;
    const a = mix(seed) * Math.PI * 2, r = Math.sqrt(mix(seed + 7)) * w.spread;
    const yaw = o.yaw + Math.cos(a) * r, pitch = o.pitch + Math.sin(a) * r, c = Math.cos(pitch);
    return { x: o.x, y: o.y + FPS.eye, z: o.z, dx: Math.cos(yaw) * c, dy: Math.sin(pitch), dz: Math.sin(yaw) * c };
  });
}
/** Distância até a caixa, ou infinito. */
function enter(r: Ray, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
  let near = 0, far = Infinity;
  for (const [o, d, a, b] of [[r.x, r.dx, x0, x1], [r.y, r.dy, y0, y1], [r.z, r.dz, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < a || o > b) return Infinity; continue; }
    const p = (a - o) / d, q = (b - o) / d;
    near = Math.max(near, Math.min(p, q));
    far = Math.min(far, Math.max(p, q));
    if (near > far) return Infinity;
  }
  return near;
}
export function castWorld(m: FpsMap, r: Ray, max: number): number {
  let d = r.dy < 0 ? Math.min(max, -r.y / r.dy) : max;
  for (const s of m.solids) d = Math.min(d, enter(r, s.x0, s.y0, s.z0, s.x1, s.y1, s.z1));
  return d;
}
/** Trechos de um tiro: até a parede ou, se antes houver um portal, até ele e depois a partir da saída. `off` é o que já andou. */
export type Leg = { r: Ray; len: number; off: number };
export function legsOf(m: FpsMap, r: Ray, max: number): Leg[] {
  const len = castWorld(m, r, max);
  if (!m.links) return [{ r, len, off: 0 }];
  let hop = -1, at = len;
  m.portals!.forEach((p, k) => {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dn = r.dx * c + r.dz * s;
    if (dn > -1e-6) return;
    const t = -((r.x - p.x) * c + (r.z - p.z) * s) / dn, y = r.y + r.dy * t;
    if (t <= 0 || t >= at || y < p.y || y > p.y + PORTAL.height || Math.abs((r.z + r.dz * t - p.z) * c - (r.x + r.dx * t - p.x) * s) > PORTAL.half) return;
    hop = k; at = t;
  });
  if (hop < 0) return [{ r, len, off: 0 }];
  const t = through(m.portals![hop], m.portals![m.links[hop]]), [dx, dz] = t.dir(r.dx, r.dz);
  const next: Ray = { ...t.point({ x: r.x + r.dx * at, y: r.y + r.dy * at, z: r.z + r.dz * at }), dx, dy: r.dy, dz };
  return [{ r, len: at, off: 0 }, { r: next, len: castWorld(m, next, max - at), off: at }];
}
export const castBody = (r: Ray, p: Pos) => enter(r, p.x - FPS.hitHalf, p.y, p.z - FPS.hitHalf, p.x + FPS.hitHalf, p.y + FPS.height + 0.05, p.z + FPS.hitHalf);
export function sees(m: FpsMap, a: Pos, b: Pos): boolean {
  const y = a.y + FPS.eye, dx = b.x - a.x, dy = b.y + 1.2 - y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
  return castWorld(m, { x: a.x, y, z: a.z, dx: dx / d, dy: dy / d, dz: dz / d }, d) >= d - 0.01;
}
/** Onde o jogador estava no tick pedido, com fração. */
export function pastOf(p: FpsPlayer, view: number): Pos {
  const at = Math.max(view, p.bornAt), h = p.past;
  for (let i = h.length - 1; i > 0; i--) {
    const a = h[i - 1], b = h[i];
    if (at >= b.k) return b;
    // Atravessou um portal entre os dois.
    if (Math.hypot(b.x - a.x, b.z - a.z) > 3 && at >= a.k) return a;
    if (at >= a.k) { const f = (at - a.k) / (b.k - a.k); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f }; }
  }
  return h[0] ?? p;
}

/** Quem uma explosão alcança, e com quanto dano: só quem está à vista do ponto. */
function splash<T extends Pos>(m: FpsMap, p: Pos, blast: { radius: number; damage: number }, foes: T[]): [T, number][] {
  const gap = (v: number, lo: number, hi: number) => Math.max(lo - v, 0, v - hi);
  return foes.flatMap((f): [T, number][] => {
    const d = Math.hypot(gap(p.x, f.x - FPS.hitHalf, f.x + FPS.hitHalf), gap(p.y, f.y, f.y + FPS.height), gap(p.z, f.z - FPS.hitHalf, f.z + FPS.hitHalf));
    if (d >= blast.radius) return [];
    const to = { x: f.x - p.x, y: f.y + 0.9 - p.y, z: f.z - p.z }, len = Math.hypot(to.x, to.y, to.z) || 1;
    if (castWorld(m, { ...p, dx: to.x / len, dy: to.y / len, dz: to.z / len }, len) < len - 0.01) return [];
    return [[f, blast.damage * (1 - 0.7 * (d / blast.radius))]];
  });
}
export type Strike = { d: number; head: boolean; x: number; y: number; z: number };
/** Quem um tiro atinge e com quanto dano. O navegador usa a mesma conta para mostrar o acerto na hora. */
export function strike<T extends Pos>(m: FpsMap, o: Parameters<typeof raysOf>[0], level: number, foes: T[]): Map<T, Strike> {
  const w = WEAPONS[WEAPON_IDS[o.w]], sum = new Map<T, Strike>(), power = 1 + FPS.damagePerLevel * (level - 1);
  if (w.arc) {
    // Golpe: todos à frente, ao alcance e sem parede no meio.
    const eye = { x: o.x, y: o.y + FPS.eye, z: o.z }, c = Math.cos(o.pitch), aim = { x: Math.cos(o.yaw) * c, y: Math.sin(o.pitch), z: Math.sin(o.yaw) * c };
    for (const f of foes) {
      // O ponto do corpo mais perto da altura dos olhos.
      const to = { x: f.x - eye.x, y: Math.max(f.y + 0.2, Math.min(f.y + FPS.height, eye.y)) - eye.y, z: f.z - eye.z }, d = Math.hypot(to.x, to.y, to.z) || 1;
      if (d - FPS.hitHalf > w.range || (to.x * aim.x + to.y * aim.y + to.z * aim.z) / d < Math.cos(d < 1 ? 1.4 : w.arc)) continue;
      if (castWorld(m, { ...eye, dx: to.x / d, dy: to.y / d, dz: to.z / d }, d) < d - 0.01) continue;
      sum.set(f, { d: w.damage * power, head: false, x: f.x, y: f.y + 1.1, z: f.z });
    }
    return sum;
  }
  for (const ray of raysOf(o)) {
    const legs = legsOf(m, ray, w.range);
    let { r, len: best, off } = legs[0], who: T | null = null;
    for (const l of legs) {
      ({ r, len: best, off } = l);
      for (const f of foes) { const d = castBody(r, f); if (d < best) { best = d; who = f; } }
      if (who) break;
    }
    if (w.blast && off + best < w.range) {
      // A explosão pega quem está perto e à vista do ponto de impacto.
      const back = Math.max(0, best - 0.15), p = { x: r.x + r.dx * back, y: r.y + r.dy * back, z: r.z + r.dz * back };
      for (const [f, d] of splash(m, p, w.blast, foes)) if (f !== who) sum.set(f, { d: d * power, head: false, x: f.x, y: f.y + 0.9, z: f.z });
    }
    if (!who) continue;
    const x = r.x + r.dx * best, y = r.y + r.dy * best, z = r.z + r.dz * best;
    // A altura no centro do alvo decide se foi na cabeça.
    const mid = r.y + r.dy * Math.hypot(who.x - r.x, who.z - r.z) / Math.max(0.2, Math.hypot(r.dx, r.dz));
    const head = w.head > 1 && mid - who.y >= FPS.headFrom, hit = sum.get(who) ?? { d: 0, head: false, x, y, z };
    hit.d += w.damage * (1 - (1 - w.falloff) * ((off + best) / w.range)) * (head ? w.head : 1) * power;
    hit.head ||= head;
    sum.set(who, hit);
  }
  return sum;
}
function shoot(s: FpsState, p: FpsPlayer, view: number) {
  const o = { id: p.id, n: p.shotN, w: p.weapon, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch };
  s.events.push({ k: "shot", ...o });
  p.shots++;
  p.calmT = 0;
  const at = Math.min(s.tick, Math.max(s.tick - FPS.rewind, view || s.tick));
  const foes = s.players.filter((t) => t !== p && t.alive).map((t) => ({ t, ...pastOf(t, at) }));
  const sum = strike(s.map, o, p.level, foes);
  if (sum.size) p.hits++;
  for (const [f, h] of sum) harm(s, f.t, h.d, p, h);
}
function harm(s: FpsState, t: FpsPlayer, amount: number, by: FpsPlayer, h: { head: boolean; x: number; y: number; z: number }, w = by.weapon) {
  if (!t.alive || t.protT > 0 || s.over) return;
  const d = Math.min(t.hp, amount);
  t.hp -= amount;
  t.calmT = 0;
  by.dealt += d;
  s.events.push({ k: "hit", id: t.id, by: by.id, d: Math.round(amount), head: h.head, x: h.x, y: h.y, z: h.z });
  t.hurtBy = t.hurtBy.filter((x) => x.id !== by.id);
  t.hurtBy.push({ id: by.id, tick: s.tick });
  if (t.hp <= 0) down(s, t, by, w, h.head);
}
/** Tira o jogador da partida até renascer. Sem autor, ninguém pontua. */
function down(s: FpsState, t: FpsPlayer, by: FpsPlayer | null, w: number, head = false) {
  Object.assign(t, { hp: 0, alive: false, vx: 0, vy: 0, vz: 0, respawnT: FPS.respawn, streak: 0 });
  t.deaths++;
  const since = s.tick - FPS.assistWindow / DT;
  const as = t.hurtBy.filter((x) => by && x.id !== by.id && x.tick >= since && s.players.some((p) => p.id === x.id)).map((x) => x.id);
  s.events.push({ k: "kill", id: t.id, by: by?.id ?? t.id, as, w, head, x: t.x, y: t.y, z: t.z });
  for (const p of s.players) if (as.includes(p.id)) { p.assists++; gain(s, p, FPS.xpAssist, "patch"); }
  if (!by) return;
  if (!s.guns) by.nades = Math.min(NADE.max, by.nades + 1);
  by.kills++; by.score++; by.streak++;
  by.bestStreak = Math.max(by.bestStreak, by.streak);
  gain(s, by, FPS.xpKill, "minor");
  const lock = s.guns ? lockOf(by.score) : 0;
  if (lock !== by.lock) { by.lock = lock; s.events.push({ k: "gun", id: by.id, w: lock - 1 }); }
}
/** O próprio mapa derruba. Quem acertou a pessoa há pouco leva a eliminação. */
function fall(s: FpsState, t: FpsPlayer, w = -2) {
  const last = t.hurtBy.at(-1), by = last && last.tick >= s.tick - FPS.assistWindow / DT ? s.players.find((p) => p.id === last.id) : undefined;
  down(s, t, by ?? null, w);
}
function burst(s: FpsState, o: FpsState["nades"][number]) {
  const at = { x: o.x, y: o.y + 0.15, z: o.z }, by = s.players.find((p) => p.id === o.id);
  s.events.push({ k: "boom", id: o.id, n: o.n, x: o.x, y: o.y, z: o.z });
  if (!by) return;
  for (const [t, d] of splash(s.map, at, NADE.blast, s.players.filter((p) => p !== by && p.alive))) harm(s, t, d * (1 + FPS.damagePerLevel * (by.level - 1)), by, { head: false, x: t.x, y: t.y + 0.9, z: t.z }, -1);
}
const lockOf = (score: number) => WEAPON_IDS.indexOf(LADDER[rungOf(score)]) + 1;
function gain(s: FpsState, p: FpsPlayer, xp: number, bump: "minor" | "patch") {
  // No Gun Game a progressão é a arma; a versão não dá vida nem dano.
  if (!s.guns) p.xp += xp;
  if (bump === "minor") { p.minor++; p.patch = 0; } else p.patch++;
  while (p.level < MAX_LEVEL && p.xp >= LEVEL_XP[p.level - 1]) {
    p.level++;
    p.minor = p.patch = 0;
    if (p.alive) p.hp = Math.min(fpsMaxHp(p.level), p.hp + 25);
    s.events.push({ k: "level", id: p.id, level: p.level });
  }
}

// ───────────────────────── partida ─────────────────────────

export function addPlayer(s: FpsState, id: number): FpsPlayer {
  const p: FpsPlayer = {
    id, alive: false, level: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, dashT: 0, dashCd: 0, dashX: 0, dashZ: 0,
    weapon: 0, switchT: 0, cd: 0, charge: 0, warmT: 0, ammo: WEAPON_IDS.map(() => 0), protT: 0, lock: s.guns ? lockOf(0) : 0, shotN: 0, nades: 0, nadeCd: 0, nadeN: 0,
    hp: 0, respawnT: 0, calmT: 0, bornAt: 0, score: 0, kills: 0, deaths: 0, assists: 0, dealt: 0, streak: 0, bestStreak: 0, shots: 0, hits: 0,
    xp: 0, minor: 0, patch: 0, hurtBy: [], past: [],
  };
  s.players.push(p);
  spawn(s, p);
  return p;
}
export const removePlayer = (s: FpsState, id: number) => { s.players = s.players.filter((p) => p.id !== id); };

function spawn(s: FpsState, p: FpsPlayer) {
  // Entre os três pontos mais longe dos outros, sorteia um.
  // Com o chão em chamas, só no alto.
  const fire = fireAt(s.map, s.tick), safe = s.map.spawns.filter((q) => !fire || q[1] >= s.map.fires!.top);
  const far = safe.map((q) => ({
    q, d: Math.min(60, ...s.players.filter((o) => o !== p && o.alive).map((o) => Math.hypot(o.x - q[0], (o.y - q[1]) * 2, o.z - q[2]))) + random(s),
  })).sort((a, b) => b.d - a.d);
  const [x, y, z] = far[Math.floor(random(s) * 3)].q;
  // Nasce olhando para o lado mais aberto, de preferência rumo ao centro.
  const view = Array.from({ length: 16 }, (_, k) => {
    const a = (k / 16) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
    return { a: Math.atan2(n, c), v: castWorld(s.map, { x, y: y + FPS.eye, z, dx: c, dy: 0, dz: n }, 30) - ((c * x + n * z) / Math.hypot(x, z)) * 8 };
  }).sort((q, r) => r.v - q.v)[0].a;
  Object.assign(p, {
    alive: true, x, y, z, vx: 0, vy: 0, vz: 0, ground: true, yaw: view, pitch: 0, hp: fpsMaxHp(p.level), dashT: 0, dashCd: 0,
    weapon: p.lock ? p.lock - 1 : 0, switchT: 0, cd: 0, charge: 0, warmT: 0, ammo: WEAPON_IDS.map((w) => (w === "rust" && p.level >= 4 ? WEAPONS.rust.ammo : 0)), protT: FPS.protection, nades: s.guns ? 0 : NADE.start, nadeCd: 0,
    respawnT: 0, calmT: 0, bornAt: s.tick, hurtBy: [], past: [{ k: s.tick, x, y, z }],
  });
  s.events.push({ k: "spawn", id: p.id });
}
function collect(s: FpsState, p: FpsPlayer) {
  s.map.pickups.forEach((o, i) => {
    if (s.pickups[i] > 0 || Math.hypot(o.x - p.x, o.z - p.z) > FPS.pickupRadius || Math.abs(o.y - p.y) > 1.2) return;
    const max = fpsMaxHp(p.level);
    if (o.kind === "health") { if (p.hp >= max) return; p.hp = Math.min(max, p.hp + FPS.health); s.pickups[i] = FPS.healthRespawn; }
    else {
      const w = WEAPON_IDS.indexOf(o.kind), full = WEAPONS[o.kind].ammo;
      if (p.ammo[w] >= full) return;
      p.ammo[w] = full;
      s.pickups[i] = FPS.weaponRespawn;
    }
    s.events.push({ k: "pickup", id: p.id, i });
  });
}

/** Quem está no lugar de um pod novo sobe com ele; sem espaço para a cabeça, sai pelo lado mais perto. */
function lift(m: FpsMap, p: FpsPlayer, b: Solid) {
  const r = FPS.half + EPS, sides = [{ x: b.x0 - r, z: p.z }, { x: b.x1 + r, z: p.z }, { x: p.x, z: b.z0 - r }, { x: p.x, z: b.z1 + r }]
    .map((q) => ({ ...q, y: p.y })).sort((q, w) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(w.x - p.x, w.z - p.z));
  const to = [{ x: p.x, y: b.y1, z: p.z }, ...sides].find((q) => !stuck(m, q)) ?? { x: p.x, y: b.y1, z: p.z };
  Object.assign(p, to, { vy: 0, ground: to.y === b.y1 });
}

/** Cada jogador pode trazer uma entrada, várias (recuperando atraso) ou uma lista vazia, que o deixa parado no tempo. */
export function stepFps(s: FpsState, inputs: Map<number, FpsInput | FpsInput[]>) {
  if (s.over) return;
  s.tick++;
  s.map = mapAt(s.map, s.tick);
  for (let i = 0; i < s.pickups.length; i++) s.pickups[i] = cool(s.pickups[i]);
  for (const b of stepPods(s, () => random(s))) for (const p of s.players) if (p.alive && touches(b, p)) lift(s.map, p, b);
  const fire = fireAt(s.map, s.tick);
  for (const p of s.players) {
    if (!p.alive) { p.respawnT = cool(p.respawnT); if (p.respawnT <= 0) spawn(s, p); continue; }
    for (const i of [inputs.get(p.id) ?? idleFps(p.yaw)].flat()) {
      const acts = control(s.map, p, i);
      if (acts.dash) s.events.push({ k: "dash", id: p.id, x: p.x, y: p.y, z: p.z });
      if (acts.warp) s.events.push({ k: "warp", id: p.id, from: acts.warp.from, to: acts.warp.to, x: p.x, y: p.y, z: p.z });
      if (acts.pad) s.events.push({ k: "pad", id: p.id, x: p.x, y: p.y, z: p.z });
      if (acts.nade) { const o = { id: p.id, n: p.nadeN, ...launch(p) }; s.nades.push({ ...o, t: NADE.fuse }); s.events.push({ k: "nade", ...o }); }
      if (acts.shot) shoot(s, p, i.view);
    }
    if (s.map.abyss && p.y < s.map.abyss) { fall(s, p); continue; }
    p.calmT += DT;
    if (fire && p.protT <= 0 && inFire(s.map, fire, p)) {
      p.calmT = 0;
      p.hp -= s.map.fires!.dps * DT;
      if (p.hp <= 0) { fall(s, p, -3); continue; }
    }
    if (p.calmT > FPS.calm) p.hp = Math.min(fpsMaxHp(p.level), p.hp + FPS.regen * DT);
    collect(s, p);
  }
  for (const o of s.nades) { fly(s.map, o); o.t -= DT; if (o.t <= 0) burst(s, o); }
  s.nades = s.nades.filter((o) => o.t > 0);
  for (const p of s.players) if (p.alive) { p.past.push({ k: s.tick, x: p.x, y: p.y, z: p.z }); if (p.past.length > FPS.rewind + 4) p.past.shift(); }

  s.time = Math.max(0, s.time - DT);
  const [a, b] = [...s.players].sort((x, y) => y.score - x.score);
  if (!a) return;
  const ahead = !b || a.score > b.score;
  if (a.score >= s.goal && ahead) finish(s, a.id);
  else if (s.time <= 0) {
    if (ahead) finish(s, a.id);
    else if (s.overtime) finish(s, -1);
    else { s.overtime = true; s.time = FPS.overtime; s.events.push({ k: "overtime" }); }
  } else if (s.overtime && ahead) finish(s, a.id);
}
function finish(s: FpsState, winner: number) { s.over = true; s.winner = winner; }
