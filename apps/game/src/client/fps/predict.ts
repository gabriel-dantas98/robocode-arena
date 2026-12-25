/** Predição do próprio jogador e interpolação dos outros no modo em primeira pessoa. */
import { DT, TICK_RATE } from "../../shared/content";
import { mapAt } from "../../shared/fps/live";
import { CLUSTER, FPS, type FpsMap } from "../../shared/fps/content";
import { decodeFpsBody, decodePlayer, FF, type FpsSnap, type NetPlayer } from "../../shared/fps/protocol";
import { control, type FpsActs, type FpsBody, type FpsInput } from "../../shared/fps/sim";
import { angleDiff } from "../../shared/sim";

/** Atraso com que os outros são desenhados. Curto, para caber na compensação do servidor. */
export const FPS_DELAY = 0.067;

export class FpsPredictor {
  map: FpsMap = CLUSTER;
  body: FpsBody | null = null;
  /** Tick em que o servidor vai aplicar a última entrada: é nele que barras, partições e portais são conferidos. */
  tick = 0;
  /** Tamanho da última correção, para diagnóstico e testes. */
  correction = 0;
  private off = { x: 0, y: 0, z: 0 };
  private prev = { x: 0, y: 0, z: 0 };
  private pending: FpsInput[] = [];

  reset() { this.body = null; this.pending = []; this.off = { x: 0, y: 0, z: 0 }; }
  push(i: FpsInput): FpsActs | null {
    const b = this.body;
    if (!b?.alive) return null;
    const { x, y, z } = b;
    this.prev = { x: b.x, y: b.y, z: b.z };
    this.pending.push(i);
    if (this.pending.length > 180) this.pending.shift();
    const acts = control(mapAt(this.map, ++this.tick), b, i);
    if (acts.warp) { this.prev = { x: b.x, y: b.y, z: b.z }; this.off = { x: 0, y: 0, z: 0 }; return acts; }
    // Empurrado por uma partição que subiu: a câmera acompanha sem tranco.
    if (Math.hypot(b.x - x, b.z - z) > 0.6) { this.off.x += x - b.x; this.off.z += z - b.z; this.prev.x = b.x; this.prev.z = b.z; }
    // Degraus: a câmera sobe aos poucos, sem trancos.
    if (b.ground && Math.abs(b.y - y) > 0.12 && Math.abs(b.y - y) <= FPS.step + 0.01) { this.off.y += y - b.y; this.prev.y = b.y; }
    return acts;
  }
  reconcile(s: FpsSnap) {
    this.tick = s.k;
    if (!s.me) return this.reset();
    const next = decodeFpsBody(s.me), old = this.body;
    this.body = next;
    if (!next.alive || !old?.alive) {
      this.pending = [];
      this.off = { x: 0, y: 0, z: 0 };
      this.prev = { x: next.x, y: next.y, z: next.z };
      return;
    }
    this.pending = this.pending.filter((i) => i.seq > s.a);
    for (const i of this.pending) control(mapAt(this.map, ++this.tick), next, i);
    const d = { x: old.x - next.x, y: old.y - next.y, z: old.z - next.z };
    this.correction = Math.hypot(d.x, d.y, d.z);
    if (this.correction > 4) { this.off = { x: 0, y: 0, z: 0 }; this.prev = { x: next.x, y: next.y, z: next.z }; return; }
    for (const k of ["x", "y", "z"] as const) { this.off[k] += d[k]; this.prev[k] -= d[k]; }
  }
  /** Posição para desenhar; `alpha` é a fração até o próximo tick local. */
  view(alpha: number, dt: number) {
    const b = this.body!, k = Math.exp(-dt * 14), out = { x: 0, y: 0, z: 0 };
    for (const a of ["x", "y", "z"] as const) { this.off[a] *= k; out[a] = this.prev[a] + (b[a] - this.prev[a]) * alpha + this.off[a]; }
    return out;
  }
}

export class FpsInterp {
  private snaps: { k: number; t: Map<number, NetPlayer>; pickups: string }[] = [];
  private offset: number | null = null;
  reset() { this.snaps = []; this.offset = null; }
  add(m: FpsSnap, now: number) {
    const last = this.snaps.at(-1);
    if (last && m.k < last.k) this.reset(); // partida nova
    const o = m.k * DT - now;
    if (this.offset === null || Math.abs(o - this.offset) > 0.5) this.offset = o;
    else this.offset += (o - this.offset) * 0.05;
    this.snaps.push({ k: m.k, t: new Map(m.T.map((r) => [r[0], decodePlayer(r)])), pickups: m.P });
    if (this.snaps.length > 40) this.snaps.shift();
  }
  /** Tick que está na tela. É ele que o servidor usa para conferir os tiros. */
  tick(now: number) {
    const at = (now + (this.offset ?? 0) - FPS_DELAY) * TICK_RATE;
    return Math.max(0, Math.min(at, this.snaps.at(-1)?.k ?? 0));
  }
  sample(now: number): { players: NetPlayer[]; pickups: string } | null {
    if (!this.snaps.length) return null;
    const at = this.tick(now);
    while (this.snaps.length > 2 && this.snaps[1].k <= at) this.snaps.shift();
    const a = this.snaps[0], b = this.snaps[1] ?? a, f = b.k > a.k ? Math.max(0, Math.min(1, (at - a.k) / (b.k - a.k))) : 1;
    return {
      pickups: b.pickups,
      players: [...b.t.values()].map((t) => {
        const p = a.t.get(t.id);
        // Renascer não desliza pelo mapa.
        if (!p || !(p.flags & FF.alive) || !(t.flags & FF.alive) || Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) > 3) return f < 0.5 && p ? p : t;
        return { ...t, x: p.x + (t.x - p.x) * f, y: p.y + (t.y - p.y) * f, z: p.z + (t.z - p.z) * f, yaw: p.yaw + angleDiff(t.yaw, p.yaw) * f, pitch: p.pitch + (t.pitch - p.pitch) * f };
      }),
    };
  }
}

/** Acertos já mostrados na hora do tiro, à espera da confirmação do servidor. */
export class Guesses {
  private list: { id: number; d: number; until: number }[] = [];
  reset() { this.list = []; }
  add(id: number, d: number, now: number) { this.list.push({ id, d, until: now + 1 }); }
  /** Dano mostrado que o servidor ainda não confirmou. */
  pending(id: number, now: number) { return this.list.reduce((n, g) => n + (g.id === id && g.until > now ? g.d : 0), 0); }
  /** Verdadeiro se este acerto já apareceu na tela. */
  confirm(id: number, now: number): boolean {
    this.list = this.list.filter((g) => g.until > now);
    const i = this.list.findIndex((g) => g.id === id);
    if (i >= 0) this.list.splice(i, 1);
    return i >= 0;
  }
}

/** Gatilho: um clique dado durante a recarga ou a troca de arma vale por 250 ms, em vez de se perder. */
export class Trigger {
  private left = 0;
  reset() { this.left = 0; }
  /** `charges` é a arma que precisa segurar: nela o clique guardado viraria uma carga pela metade. */
  pull(o: { tap: boolean; held: boolean; charges: boolean }): boolean {
    this.left = o.charges ? 0 : o.tap ? Math.round(0.25 / DT) : Math.max(0, this.left - 1);
    return o.held || this.left > 0;
  }
  fired() { this.left = 0; }
}
