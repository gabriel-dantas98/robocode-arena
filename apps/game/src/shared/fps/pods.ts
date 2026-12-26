/** Mapa vivo: como um ReplicaSet, mantém o total de pods e troca alguns de lugar, sempre com aviso. */
import { DT } from "../content";
import type { FpsMap, Solid } from "./content";
import type { FpsState } from "./sim";

/** Segundos de aviso, segundos de calma, pods por troca; de quantas em quantas trocas um node cai e por quantas fica fora. */
export const POD = { warn: 3, rest: 5, batch: 3, nodeEvery: 5, nodeDown: 2 };
/** Estado de cada lugar: vago, de pé, terminando (ainda sólido) e pendente (ainda não). */
export const VAGO = "0", UP = "1", ENDING = "2", PENDING = "3";
const solidAt = (c: string) => c === UP || c === ENDING;
/** Node de um ponto do mapa: 1 a noroeste, 2 a nordeste, 3 a sudeste, 4 a sudoeste. */
export const nodeAt = (x: number, z: number) => (z < 0 ? (x < 0 ? 0 : 1) : x > 0 ? 2 : 3);
const nodeOf = (s: Solid) => nodeAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);

export const startPods = (m: FpsMap) => (m.sites ?? []).map((_, i) => (i < m.replicas! ? UP : VAGO)).join("");
/** O mapa com os pods deste momento. */
export function liveMap(m: FpsMap, pods: string): FpsMap {
  const base = m.base ?? m;
  return base.sites ? { ...base, base, solids: [...base.solids, ...base.sites.filter((_, i) => solidAt(pods[i]))] } : base;
}

/** Avança o relógio dos pods. Devolve os lugares que acabaram de subir. */
export function stepPods(s: FpsState, random: () => number): Solid[] {
  const sites = s.map.sites, c = s.cluster;
  if (!sites) return [];
  c.t -= DT;
  if (c.t > 0) return [];
  if (/[23]/.test(c.pods)) {
    const born = sites.filter((_, i) => c.pods[i] === PENDING);
    c.pods = c.pods.replaceAll(ENDING, VAGO).replaceAll(PENDING, UP);
    c.t = POD.rest;
    s.map = liveMap(s.map, c.pods);
    return born;
  }
  c.rolls++;
  c.t = POD.warn;
  const turn = c.rolls % POD.nodeEvery, list = [...c.pods];
  const take = (ok: (i: number) => boolean) => { const l = list.flatMap((_, i) => (ok(i) ? [i] : [])); return l.length ? l[Math.floor(random() * l.length)] : -1; };
  if (turn === 0) { c.node = Math.floor(random() * 4); s.events.push({ k: "node", i: c.node, ready: false }); }
  else if (turn === POD.nodeDown && c.node >= 0) { s.events.push({ k: "node", i: c.node, ready: true }); c.node = -1; }
  if (turn === 0) sites.forEach((o, i) => { if (list[i] === UP && nodeOf(o) === c.node) list[i] = ENDING; });
  else for (let k = 0; k < POD.batch; k++) { const i = take((j) => list[j] === UP); if (i >= 0) list[i] = ENDING; }
  // Repõe até o total de réplicas, só em nodes prontos.
  for (let n = list.filter((v) => v === UP).length; n < s.map.replicas!; n++) {
    const i = take((j) => list[j] === VAGO && nodeOf(sites[j]) !== c.node);
    if (i < 0) break;
    list[i] = PENDING;
  }
  c.pods = list.join("");
  return [];
}
