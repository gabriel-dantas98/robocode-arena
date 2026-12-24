/**
 * Simulação pura e determinística: sem DOM, rede, relógio ou Math.random.
 * O servidor roda `step`; o cliente reusa `controlTank` para prever o próprio tanque.
 */
import {
  CLASSES, DT, LEVEL_XP, MAPS, MAX_LEVEL, MODES, RULES, maxAmmo, maxHp,
  type Box, type ClassId, type MapDef, type MapId, type ModeId, type PickupKind,
} from "./content";

/** Ângulos: 0 aponta para +x, crescendo em direção a +z. */
export type Input = {
  seq: number;
  mx: number;
  mz: number;
  aim: number;
  /** Distância até o ponto mirado. */
  dist: number;
  fire: boolean;
  dash: boolean;
  ability: boolean;
};
export const idleInput = (aim = 0): Input =>
  ({ seq: 0, mx: 0, mz: 0, aim, dist: 8, fire: false, dash: false, ability: false });

/** Parte do tanque que o cliente consegue prever. */
export type Body = {
  cls: ClassId;
  level: number;
  alive: boolean;
  x: number; z: number; vx: number; vz: number;
  body: number; turret: number;
  /** Cargas de munição; a parte fracionária é a recarga em andamento. */
  ammo: number;
  fireCd: number;
  burst: number; burstT: number;
  dashT: number; dashCd: number; dashX: number; dashZ: number;
  /** Carga do super, de 0 a 1. */
  charge: number;
  /** Rust devolvendo tiros, Lambda invisível e Python no ar. */
  ownT: number; hideT: number; leapT: number;
  /** O próximo ataque sai com dano dobrado. */
  cold: boolean;
  overT: number; protT: number;
  shield: number; shieldT: number;
  /** Disparos feitos; liga o projétil previsto no navegador ao do servidor. */
  shotN: number;
};
export type Tank = Body & {
  id: number;
  team: number;
  hp: number;
  xp: number; minor: number; patch: number;
  respawnT: number;
  /** Segundos desde a última ação de combate e tempo em que fica exposto. */
  calmT: number; revealT: number;
  poison: { by: number; t: number } | null;
  score: number; kills: number; deaths: number; assists: number;
  dealt: number; streak: number; bestStreak: number;
  shots: number; hits: number;
  hurtBy: { id: number; tick: number }[];
};
export type BulletKind = "shot" | "poison" | "container" | "layer" | "alert" | "pod" | "span" | "trace";
export type Bullet = {
  id: number; owner: number; team: number; kind: BulletKind;
  x: number; z: number; vx: number; vz: number;
  life: number; bounces: number; damage: number;
  /** Tiros de super não carregam outro super. */
  sup: boolean;
  /** Tanque que este projétil ignora. */
  skip: number;
  /** O que um tiro perfurante já feriu: tanques, e pods com sinal negativo. */
  seen: number[];
  /** Atravessa caixas. */
  drill: boolean;
  /** Camadas soltas ao se abrir. */
  layers: number;
  /** Disparo e posição na rajada (`shotN * 16 + k`); 0 quando não veio do ataque comum. */
  tag: number;
};
/** Área que explode quando o tempo acaba. */
export type Zone = {
  id: number; owner: number; team: number; x: number; z: number; r: number; t: number; max: number; damage: number; sup: boolean;
};
export type Pod = {
  id: number; owner: number; team: number; x: number; z: number; a: number; hp: number; life: number; cd: number;
};
export type SimEvent =
  | { k: "shot"; id: number; x: number; z: number; a: number }
  | { k: "bounce"; x: number; z: number }
  | { k: "puff"; x: number; z: number }
  | { k: "own"; id: number; x: number; z: number }
  | { k: "hit"; id: number; by: number; x: number; z: number; a: number; d: number }
  | { k: "kill"; id: number; by: number; as: number[]; x: number; z: number }
  | { k: "dash"; id: number; x: number; z: number }
  | { k: "super"; id: number; x: number; z: number }
  | { k: "blast"; x: number; z: number; r: number; by: number }
  | { k: "pod"; x: number; z: number; up: boolean }
  | { k: "level"; id: number; level: number }
  | { k: "pickup"; id: number; i: number; kind: PickupKind }
  | { k: "crate"; i: number }
  | { k: "spawn"; id: number; x: number; z: number }
  | { k: "overtime" };

export type State = {
  tick: number;
  rng: number;
  mode: ModeId;
  map: MapId;
  goal: number;
  tanks: Tank[];
  bullets: Bullet[];
  zones: Zone[];
  pods: Pod[];
  nextId: number;
  crates: { hp: number; t: number }[];
  /** Segundos até o power-up voltar; 0 = disponível. */
  pickups: number[];
  teamScore: [number, number];
  time: number;
  overtime: boolean;
  over: boolean;
  /** Tanque (ffa) ou time vencedor; -1 = empate. */
  winner: number;
  events: SimEvent[];
};
export type World = { map: MapDef; crates: { hp: number }[] };
export type Acts = { shot: boolean; dash: boolean; super: boolean; land: boolean };

export function createState(o: { mode: ModeId; seed: number; duration?: number; goal?: number; map?: MapId }): State {
  const map = MAPS[o.map ?? "datacenter"];
  return {
    tick: 0, rng: o.seed >>> 0, mode: o.mode, map: map.id, goal: o.goal ?? MODES[o.mode].goal,
    tanks: [], bullets: [], zones: [], pods: [], nextId: 1,
    crates: map.crates.map(() => ({ hp: RULES.crateHp, t: 0 })),
    pickups: map.pickups.map(() => 0),
    teamScore: [0, 0], time: o.duration ?? MODES[o.mode].duration,
    overtime: false, over: false, winner: -1, events: [],
  };
}

export function random(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const worldOf = (s: State): World => ({ map: MAPS[s.map], crates: s.crates });
export const enemies = (a: { id: number; team: number }, b: { id: number; team: number }) =>
  a.id !== b.id && (a.team < 0 || a.team !== b.team);
export const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ───────────────────────── geometria ─────────────────────────

function hitsBox(b: Box, x: number, z: number, r: number): boolean {
  const dx = x - Math.max(b.x - b.hw, Math.min(x, b.x + b.hw));
  const dz = z - Math.max(b.z - b.hd, Math.min(z, b.z + b.hd));
  return dx * dx + dz * dz < r * r;
}
export function blocked(w: World, x: number, z: number, r: number): boolean {
  const { hw, hd, walls, crates } = w.map;
  if (Math.abs(x) > hw - r || Math.abs(z) > hd - r) return true;
  for (const b of walls) if (hitsBox(b, x, z, r)) return true;
  for (let i = 0; i < crates.length; i++) if (w.crates[i].hp > 0 && hitsBox(crates[i], x, z, r)) return true;
  return false;
}
export function clearLine(w: World, x0: number, z0: number, x1: number, z1: number, r = 0.2): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (blocked(w, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, r)) return false;
  }
  return true;
}
/** Empurra o círculo para fora de paredes e caixas. */
export function collide(w: World, t: { x: number; z: number }, r: number): void {
  const push = (b: Box) => {
    const cx = Math.max(b.x - b.hw, Math.min(t.x, b.x + b.hw));
    const cz = Math.max(b.z - b.hd, Math.min(t.z, b.z + b.hd));
    let dx = t.x - cx, dz = t.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      t.x = cx + (dx / d) * r;
      t.z = cz + (dz / d) * r;
      return;
    }
    // Centro dentro da caixa: sai pela face mais próxima.
    const px = b.hw - Math.abs(t.x - b.x), pz = b.hd - Math.abs(t.z - b.z);
    if (px < pz) t.x = b.x + (t.x >= b.x ? 1 : -1) * (b.hw + r);
    else t.z = b.z + (t.z >= b.z ? 1 : -1) * (b.hd + r);
  };
  for (let pass = 0; pass < 2; pass++) {
    for (const b of w.map.walls) push(b);
    for (let i = 0; i < w.map.crates.length; i++) if (w.crates[i].hp > 0) push(w.map.crates[i]);
    t.x = Math.max(r - w.map.hw, Math.min(w.map.hw - r, t.x));
    t.z = Math.max(r - w.map.hd, Math.min(w.map.hd - r, t.z));
  }
}

/** Quem está numa nuvem ou invisível só é visto de perto, ou por um instante depois de se expor. */
export function concealed(
  map: MapDef, t: { x: number; z: number }, st: { hide: boolean; reveal: boolean }, watchers: Iterable<{ x: number; z: number }>,
): boolean {
  if (st.reveal || !(st.hide || inCloud(map, t))) return false;
  for (const w of watchers) if ((w.x - t.x) ** 2 + (w.z - t.z) ** 2 < RULES.sight ** 2) return false;
  return true;
}
export const inCloud = (map: MapDef, t: { x: number; z: number }) =>
  map.clouds.some((c) => (c.x - t.x) ** 2 + (c.z - t.z) ** 2 < c.r * c.r);
export const hiddenFrom = (s: State, me: Tank, t: Tank): boolean =>
  concealed(MAPS[s.map], t, { hide: t.hideT > 0, reveal: t.revealT > 0 }, s.tanks.filter((o) => o.alive && !enemies(me, o)));

// ───────────────────────── tanques ─────────────────────────

export function addTank(s: State, o: { id: number; cls: ClassId; team?: number }): Tank {
  const t: Tank = {
    id: o.id, cls: o.cls, team: s.mode === "teams" ? (o.team ?? 0) : -1,
    alive: false, x: 0, z: 0, vx: 0, vz: 0, body: 0, turret: 0,
    level: 1, xp: 0, minor: 0, patch: 0, ammo: 0, fireCd: 0, burst: 0, burstT: 0, dashT: 0, dashCd: 0, dashX: 0, dashZ: 0,
    charge: 0, ownT: 0, hideT: 0, leapT: 0, cold: false, overT: 0, protT: 0, shield: 0, shieldT: 0, shotN: 0,
    hp: 0, respawnT: 0, calmT: 0, revealT: 0, poison: null, score: 0, kills: 0, deaths: 0, assists: 0,
    dealt: 0, streak: 0, bestStreak: 0, shots: 0, hits: 0, hurtBy: [],
  };
  s.tanks.push(t);
  spawn(s, t);
  return t;
}
export function removeTank(s: State, id: number): void {
  s.tanks = s.tanks.filter((t) => t.id !== id);
  for (const k of ["bullets", "zones", "pods"] as const) s[k] = (s[k] as { owner: number }[]).filter((x) => x.owner !== id) as never;
}

function spawn(s: State, t: Tank): void {
  const map = MAPS[s.map];
  let best = map.spawns[0], bestD = -Infinity;
  for (const p of map.spawns) {
    let near = 60;
    let crowd = 0;
    for (const o of s.tanks) {
      if (o === t || !o.alive) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (enemies(t, o)) near = Math.min(near, d);
      if (d < 3) crowd = 100;
    }
    // No início da partida cada time nasce do seu lado.
    const side = s.tick === 0 && t.team >= 0 && (p.x < 0 ? 0 : 1) !== t.team ? 200 : 0;
    const score = near - crowd - side + random(s) * 0.5;
    if (score > bestD) { bestD = score; best = p; }
  }
  // Versão, XP e carga do super atravessam a queda.
  Object.assign(t, {
    alive: true, x: best.x, z: best.z, vx: 0, vz: 0, hp: maxHp(t), ammo: maxAmmo(t.level),
    body: Math.atan2(-best.z, -best.x), turret: Math.atan2(-best.z, -best.x),
    fireCd: 0, burst: 0, burstT: 0, dashT: 0, dashCd: 0, ownT: 0, hideT: 0, leapT: 0, cold: false, overT: 0,
    protT: RULES.protection, shield: 0, shieldT: 0, respawnT: 0, calmT: 0, revealT: 0, poison: null, hurtBy: [],
  });
  s.events.push({ k: "spawn", id: t.id, x: t.x, z: t.z });
}

const cool = (v: number) => (v > DT * 1.001 ? v - DT : 0);

/** Valor de uma melhoria que chega na versão `at`. */
const tier = (v: readonly [number, number], level: number, at: number) => v[level >= at ? 1 : 0];

/** Pouso mais distante do salto, até `reach`; 0 se não houver onde cair. */
function landing(w: World, t: Body, aim: number, reach: number): number {
  const r = CLASSES[t.cls].radius + 0.1;
  for (let d = Math.max(3, Math.min(RULES.leapRange, reach)); d >= 3; d -= 0.25)
    if (!blocked(w, t.x + Math.cos(aim) * d, t.z + Math.sin(aim) * d, r)) return d;
  return 0;
}

/** Avança um tick de controle de um tanque. Determinístico e sem efeitos fora de `t`. */
export function controlTank(w: World, t: Body, i: Input): Acts {
  const acts: Acts = { shot: false, dash: false, super: false, land: false };
  if (!t.alive) return acts;
  const c = CLASSES[t.cls], a = c.attack;
  t.fireCd = cool(t.fireCd);
  t.burstT = cool(t.burstT);
  t.dashCd = cool(t.dashCd);
  t.ownT = cool(t.ownT);
  t.hideT = cool(t.hideT);
  t.overT = cool(t.overT);
  t.protT = cool(t.protT);
  t.shieldT = cool(t.shieldT);
  if (t.shieldT <= 0) t.shield = 0;
  t.ammo = Math.min(maxAmmo(t.level), t.ammo + DT / (a.reload * (t.overT > 0 ? RULES.overclockFactor : 1)));
  t.charge = Math.min(1, t.charge + DT / RULES.passiveCharge);
  t.turret = i.aim;

  if (t.leapT > 0) {
    // No ar: passa por cima de tudo e não atira.
    t.x += t.vx * DT;
    t.z += t.vz * DT;
    t.leapT = cool(t.leapT);
    if (t.leapT <= 0) {
      t.vx = t.vz = 0;
      collide(w, t, c.radius);
      acts.land = true;
    }
    return acts;
  }

  let { mx, mz } = i;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const moving = len > 0.05;

  if (i.ability && t.charge >= 1) {
    if (t.cls === "python") {
      const d = landing(w, t, i.aim, i.dist);
      if (d) {
        acts.super = true;
        t.charge = 0;
        t.protT = 0;
        t.dashT = t.burst = 0;
        t.leapT = RULES.leapTime;
        // Número inteiro de ticks, para cair exatamente no ponto escolhido.
        const time = Math.ceil(RULES.leapTime / DT - 0.001) * DT;
        t.vx = (Math.cos(i.aim) * d) / time;
        t.vz = (Math.sin(i.aim) * d) / time;
        return acts;
      }
    } else {
      acts.super = true;
      t.charge = 0;
      t.protT = 0;
      if (t.cls === "rust") t.ownT = tier(RULES.ownTime, t.level, 4);
      if (t.cls === "lambda") { t.hideT = tier(RULES.hideTime, t.level, 4); t.cold = true; }
    }
  }

  const speed = c.speed * (t.hideT > 0 ? RULES.hideSpeed : 1);
  if (i.dash && t.dashCd <= 0 && t.dashT <= 0) {
    t.dashX = moving ? i.mx / len : Math.cos(i.aim);
    t.dashZ = moving ? i.mz / len : Math.sin(i.aim);
    t.dashT = RULES.dashTime;
    t.dashCd = RULES.dashCooldown;
    acts.dash = true;
  }
  if (t.dashT > 0) {
    t.vx = t.dashX * speed * RULES.dashSpeed;
    t.vz = t.dashZ * speed * RULES.dashSpeed;
    t.dashT = cool(t.dashT);
  } else {
    const k = Math.min(1, 12 * DT);
    t.vx += (mx * speed - t.vx) * k;
    t.vz += (mz * speed - t.vz) * k;
  }

  const px = t.x, pz = t.z;
  // Subpassos evitam atravessar cantos durante o dash.
  const n = Math.ceil((Math.hypot(t.vx, t.vz) * DT) / 0.4) || 1;
  for (let k = 0; k < n; k++) {
    t.x += (t.vx * DT) / n;
    t.z += (t.vz * DT) / n;
    collide(w, t, c.radius);
  }
  // A velocidade reflete o que a parede permitiu, para não "grudar" nela.
  if (t.dashT <= 0) {
    t.vx = (t.x - px) / DT;
    t.vz = (t.z - pz) / DT;
  }
  if (moving) {
    // O chassi aceita andar de ré: escolhe o giro mais curto.
    const want = Math.atan2(mz, mx);
    let d = angleDiff(want, t.body);
    if (Math.abs(d) > Math.PI * 0.6) d = angleDiff(want + Math.PI, t.body);
    t.body += Math.max(-9 * DT, Math.min(9 * DT, d));
  }

  if (t.burst > 0) {
    if (t.burstT <= 0) { t.burst--; t.burstT = RULES.burstGap; acts.shot = true; }
  } else if (i.fire && t.fireCd <= 0 && t.ammo >= 1) {
    t.ammo -= 1;
    t.fireCd = a.interval;
    t.burst = a.burst - 1 + (t.cls === "go" && t.level >= 3 ? 2 : 0);
    t.burstT = RULES.burstGap;
    t.protT = 0;
    t.hideT = 0;
    acts.shot = true;
  }
  if (acts.shot) t.shotN++;
  return acts;
}

/** Separa dois tanques sobrepostos. `share` é a fração do empurrão aplicada em `a`. */
export function separate(
  a: { x: number; z: number; cls: ClassId }, b: { x: number; z: number; cls: ClassId }, share: number,
): boolean {
  const min = CLASSES[a.cls].radius + CLASSES[b.cls].radius;
  let dx = a.x - b.x, dz = a.z - b.z;
  let d = Math.hypot(dx, dz);
  if (d >= min) return false;
  if (d < 1e-6) { dx = 1; dz = 0; d = 1e-6; } else { dx /= d; dz /= d; }
  const push = min - d;
  a.x += dx * push * share; a.z += dz * push * share;
  b.x -= dx * push * (1 - share); b.z -= dz * push * (1 - share);
  return true;
}

// ───────────────────────── projéteis e dano ─────────────────────────

const foe = (o: { owner: number; team: number }, t: { id: number; team: number }) =>
  t.id !== o.owner && (o.team < 0 || o.team !== t.team);

function hitCrate(s: Field, i: number, damage: number): void {
  const c = s.crates[i];
  c.hp -= damage;
  if (c.hp > 0) return;
  c.hp = 0;
  c.t = RULES.crateRespawn;
  s.events.push({ k: "crate", i });
}
function hitPod(s: Field, p: Pod, damage: number): void {
  p.hp -= damage;
  if (p.hp <= 0) s.events.push({ k: "pod", x: p.x, z: p.z, up: false });
}

/** O que um projétil pode tocar. */
export type Field = Pick<State, "events" | "crates" | "tanks" | "pods" | "over" | "tick" | "teamScore">;
/** Move o projétil; devolve false quando ele deve sumir. */
export function advance(s: Field, w: World, b: Bullet, dist: number): boolean {
  const speed = Math.hypot(b.vx, b.vz);
  const n = Math.max(1, Math.ceil(dist / 0.3));
  const h = dist / speed / n;
  const trace = b.kind === "trace", pierce = trace || b.kind === "span";
  const r = trace ? RULES.traceRadius : RULES.bulletRadius;
  for (let k = 0; k < n; k++) {
    if (trace) {
      b.x += b.vx * h;
      b.z += b.vz * h;
      if (Math.abs(b.x) > w.map.hw || Math.abs(b.z) > w.map.hd) return false;
    } else for (const axis of ["x", "z"] as const) {
      const v = axis === "x" ? "vx" : "vz";
      const old = b[axis];
      b[axis] += b[v] * h;
      if (!blocked(w, b.x, b.z, r)) continue;
      const crate = w.map.crates.findIndex((c, i) => w.crates[i].hp > 0 && hitsBox(c, b.x, b.z, r));
      b[axis] = old;
      if (crate >= 0) {
        s.events.push({ k: "puff", x: b.x, z: b.z });
        hitCrate(s, crate, b.damage);
        // Destrói a caixa inteira e segue.
        if (b.drill) { hitCrate(s, crate, RULES.crateHp); continue; }
        return false;
      }
      if (b.bounces <= 0) {
        s.events.push({ k: "puff", x: b.x, z: b.z });
        return false;
      }
      b.bounces--;
      b[v] = -b[v];
      s.events.push({ k: "bounce", x: b.x, z: b.z });
    }
    for (const t of s.tanks) {
      if (!t.alive || t.leapT > 0 || t.id === b.skip || b.seen.includes(t.id) || !foe(b, t)) continue;
      const rr = CLASSES[t.cls].radius + r;
      if ((t.x - b.x) ** 2 + (t.z - b.z) ** 2 >= rr * rr) continue;
      if (t.ownT > 0) {
        // Borrow Checker: o tiro muda de dono e volta.
        Object.assign(b, { owner: t.id, team: t.team, vx: -b.vx, vz: -b.vz, life: Math.max(b.life, 0.6), skip: 0, seen: [], tag: 0 });
        s.events.push({ k: "own", id: t.id, x: b.x, z: b.z });
        break;
      }
      damage(s, t, b.damage, b.owner, { a: Math.atan2(b.vz, b.vx), x: b.x, z: b.z, sup: b.sup, extra: b.kind === "layer" || b.seen.length > 0 });
      if (b.kind === "poison" && t.alive && t.protT <= 0) t.poison = { by: b.owner, t: RULES.poisonTime };
      if (pierce) {
        b.seen.push(t.id);
        if (trace && t.alive) t.revealT = Math.max(t.revealT, RULES.markTime);
        continue;
      }
      b.skip = t.id;
      return false;
    }
    for (const p of s.pods) {
      if (p.hp <= 0 || b.seen.includes(-p.id) || b.owner === p.owner || (b.team >= 0 && b.team === p.team)) continue;
      if ((p.x - b.x) ** 2 + (p.z - b.z) ** 2 >= (RULES.podRadius + r) ** 2) continue;
      s.events.push({ k: "puff", x: b.x, z: b.z });
      hitPod(s, p, b.damage);
      if (pierce) { b.seen.push(-p.id); continue; }
      return false;
    }
  }
  return true;
}

type Hit = { a?: number; x?: number; z?: number; sup?: boolean; /** Dano contínuo não conta como acerto. */ tick?: boolean; /** Estilhaço de um disparo já contado. */ extra?: boolean };
export function damage(s: Field, t: Tank, amount: number, by: number, o: Hit = {}): void {
  if (!t.alive || t.protT > 0 || t.leapT > 0 || s.over) return;
  const absorbed = Math.min(t.shield, amount);
  const real = Math.min(t.hp, amount - absorbed) + absorbed;
  t.shield -= absorbed;
  t.hp -= amount - absorbed;
  t.calmT = 0;
  if (!o.tick) t.revealT = Math.max(t.revealT, RULES.reveal);
  s.events.push({ k: "hit", id: t.id, by, x: o.x ?? t.x, z: o.z ?? t.z, a: o.a ?? 0, d: Math.round(amount) });
  const attacker = s.tanks.find((x) => x.id === by);
  if (attacker) {
    attacker.dealt += real;
    if (!o.tick && !o.sup && !o.extra) attacker.hits++;
    if (!o.sup) attacker.charge = Math.min(1, attacker.charge + real / CLASSES[attacker.cls].super.cost);
    t.hurtBy = t.hurtBy.filter((h) => h.id !== by);
    t.hurtBy.push({ id: by, tick: s.tick });
  }
  if (t.hp > 0) return;

  t.hp = 0;
  t.alive = false;
  t.vx = t.vz = 0;
  t.poison = null;
  t.respawnT = RULES.respawn;
  t.deaths++;
  t.streak = 0;
  const since = s.tick - RULES.assistWindow / DT;
  const as = t.hurtBy.filter((h) => h.id !== by && h.tick >= since && s.tanks.some((x) => x.id === h.id)).map((h) => h.id);
  s.events.push({ k: "kill", id: t.id, by, as, x: t.x, z: t.z });
  for (const x of s.tanks) if (as.includes(x.id)) { x.assists++; gain(s, x, RULES.xpAssist, "patch"); }
  if (!attacker) return;
  attacker.kills++;
  attacker.streak++;
  attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
  attacker.score++;
  if (attacker.team >= 0) s.teamScore[attacker.team]++;
  gain(s, attacker, RULES.xpKill + Math.max(0, t.level - attacker.level), "minor");
}

/** Soma XP e sobe a versão. Como no semver, subir um número zera os da direita. */
export function gain(s: Field, t: Tank, xp: number, bump: "minor" | "patch"): void {
  t.xp += xp;
  if (bump === "minor") { t.minor++; t.patch = 0; } else t.patch++;
  while (t.level < MAX_LEVEL && t.xp >= LEVEL_XP[t.level - 1]) {
    const before = maxHp(t);
    t.level++;
    t.minor = t.patch = 0;
    if (t.alive) t.hp = Math.min(maxHp(t), t.hp + maxHp(t) - before + RULES.levelHeal);
    s.events.push({ k: "level", id: t.id, level: t.level });
  }
}

const power = (t: Tank) => 1 + RULES.damagePerLevel * (t.level - 1);

/** Fere tudo o que é inimigo dentro do círculo. Devolve os tanques atingidos. */
function blast(s: State, w: World, o: { owner: number; team: number; x: number; z: number; r: number; damage: number; sup: boolean }): Tank[] {
  s.events.push({ k: "blast", x: o.x, z: o.z, r: o.r, by: o.owner });
  const out: Tank[] = [];
  for (const t of s.tanks) {
    if (!t.alive || !foe(o, t) || Math.hypot(t.x - o.x, t.z - o.z) > o.r + CLASSES[t.cls].radius * 0.6) continue;
    damage(s, t, o.damage, o.owner, { a: Math.atan2(t.z - o.z, t.x - o.x), sup: o.sup });
    if (t.alive) out.push(t);
  }
  for (const p of s.pods) if (p.owner !== o.owner && (o.team < 0 || o.team !== p.team) && Math.hypot(p.x - o.x, p.z - o.z) < o.r) hitPod(s, p, o.damage);
  w.map.crates.forEach((c, i) => { if (s.crates[i].hp > 0 && hitsBox(c, o.x, o.z, o.r)) hitCrate(s, i, o.damage); });
  return out;
}

const bullet = (s: Pick<State, "nextId">, t: { id: number; team: number }, x: number, z: number, a: number, speed: number, range: number, o: Partial<Bullet> & { damage: number }): Bullet => ({
  id: s.nextId++, owner: t.id, team: t.team, kind: "shot", x, z, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
  life: range / speed, bounces: 0, sup: false, skip: 0, seen: [], drill: false, layers: 0, tag: 0, ...o,
});
/** Sai do centro até a boca do cano, para não atirar através de paredes finas. */
function launch(s: State, w: World, b: Bullet, muzzle: number): void {
  if (advance(s, w, b, muzzle)) s.bullets.push(b);
  else open(s, b, s.bullets);
}
/** Contêiner que bateu solta as camadas. */
function open(s: State, b: Bullet, out: Bullet[]): void {
  for (let k = 0; k < b.layers; k++) {
    out.push(bullet(s, { id: b.owner, team: b.team }, b.x, b.z, Math.atan2(b.vz, b.vx) + Math.PI + ((k + 0.5) / b.layers) * Math.PI * 2, 24, 5,
      { kind: "layer", damage: RULES.layerDamage * (b.damage / CLASSES.docker.attack.damage), skip: b.skip }));
  }
}

function fire(s: State, w: World, t: Tank, dist: number): void {
  const dmg = CLASSES[t.cls].attack.damage * power(t) * (t.cold ? RULES.coldFactor : 1);
  t.revealT = Math.max(t.revealT, RULES.reveal);
  t.calmT = 0;
  if (!t.burst) t.cold = false;
  s.events.push({ k: "shot", id: t.id, x: t.x, z: t.z, a: t.turret });
  if (t.cls === "terraform") {
    t.shots++;
    s.zones.push({ id: s.nextId++, owner: t.id, team: t.team, damage: dmg, sup: false, ...blockAt(w, t, dist), t: RULES.blockDelay, max: RULES.blockDelay });
    return;
  }
  const shots = volley(s, t, dmg);
  t.shots += shots.length;
  for (const b of shots) launch(s, w, b, muzzle(t));
}
/** Onde cai o bloco do Terraform. */
export function blockAt(w: World, t: Body, dist: number) {
  const d = Math.max(1.5, Math.min(CLASSES[t.cls].attack.range, dist)), { hw, hd } = w.map;
  return {
    x: Math.max(-hw, Math.min(hw, t.x + Math.cos(t.turret) * d)), z: Math.max(-hd, Math.min(hd, t.z + Math.sin(t.turret) * d)),
    r: tier(RULES.blockRadius, t.level, 3),
  };
}
export const muzzle = (t: Body) => CLASSES[t.cls].radius + 0.5;
/** Projéteis de um disparo comum, ainda no centro do tanque. O navegador usa a mesma conta para prever. */
export function volley(s: Pick<State, "nextId">, t: Body & { id: number; team: number }, dmg = 0): Bullet[] {
  const a = CLASSES[t.cls].attack, evolved = t.level >= 3;
  const extra = !evolved ? 0 : t.cls === "rust" ? 2 : t.cls === "python" || t.cls === "kubernetes" || t.cls === "lambda" ? 1 : 0;
  const n = a.pellets + extra;
  const spread = t.cls === "python" ? 0.14 : a.spread;
  const out: Bullet[] = [];
  for (let k = 0; k < n; k++) {
    const m = k - (n - 1) / 2, ang = t.turret + m * spread;
    // Go alterna os lados; Kubernetes atira em paralelo.
    const side = t.cls === "go" ? (t.burst % 2 ? 0.22 : -0.22) : m * a.lane;
    const x = t.x - Math.sin(t.turret) * side, z = t.z + Math.cos(t.turret) * side;
    out.push(bullet(s, t, x, z, ang, a.speed, a.range, {
      tag: t.shotN * 16 + k,
      kind: t.cls === "python" ? "poison" : t.cls === "docker" ? "container" : t.cls === "otel" ? "span" : "shot",
      damage: dmg * (evolved && (t.cls === "prometheus" || t.cls === "otel") ? 1.15 : 1), drill: evolved && t.cls === "otel",
      bounces: a.bounces + (evolved && t.cls === "prometheus" ? 2 : 0),
      layers: t.cls === "docker" ? tier(RULES.layers, t.level, 3) : 0,
    }));
  }
  return out;
}

/** Efeito do super fora do próprio tanque. O que é só do tanque fica em `controlTank`. */
function cast(s: State, w: World, t: Tank, i: Input): void {
  s.events.push({ k: "super", id: t.id, x: t.x, z: t.z });
  t.calmT = 0;
  const k = power(t), lv = t.level, r = CLASSES[t.cls].radius;
  if (t.cls !== "lambda") t.revealT = Math.max(t.revealT, RULES.reveal);
  switch (t.cls) {
    case "lambda": t.revealT = 0; break;
    case "go": {
      const n = tier(RULES.goroutines, lv, 4);
      for (let j = 0; j < n; j++)
        launch(s, w, bullet(s, t, t.x, t.z, t.turret + (j / n) * Math.PI * 2, 30, 26, { damage: RULES.goroutineDamage * k, bounces: 2, sup: true }), r + 0.4);
      break;
    }
    case "docker":
      for (const o of s.tanks) {
        if (!o.alive || (o !== t && enemies(t, o)) || Math.hypot(o.x - t.x, o.z - t.z) > RULES.composeRange) continue;
        o.shield = Math.max(o.shield, tier(RULES.composeShield, lv, 4));
        o.shieldT = RULES.composeTime;
      }
      break;
    case "kubernetes": {
      s.pods = s.pods.filter((p) => p.owner !== t.id);
      const n = tier(RULES.pods, lv, 4);
      for (let j = 0; j < n; j++) {
        const a = t.turret + (j - (n - 1) / 2) * 1.5;
        let d = r + 1.4;
        while (d > 0 && blocked(w, t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, RULES.podRadius)) d -= 0.4;
        d = Math.max(0, d);
        const p: Pod = {
          id: s.nextId++, owner: t.id, team: t.team, x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, a: t.turret,
          hp: RULES.podHp * k, life: RULES.podLife, cd: 0.4 + j * 0.15,
        };
        s.pods.push(p);
        s.events.push({ k: "pod", x: p.x, z: p.z, up: true });
      }
      break;
    }
    case "terraform": {
      const d = Math.min(CLASSES.terraform.attack.range, i.dist), { hw, hd } = w.map;
      s.zones.push({
        id: s.nextId++, owner: t.id, team: t.team, damage: RULES.destroyDamage * k, sup: true,
        x: Math.max(-hw, Math.min(hw, t.x + Math.cos(i.aim) * d)), z: Math.max(-hd, Math.min(hd, t.z + Math.sin(i.aim) * d)),
        r: tier(RULES.destroyRadius, lv, 4), t: RULES.destroyDelay, max: RULES.destroyDelay,
      });
      break;
    }
    case "otel": {
      const n = tier(RULES.traces, lv, 4);
      for (let j = 0; j < n; j++)
        launch(s, w, bullet(s, t, t.x, t.z, t.turret + (j - (n - 1) / 2) * 0.24, RULES.traceSpeed, RULES.traceRange, { kind: "trace", damage: RULES.traceDamage * k, sup: true }), r + 0.4);
      break;
    }
    case "prometheus": {
      for (const o of s.tanks) if (o.alive && enemies(t, o)) o.revealT = Math.max(o.revealT, RULES.markTime);
      const n = tier(RULES.alerts, lv, 4);
      for (let j = 0; j < n; j++)
        launch(s, w, bullet(s, t, t.x, t.z, t.turret + (j - (n - 1) / 2) * 0.32, RULES.alertSpeed, 42, { kind: "alert", damage: RULES.alertDamage * k, bounces: 3, sup: true }), r + 0.4);
      break;
    }
  }
}

function nearestFoe(s: State, o: { owner: number; team: number; x: number; z: number }, reach: number, ok: (t: Tank) => boolean): Tank | null {
  let best: Tank | null = null, bestD = reach;
  for (const t of s.tanks) {
    if (!t.alive || t.leapT > 0 || !foe(o, t)) continue;
    const d = Math.hypot(t.x - o.x, t.z - o.z);
    if (d < bestD && ok(t)) { best = t; bestD = d; }
  }
  return best;
}
/** Alertas curvam em direção ao inimigo visível mais próximo. */
function steer(s: State, w: World, b: Bullet): void {
  const t = nearestFoe(s, b, 30, (o) => clearLine(w, b.x, b.z, o.x, o.z));
  if (!t) return;
  const v = Math.hypot(b.vx, b.vz), a = Math.atan2(b.vz, b.vx), max = RULES.alertTurn * DT;
  const n = a + Math.max(-max, Math.min(max, angleDiff(Math.atan2(t.z - b.z, t.x - b.x), a)));
  b.vx = Math.cos(n) * v;
  b.vz = Math.sin(n) * v;
}
function runPods(s: State, w: World): void {
  for (const p of s.pods) {
    p.life -= DT;
    p.cd -= DT;
    if (p.life <= 0) { p.hp = 0; continue; }
    if (p.cd > 0) continue;
    const owner = s.tanks.find((t) => t.id === p.owner)!;
    const t = nearestFoe(s, p, RULES.podRange, (o) => !hiddenFrom(s, owner, o) && clearLine(w, p.x, p.z, o.x, o.z));
    if (!t) { p.cd = 0.1; continue; }
    p.a = Math.atan2(t.z - p.z, t.x - p.x);
    p.cd = RULES.podInterval;
    launch(s, w, bullet(s, owner, p.x, p.z, p.a, 34, RULES.podRange + 2, { kind: "pod", damage: RULES.podDamage * power(owner), sup: true }), 0.6);
  }
  s.pods = s.pods.filter((p) => p.hp > 0);
}

// ───────────────────────── tick ─────────────────────────

export function step(s: State, inputs: Map<number, Input>): void {
  if (s.over) return;
  s.tick++;
  const w = worldOf(s);

  for (const t of s.tanks) {
    if (!t.alive) {
      t.respawnT = cool(t.respawnT);
      if (t.respawnT <= 0) spawn(s, t);
      continue;
    }
    const i = inputs.get(t.id) ?? idleInput(t.turret);
    const acts = controlTank(w, t, i);
    t.revealT = cool(t.revealT);
    t.calmT += DT;
    if (t.calmT > RULES.calm) t.hp = Math.min(maxHp(t), t.hp + maxHp(t) * RULES.regen * DT);
    if (acts.dash) s.events.push({ k: "dash", id: t.id, x: t.x, z: t.z });
    if (acts.super) cast(s, w, t, i);
    if (acts.land) {
      const hit = blast(s, w, {
        owner: t.id, team: t.team, x: t.x, z: t.z, r: tier(RULES.leapRadius, t.level, 4), damage: RULES.leapDamage * power(t), sup: true,
      });
      if (t.level >= 4) for (const o of hit) if (o.protT <= 0) o.poison = { by: t.id, t: RULES.poisonTime };
    }
    if (acts.shot) fire(s, w, t, i.dist);
  }
  for (const t of s.tanks) {
    const p = t.poison;
    if (!p || !t.alive) continue;
    const before = Math.ceil(p.t / RULES.poisonTick - 0.001);
    p.t -= DT;
    if (Math.ceil(p.t / RULES.poisonTick - 0.001) < before) {
      const by = s.tanks.find((o) => o.id === p.by);
      damage(s, t, RULES.poisonDamage * (by ? power(by) : 1), p.by, { tick: true });
    }
    if (p.t <= 0) t.poison = null;
  }

  // Algumas passadas resolvem pilhas de tanques prensadas contra a parede.
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (let i = 0; i < s.tanks.length; i++) {
      for (let j = i + 1; j < s.tanks.length; j++) {
        const a = s.tanks[i], b = s.tanks[j];
        if (!a.alive || !b.alive || a.leapT > 0 || b.leapT > 0 || !separate(a, b, 0.5)) continue;
        touched = true;
        collide(w, a, CLASSES[a.cls].radius);
        collide(w, b, CLASSES[b.cls].radius);
      }
    }
    if (!touched) break;
  }

  runPods(s, w);
  const opened: Bullet[] = [];
  s.bullets = s.bullets.filter((b) => {
    b.life -= DT;
    if (b.kind === "alert") steer(s, w, b);
    if (b.life > 0 && advance(s, w, b, Math.hypot(b.vx, b.vz) * DT)) return true;
    open(s, b, opened);
    return false;
  });
  s.bullets.push(...opened);
  s.zones = s.zones.filter((z) => {
    z.t -= DT;
    if (z.t > 0) return true;
    blast(s, w, z);
    return false;
  });

  w.map.pickups.forEach((p, i) => {
    if (s.pickups[i] > 0) { s.pickups[i] = cool(s.pickups[i]); return; }
    for (const t of s.tanks) {
      const c = CLASSES[t.cls];
      if (!t.alive || t.leapT > 0 || Math.hypot(t.x - p.x, t.z - p.z) > c.radius + RULES.pickupRadius) continue;
      if (p.kind === "hotfix") {
        if (t.hp >= maxHp(t)) continue; // não desperdiça reparo com vida cheia
        t.hp = Math.min(maxHp(t), t.hp + RULES.hotfix);
      } else if (p.kind === "overclock") t.overT = RULES.overclockTime;
      else { t.shield = Math.max(t.shield, RULES.firewall); t.shieldT = RULES.firewallTime; }
      s.pickups[i] = RULES.pickupRespawn;
      s.events.push({ k: "pickup", id: t.id, i, kind: p.kind });
      break;
    }
  });

  s.crates.forEach((c, i) => {
    if (c.hp > 0) return;
    c.t = cool(c.t);
    const box = w.map.crates[i];
    // Um tanque no ar também conta: o pouso dele já foi escolhido.
    const busy = s.tanks.some((t) => t.alive && (t.leapT > 0 || hitsBox(box, t.x, t.z, CLASSES[t.cls].radius + 0.3)));
    if (c.t <= 0 && !busy) c.hp = RULES.crateHp;
  });

  s.time = cool(s.time);
  checkEnd(s);
}

function checkEnd(s: State): void {
  let leader = -1, top = -Infinity, tied = true;
  const rank = s.mode === "teams"
    ? s.teamScore.map((score, id) => ({ score, id }))
    : s.tanks.map((t) => ({ score: t.score, id: t.id }));
  for (const r of rank) {
    if (r.score > top) { top = r.score; leader = r.id; tied = false; }
    else if (r.score === top) tied = true;
  }
  const finish = (winner: number) => { s.over = true; s.winner = winner; };
  if (top >= s.goal && !tied) return finish(leader);
  if (s.overtime) {
    if (!tied) finish(leader);
    else if (s.time <= 0) finish(-1);
  } else if (s.time <= 0) {
    if (!tied) return finish(leader);
    s.overtime = true;
    s.time = RULES.overtime;
    s.events.push({ k: "overtime" });
  }
}
