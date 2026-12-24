/** Formato das mensagens do modo em primeira pessoa. */
import type { ScoreRow } from "../protocol";
import { WEAPON_IDS } from "./content";
import type { FpsBody, FpsEvent, FpsInput, FpsPlayer, FpsState } from "./sim";

export type FpsRow = [id: number, x: number, y: number, z: number, yaw: number, pitch: number, hp: number, flags: number];
export type FpsSnap = {
  t: "f"; k: number; a: number; r: number; o: 0 | 1; T: FpsRow[]; P: string;
  /** Mapa vivo: o estado de cada pod e, no fim, o node fora do ar ("-": nenhum). */ D?: string;
  me: number[] | null; w: number; S?: ScoreRow[]; E?: [tick: number, ev: FpsEvent][];
};
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const encodeFpsInput = (i: FpsInput) => [
  i.seq, Math.round(i.mf * 100), Math.round(i.ms * 100), Math.round(wrap(i.yaw) * 1e4), Math.round(i.pitch * 1e4),
  (i.fire ? 1 : 0) | (i.jump ? 2 : 0) | (i.dash ? 4 : 0) | (i.weapon << 3) | (i.nade ? 128 : 0), Math.max(0, Math.round(i.view * 4)),
];
export function decodeFpsInput(r: unknown): FpsInput | null {
  if (!Array.isArray(r) || r.length !== 7) return null;
  const [seq, mf, ms, yaw, pitch, b, view] = r;
  if (!Number.isInteger(seq) || !num(seq, 1, 2 ** 40) || !num(mf, -100, 100) || !num(ms, -100, 100) || !num(yaw, -31416, 31416)
    || !num(pitch, -15600, 15600) || !Number.isInteger(b) || !num(b, 0, 255) || ((b >> 3) & 15) >= WEAPON_IDS.length || !num(view, 0, 2 ** 40)) return null;
  return { seq, mf: mf / 100, ms: ms / 100, yaw: yaw / 1e4, pitch: pitch / 1e4, fire: !!(b & 1), jump: !!(b & 2), dash: !!(b & 4), nade: !!(b & 128), weapon: (b >> 3) & 15, view: view / 4 };
}
export const quantizeFps = (i: FpsInput): FpsInput => decodeFpsInput(encodeFpsInput(i))!;

const KEYS = [
  "alive", "level", "x", "y", "z", "vx", "vy", "vz", "yaw", "pitch", "ground", "dashT", "dashCd", "dashX", "dashZ",
  "weapon", "switchT", "cd", "charge", "warmT", "protT", "lock", "shotN", "nades", "nadeCd", "nadeN",
] as const satisfies readonly Exclude<keyof FpsBody, "ammo">[];
/** A munição vai no fim, uma casa por arma. */
export const encodeFpsBody = (b: FpsBody) => [...KEYS.map((k) => Math.round(+b[k] * 1e5) / 1e5), ...b.ammo];
export function decodeFpsBody(a: number[]): FpsBody {
  const o: Record<string, unknown> = { ammo: a.slice(KEYS.length) };
  KEYS.forEach((k, i) => { o[k] = k === "alive" || k === "ground" ? !!a[i] : a[i]; });
  return o as FpsBody;
}

export const FF = { alive: 1, ground: 2, dash: 4, prot: 8, charge: 16 } as const;
export type NetPlayer = { id: number; x: number; y: number; z: number; yaw: number; pitch: number; hp: number; flags: number; weapon: number; level: number };
const row = (p: FpsPlayer): FpsRow => [
  p.id, Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100), Math.round(p.yaw * 1000), Math.round(p.pitch * 1000), Math.ceil(p.hp),
  (p.alive ? FF.alive : 0) | (p.ground ? FF.ground : 0) | (p.dashT > 0 ? FF.dash : 0) | (p.protT > 0 ? FF.prot : 0) | (p.charge > 0 ? FF.charge : 0) | (p.weapon << 5) | (p.level << 9),
];
export const decodePlayer = (r: FpsRow): NetPlayer => ({
  id: r[0], x: r[1] / 100, y: r[2] / 100, z: r[3] / 100, yaw: r[4] / 1000, pitch: r[5] / 1000, hp: r[6], flags: r[7], weapon: (r[7] >> 5) & 15, level: r[7] >> 9,
});
export const encodeFpsShared = (s: FpsState): Omit<FpsSnap, "a" | "me" | "w" | "S" | "E"> => ({
  ...(s.map.sites && { D: s.cluster.pods + (s.cluster.node < 0 ? "-" : s.cluster.node) }),
  t: "f", k: s.tick, r: Math.round(s.time * 10) / 10, o: s.overtime ? 1 : 0, T: s.players.map(row), P: /* 2: não existe neste modo. */ s.pickups.map((p) => (p <= 0 ? 1 : p === Infinity ? 2 : 0)).join(""),
});
export const encodeFpsScores = (s: FpsState): ScoreRow[] => s.players.map((t) => [t.id, t.score, t.kills, t.deaths, t.assists, t.level, t.xp, t.minor, t.patch]);
