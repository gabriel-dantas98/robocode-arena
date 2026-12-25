/** O que se mexe em cada mapa. Tudo sai do relógio da partida: servidor, navegador e bots montam o mesmo mapa em cada tick. */
import type { FpsMap, Mover, Portal } from "./content";

/** Barras do gráfico: de quantos em quantos segundos mudam e quanto dura a subida. */
export const BARS = { every: 5, move: 1.6 };
/** Partições: segundos para trocar de lugar depois que o olho fecha. */
export const GATES = { move: 1.5 };
/** Balanceador: de quantos em quantos segundos as rotas mudam, e o aviso antes. */
export const ROUTES = { every: 25, warn: 3 };

const ease = (k: number) => { const v = Math.max(0, Math.min(1, k)); return v * v * (3 - 2 * v); };
const level = (i: number, n: number) => Math.max(0.5, Math.round((1.3 + Math.sin(i * 0.8 + n * 2.1)) * 20) / 20);
/** Quantas vezes as partições já trocaram e quando foi a última. */
const swaps = (m: FpsMap, t: number) => { const { every, lasts } = m.sight!, n = Math.max(0, Math.floor((t - lasts) / every)); return { n, at: t - n * every - lasts }; };
/** Altura do topo neste tick. */
export function topOf(m: FpsMap, v: Mover, tick: number): number {
  const t = tick / 60;
  if (v.kind === "bar") {
    const n = Math.floor(t / BARS.every), a = level(v.i, n - 1), b = level(v.i, n);
    return a + (b - a) * ease((t - n * BARS.every) / BARS.move);
  }
  const { n, at } = swaps(m, t), up = (k: number) => +v.on![k % v.on!.length], b = up(n), a = n ? up(n - 1) : b;
  return v.y1 * (a + (b - a) * ease(at / GATES.move));
}
/** A partição vai subir na próxima troca? É o aviso no chão enquanto o olho está aberto. */
export function rising(m: FpsMap, v: Mover, tick: number): boolean {
  const { every } = m.sight!, t = tick / 60, { n } = swaps(m, t), next = v.on![(n + 1) % v.on!.length];
  return t >= every && t % every < m.sight!.lasts && next === "1" && v.on![n % v.on!.length] === "0";
}
/** Para onde leva cada portal. Os quatro primeiros são das zonas; os outros, das faces do balanceador. */
const linksAt = (tick: number) => { const n = Math.floor(tick / 60 / ROUTES.every) % 4; return [0, 1, 2, 3].map((z) => 4 + ((z - n + 4) % 4)).concat([0, 1, 2, 3].map((k) => (k + n) % 4)); };
/** Segundos até as rotas mudarem. */
export const routeIn = (tick: number) => ROUTES.every - ((tick / 60) % ROUTES.every);

const kept = new WeakMap<FpsMap, Map<string, FpsMap>>();
/** O mapa como está neste tick. Enquanto nada se mexe, devolve sempre o mesmo objeto. */
export function mapAt(m: FpsMap, tick: number): FpsMap {
  const base = m.movers || m.portals ? (m.base ?? m) : m;
  if (!base.movers && !base.portals) return m;
  const tops = base.movers?.map((v) => Math.round(topOf(base, v, tick) * 1e4) / 1e4) ?? [], links = base.portals && linksAt(tick), key = `${tops}|${links}`;
  let all = kept.get(base);
  if (!all) kept.set(base, (all = new Map()));
  let now = all.get(key);
  if (!now) {
    const moving = base.movers?.flatMap((v, i) => (tops[i] > 0.02 ? [{ ...v, y1: tops[i] }] : [])) ?? [];
    now = { ...base, base, moving, solids: [...base.solids, ...moving], ...(links && { links }) };
    if (all.size > 90) all.delete(all.keys().next().value!);
    all.set(key, now);
  }
  return now;
}

// ───────────────────────── portais ─────────────────────────

export const PORTAL = { half: 1, height: 2.4 };
type Pt = { x: number; y: number; z: number };
/** Distância até o plano (positiva à frente) e desvio lateral. */
export const beside = (p: Portal, o: Pt) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = o.x - p.x, z = o.z - p.z; return { d: x * c + z * s, lat: z * c - x * s }; };
/** Leva um ponto ou uma direção de um portal ao outro. */
export function through(a: Portal, b: Portal) {
  const turn = b.yaw - a.yaw + Math.PI, c = Math.cos(turn), s = Math.sin(turn);
  const dir = (x: number, z: number) => [x * c - z * s, x * s + z * c] as const;
  return { turn: Math.atan2(s, c), dir, point: (o: Pt): Pt => { const [x, z] = dir(o.x - a.x, o.z - a.z); return { x: b.x + x, y: b.y + o.y - a.y, z: b.z + z }; } };
}
/** O portal que este corpo atravessa andando com esta velocidade, ou -1. */
export function portalFor(m: FpsMap, o: Pt, vx: number, vz: number, near: number, tall: number): number {
  if (!m.links) return -1;
  return m.portals!.findIndex((p) => {
    if (o.y < p.y - 0.1 || o.y + tall > p.y + PORTAL.height || vx * Math.cos(p.yaw) + vz * Math.sin(p.yaw) > -0.1) return false;
    const { d, lat } = beside(p, o);
    return d < near && d > -0.5 && Math.abs(lat) < PORTAL.half - 0.2;
  });
}
