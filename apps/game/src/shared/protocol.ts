/** Formato das mensagens. Toda validação do que vem do cliente acontece aqui. */
import type { FpsMapId } from "./fps/content";
import {
  CLASS_IDS, COLORS, isClass, isLevel, isMapChoice, isMode, type BotLevel, type ClassId, type MapChoice, type MapId, type ModeId,
} from "./content";
import type { FpsInput } from "./fps/sim";
import { decodeFpsInput, type FpsSnap } from "./fps/protocol";
import type { Body, BulletKind, Input, SimEvent, State, Tank } from "./sim";

export const PROTOCOL = 10;

export type Profile = { name: string; color: string; cls: ClassId };
export type RoomConfig = { mode: ModeId; fill: number; level: BotLevel; pub: boolean; map: MapChoice };
export type HelloAction = "quick" | "create" | "train" | "join";

export type ClientMsg =
  | { t: "hello"; v: number; do: HelloAction; code: string; token: string; me: Profile; level?: BotLevel; mode?: ModeId }
  | { t: "in"; i: Input[] }
  | { t: "fi"; i: FpsInput[] }
  | { t: "me"; me: Profile }
  | { t: "team"; team: number }
  | { t: "ready"; on: boolean }
  | { t: "cfg"; cfg: Partial<RoomConfig> }
  | { t: "start" }
  | { t: "abort" }
  | { t: "leave" }
  | { t: "ping"; c: number };

export type Phase = "lobby" | "countdown" | "match" | "result";
export type PublicMember = Profile & { id: number; team: number; ready: boolean; bot: boolean; on: boolean };
export type RoomMsg = RoomConfig & {
  t: "room"; code: string; phase: Phase; owner: number; members: PublicMember[];
  /** Mapa da partida atual, já sorteado. */
  arena: MapId; /** Mapa da partida em primeira pessoa. */ stage: FpsMapId;
};
export type ResultRow = Profile & {
  id: number; team: number; bot: boolean; score: number; kills: number; deaths: number;
  assists: number; dealt: number; accuracy: number; streak: number; level: number; minor: number; patch: number;
};
export type EndMsg = {
  t: "end"; mode: ModeId; winner: number; teamScore: [number, number]; rows: ResultRow[];
  highlight: { id: number; title: string; text: string } | null;
};
export type TankRow = [
  id: number, x: number, z: number, vx: number, vz: number, body: number, turret: number,
  hp: number, shield: number, flags: number,
];
/** id, pontos, eliminações, mortes, assistências, versão, XP */
export type ScoreRow = [id: number, score: number, kills: number, deaths: number, assists: number, level: number, xp: number, minor: number, patch: number];
export type SnapMsg = {
  t: "s"; k: number; a: number; r: number; o: 0 | 1; g: [number, number];
  T: TankRow[]; B: [id: number, x: number, z: number, vx: number, vz: number, owner: number, kind: number, tag: number][];
  /** Áreas marcadas (`f` vai de 1 a 0) e pods. */
  Z: [id: number, x: number, z: number, r: number, f: number, owner: number][];
  U: [id: number, x: number, z: number, a: number, hp: number, owner: number][];
  C: string; P: string; me: (number | string)[] | null; w: number;
  S?: ScoreRow[]; E?: [tick: number, ev: SimEvent][];
};
export type ServerMsg =
  | { t: "welcome"; id: number; token: string; code: string }
  | RoomMsg
  | { t: "count"; left: number }
  | SnapMsg
  | FpsSnap
  | EndMsg
  | { t: "err"; code: ErrCode }
  | { t: "bye"; why: "error" | "shutdown" | "replaced" | "abuse" }
  | { t: "pong"; c: number };
export type ErrCode = "full" | "notfound" | "limit" | "version" | "bad";

// ───────────────────────── cliente → servidor ─────────────────────────

const num = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // Remove controles, invisíveis e marcas de direção de texto.
  const s = v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  const n = [...s].length;
  return n >= 2 && n <= 16 ? s : null;
}
export function parseProfile(v: unknown): Profile | null {
  if (!obj(v)) return null;
  const name = cleanName(v.name);
  if (!name || !isClass(v.cls) || !COLORS.includes(v.color as string)) return null;
  return { name, cls: v.cls, color: v.color as string };
}

export const encodeInput = (i: Input) => [
  i.seq, Math.round(i.mx * 100), Math.round(i.mz * 100), Math.round(i.aim * 1000), Math.round(i.dist * 10),
  (i.fire ? 1 : 0) | (i.dash ? 2 : 0) | (i.ability ? 4 : 0),
];
export function decodeInput(r: unknown): Input | null {
  if (!Array.isArray(r) || r.length !== 6) return null;
  const [seq, mx, mz, aim, dist, b] = r;
  if (!Number.isInteger(seq) || !num(seq, 1, 2 ** 40) || !num(mx, -100, 100) || !num(mz, -100, 100)
    || !num(aim, -7000, 7000) || !num(dist, 0, 2000) || !Number.isInteger(b) || !num(b, 0, 7)) return null;
  return {
    seq, mx: mx / 100, mz: mz / 100, aim: aim / 1000, dist: dist / 10,
    fire: !!(b & 1), dash: !!(b & 2), ability: !!(b & 4),
  };
}
/** Arredonda a entrada como o servidor vai recebê-la, para a predição bater. */
export const quantize = (i: Input): Input => decodeInput(encodeInput(i))!;

export function parseClient(raw: unknown): ClientMsg | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!obj(m)) return null;
  switch (m.t) {
    case "hello": {
      const me = parseProfile(m.me);
      const act = m.do;
      if (!me || !num(m.v, 0, 1e6) || (act !== "quick" && act !== "create" && act !== "train" && act !== "join")) return null;
      return {
        t: "hello", v: m.v, do: act, me,
        code: typeof m.code === "string" ? m.code.toUpperCase().slice(0, 8) : "",
        token: typeof m.token === "string" ? m.token.slice(0, 64) : "",
        level: isLevel(m.level) ? m.level : undefined, mode: isMode(m.mode) ? m.mode : undefined,
      };
    }
    case "in": {
      if (!Array.isArray(m.i) || !m.i.length || m.i.length > 8) return null;
      const i = m.i.map(decodeInput);
      return i.every((x) => x) ? { t: "in", i: i as Input[] } : null;
    }
    case "fi": {
      if (!Array.isArray(m.i) || !m.i.length || m.i.length > 8) return null;
      const i = m.i.map(decodeFpsInput);
      return i.every((x) => x) ? { t: "fi", i: i as FpsInput[] } : null;
    }
    case "me": { const me = parseProfile(m.me); return me && { t: "me", me }; }
    case "team": return m.team === 0 || m.team === 1 ? { t: "team", team: m.team } : null;
    case "ready": return typeof m.on === "boolean" ? { t: "ready", on: m.on } : null;
    case "cfg": {
      if (!obj(m.cfg)) return null;
      const { mode, fill, level, pub, map } = m.cfg;
      const cfg: Partial<RoomConfig> = {};
      if (mode !== undefined) { if (!isMode(mode)) return null; cfg.mode = mode; }
      if (level !== undefined) { if (!isLevel(level)) return null; cfg.level = level; }
      if (fill !== undefined) { if (!Number.isInteger(fill) || !num(fill, 0, 12)) return null; cfg.fill = fill; }
      if (pub !== undefined) { if (typeof pub !== "boolean") return null; cfg.pub = pub; }
      if (map !== undefined) { if (!isMapChoice(map)) return null; cfg.map = map; }
      return { t: "cfg", cfg };
    }
    case "start": case "abort": case "leave": return { t: m.t };
    case "ping": return num(m.c, 0, 1e15) ? { t: "ping", c: m.c } : null;
  }
  return null;
}

// ───────────────────────── snapshots ─────────────────────────

const BODY_KEYS = [
  "cls", "level", "alive", "x", "z", "vx", "vz", "body", "turret", "ammo", "fireCd", "burst", "burstT",
  "dashT", "dashCd", "dashX", "dashZ", "charge", "ownT", "hideT", "leapT", "cold", "overT", "protT", "shield", "shieldT", "shotN",
] as const satisfies readonly (keyof Body)[];
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

export const encodeBody = (t: Body) => BODY_KEYS.map((k) => {
  const v = t[k];
  return typeof v === "number" ? r5(v) : typeof v === "boolean" ? +v : v;
});
export function decodeBody(a: (number | string)[]): Body {
  const o: Record<string, unknown> = {};
  BODY_KEYS.forEach((k, i) => { o[k] = k === "alive" || k === "cold" ? !!a[i] : a[i]; });
  return o as Body;
}

export const FLAG = {
  alive: 1, own: 2, over: 4, prot: 8, cold: 16, dash: 32, hide: 64, reveal: 128, leap: 256, poison: 512,
} as const;
const LEVEL_SHIFT = 10, CLASS_SHIFT = 13;
export const flagsOf = (t: Tank): number =>
  (t.alive ? FLAG.alive : 0) | (t.ownT > 0 ? FLAG.own : 0) | (t.overT > 0 ? FLAG.over : 0) | (t.protT > 0 ? FLAG.prot : 0)
  | (t.cold ? FLAG.cold : 0) | (t.dashT > 0 ? FLAG.dash : 0) | (t.hideT > 0 ? FLAG.hide : 0) | (t.revealT > 0 ? FLAG.reveal : 0)
  | (t.leapT > 0 ? FLAG.leap : 0) | (t.poison ? FLAG.poison : 0)
  | (t.level << LEVEL_SHIFT) | (CLASS_IDS.indexOf(t.cls) << CLASS_SHIFT);
const q = (v: number, k: number) => Math.round(v * k);
const encodeTank = (t: Tank): TankRow => [
  t.id, q(t.x, 100), q(t.z, 100), q(t.vx, 10), q(t.vz, 10),
  q(Math.atan2(Math.sin(t.body), Math.cos(t.body)), 1000), q(t.turret, 1000), Math.ceil(t.hp), Math.ceil(t.shield), flagsOf(t),
];
export type NetTank = {
  id: number; x: number; z: number; vx: number; vz: number; body: number; turret: number;
  hp: number; shield: number; flags: number; cls: ClassId; level: number;
};
export const decodeTank = (r: TankRow): NetTank => ({
  id: r[0], x: r[1] / 100, z: r[2] / 100, vx: r[3] / 10, vz: r[4] / 10, body: r[5] / 1000, turret: r[6] / 1000,
  hp: r[7], shield: r[8], flags: r[9], cls: CLASS_IDS[r[9] >> CLASS_SHIFT], level: (r[9] >> LEVEL_SHIFT) & 7,
});
export const BULLET_KINDS: BulletKind[] = ["shot", "poison", "container", "layer", "alert", "pod", "span", "trace"];

/** Parte igual para todos os jogadores da sala. */
export type SharedSnap = Omit<SnapMsg, "a" | "me" | "w" | "S" | "E">;
export const encodeShared = (s: State): SharedSnap => ({
  t: "s", k: s.tick, r: Math.round(s.time * 10) / 10, o: s.overtime ? 1 : 0, g: s.teamScore,
  T: s.tanks.map(encodeTank),
  B: s.bullets.map((b) => [b.id, q(b.x, 100), q(b.z, 100), q(b.vx, 10), q(b.vz, 10), b.owner, BULLET_KINDS.indexOf(b.kind), b.tag]),
  Z: s.zones.map((z) => [z.id, q(z.x, 100), q(z.z, 100), q(z.r, 100), q(Math.max(0, z.t / z.max), 100), z.owner]),
  U: s.pods.map((p) => [p.id, q(p.x, 100), q(p.z, 100), q(p.a, 1000), Math.ceil(p.hp), p.owner]),
  C: s.crates.map((c) => (c.hp > 0 ? 1 : 0)).join(""),
  P: s.pickups.map((p) => (p <= 0 ? 1 : 0)).join(""),
});
export const encodeScores = (s: State): ScoreRow[] => s.tanks.map((t) => [t.id, t.score, t.kills, t.deaths, t.assists, t.level, t.xp, t.minor, t.patch]);
