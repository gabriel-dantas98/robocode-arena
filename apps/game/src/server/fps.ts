/** Partida em primeira pessoa dentro de uma sala: entradas, bots, estados e resultado. */
import type { BotLevel } from "../shared/content";
import { FpsBot } from "../shared/fps/bots";
import type { FpsMapId } from "../shared/fps/content";
import { encodeFpsBody, encodeFpsScores, encodeFpsShared, type FpsSnap } from "../shared/fps/protocol";
import { addPlayer, createFps, idleFps, removePlayer, stepFps, type FpsEvent, type FpsInput } from "../shared/fps/sim";
import type { EndMsg, Profile, ResultRow } from "../shared/protocol";
import { highlight, type Feed, type Member } from "./room";

const MAX_BUFFER = 256 * 1024;
const round = (e: FpsEvent): FpsEvent => {
  const o = { ...e } as Record<string, unknown>;
  for (const k of ["x", "y", "z", "yaw", "pitch", "vx", "vy", "vz"]) if (typeof o[k] === "number") o[k] = Math.round((o[k] as number) * 1000) / 1000;
  return o as FpsEvent;
};

/** Folga da fila, em ticks, contra oscilação; quanto atraso pode ser recuperado; entradas extras por tick. */
const KEEP = 4, LAG = 30, EXTRA = 3;
/**
 * Entradas de um jogador neste tick. O servidor não inventa nem repete comandos: sem notícia, o jogador espera
 * e o atraso vira crédito, gasto quando as entradas chegam. O crédito limita o total ao tempo que passou,
 * então mandar entradas demais não acelera ninguém.
 */
export function drain(m: Feed<FpsInput>): FpsInput[] {
  const owed = Math.min(LAG, (m.owed ?? 0) + 0.01); // 1% de folga para relógios adiantados
  if (!m.queue.length) {
    m.quiet = (m.quiet ?? 0) + 1;
    if (m.quiet > LAG) { m.owed = owed; return [{ ...idleFps(m.last.yaw), pitch: m.last.pitch, weapon: m.last.weapon }]; }
    m.owed = Math.min(LAG, owed + 1);
    return [];
  }
  m.quiet = 0;
  const extra = Math.max(0, Math.min(EXTRA, Math.floor(owed), m.queue.length - 1 - KEEP));
  m.owed = owed - extra;
  // Mais atraso do que dá para recuperar: descarta o excesso, sem perder toques.
  if (owed < 1 && m.queue.length > KEEP + 8) {
    const cut = m.queue.splice(0, m.queue.length - KEEP), head = m.queue[0];
    for (const c of cut) for (const k of ["dash", "fire", "jump", "nade"] as const) if (c[k]) head[k] = true;
  }
  const out = m.queue.splice(0, 1 + extra);
  m.last = out[out.length - 1];
  m.ack = m.last.seq;
  return out;
}

export class FpsMatch {
  readonly state;
  private brains = new Map<number, FpsBot>();
  /** Eventos e placar já entregues, por jogador. */
  private out = new Map<number, { events: [number, FpsEvent][]; scores: string }>();

  constructor(ids: number[], private readonly o: { seed: number; duration?: number; level: BotLevel; mode: "fps" | "gungame"; map: FpsMapId }) {
    this.state = createFps(o);
    for (const id of ids) addPlayer(this.state, id);
    this.state.events = [];
  }
  get over() { return this.state.over; }
  get size() { return this.state.players.length; }
  /** Quem chega no meio toma o lugar de um bot. */
  enter(id: number, bots: Map<number, unknown>) {
    const bot = [...bots.keys()][0];
    if (bot !== undefined) { bots.delete(bot); this.leave(bot); }
    addPlayer(this.state, id);
  }
  back(id: number) { this.out.delete(id); this.brains.delete(id); }
  leave(id: number) { removePlayer(this.state, id); this.back(id); }

  step(members: Iterable<Member>, gone: (m: Member) => boolean) {
    const s = this.state, inputs = new Map<number, FpsInput | FpsInput[]>(), people = new Map([...members].map((m) => [m.id, m]));
    for (const p of s.players) {
      const m = people.get(p.id);
      if (m?.conn) inputs.set(p.id, drain(m.fps));
      else if (m && !gone(m)) inputs.set(p.id, m.fps.last);
      else {
        let b = this.brains.get(p.id);
        if (!b) this.brains.set(p.id, (b = new FpsBot(this.o.level, this.o.seed + p.id * 977)));
        inputs.set(p.id, b.think(s, p));
      }
    }
    stepFps(s, inputs);
    if (!s.events.length) return;
    const events = s.events.map((e) => [s.tick, round(e)] as [number, FpsEvent]);
    for (const m of people.values()) if (m.conn) { const q = this.queue(m.id).events; q.push(...events); if (q.length > 600) q.splice(0, q.length - 600); }
    s.events = [];
  }
  private queue(id: number) { let q = this.out.get(id); if (!q) this.out.set(id, (q = { events: [], scores: "" })); return q; }

  send(members: Iterable<Member>) {
    const s = this.state, shared = JSON.stringify(encodeFpsShared(s)).slice(0, -1), scores = encodeFpsScores(s), key = JSON.stringify(scores);
    for (const m of members) {
      if (!m.conn || m.conn.buffered() > MAX_BUFFER) continue;
      const p = s.players.find((x) => x.id === m.id), q = this.queue(m.id);
      const own: Partial<FpsSnap> = {
        a: m.fps.ack, me: p ? encodeFpsBody(p) : null, w: p && !p.alive ? Math.round(p.respawnT * 10) / 10 : 0,
        ...(q.scores !== key && { S: scores }), ...(q.events.length && { E: q.events }),
      };
      m.conn.raw(`${shared},${JSON.stringify(own).slice(1)}`);
      q.scores = key;
      q.events = [];
    }
  }
  results(info: Map<number, Profile & { bot: boolean }>): EndMsg {
    const s = this.state;
    const rows = s.players.map((p): ResultRow => ({
      ...info.get(p.id)!, id: p.id, team: -1, score: p.score, kills: p.kills, deaths: p.deaths, assists: p.assists, dealt: Math.round(p.dealt),
      streak: p.bestStreak, level: p.level, minor: p.minor, patch: p.patch, accuracy: p.shots ? p.hits / p.shots : 0,
    })).sort((a, b) => +(b.id === s.winner) - +(a.id === s.winner) || b.score - a.score || b.dealt - a.dealt);
    return { t: "end", mode: this.o.mode, winner: s.winner, teamScore: [0, 0], rows, highlight: highlight(rows) };
  }
}
