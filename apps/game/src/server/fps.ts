/** Partida em primeira pessoa dentro de uma sala: entradas, bots, estados e resultado. */
import type { BotLevel } from "../shared/content";
import { FpsBot } from "../shared/fps/bots";
import { encodeFpsBody, encodeFpsScores, encodeFpsShared, type FpsSnap } from "../shared/fps/protocol";
import { addPlayer, createFps, removePlayer, stepFps, type FpsEvent, type FpsInput } from "../shared/fps/sim";
import type { EndMsg, Profile, ResultRow } from "../shared/protocol";
import { highlight, nextInput, type Member } from "./room";

const MAX_BUFFER = 256 * 1024;
const round = (e: FpsEvent): FpsEvent => {
  const o = { ...e } as Record<string, unknown>;
  for (const k of ["x", "y", "z", "yaw", "pitch"]) if (typeof o[k] === "number") o[k] = Math.round((o[k] as number) * 1000) / 1000;
  return o as FpsEvent;
};

export class FpsMatch {
  readonly state;
  private brains = new Map<number, FpsBot>();
  /** Eventos e placar já entregues, por jogador. */
  private out = new Map<number, { events: [number, FpsEvent][]; scores: string }>();

  constructor(ids: number[], private readonly o: { seed: number; duration?: number; level: BotLevel }) {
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
    const s = this.state, inputs = new Map<number, FpsInput>(), people = new Map([...members].map((m) => [m.id, m]));
    for (const p of s.players) {
      const m = people.get(p.id);
      if (m?.conn) inputs.set(p.id, nextInput(m.fps));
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
    return { t: "end", mode: "fps", winner: s.winner, teamScore: [0, 0], rows, highlight: highlight(rows) };
  }
}
