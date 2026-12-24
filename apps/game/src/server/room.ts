/** Uma sala: jogadores, bots, fases e a partida em andamento. Não conhece HTTP nem WebSocket. */
import { Bot } from "../shared/bots";
import {
  BOT_NAMES, CLASS_IDS, COLORS, DT, MAP_IDS, MAX_TANKS, type MapId,
} from "../shared/content";
import {
  encodeBody, encodeScores, encodeShared,
  type ClientMsg, type EndMsg, type Phase, type Profile, type PublicMember, type ResultRow, type RoomConfig,
  type ServerMsg, type SharedSnap, type SnapMsg,
} from "../shared/protocol";
import { addTank, createState, idleInput, removeTank, step, type Input, type SimEvent, type State, type Tank } from "../shared/sim";

export type Conn = { send(msg: ServerMsg): void; raw(json: string): void; buffered(): number; close(): void };
export type Member = Profile & {
  id: number; token: string; team: number; ready: boolean; conn: Conn | null;
  queue: Input[]; last: Input; ack: number;
  /** Relógio da sala em que caiu. */
  offAt: number;
  events: [number, SimEvent][];
  scores: string;
};
type BotEntry = Profile & { id: number; team: number; brain: Bot };

const OFF_TO_BOT = 5, OFF_TO_DROP = 30, EMPTY_TTL = 60, RESULT_TIME = 6;
const MAX_QUEUE = 8, KEEP_QUEUE = 3, MAX_BUFFER = 256 * 1024;

export class Room {
  phase: Phase = "lobby";
  owner = 0;
  members = new Map<number, Member>();
  bots = new Map<number, BotEntry>();
  state: State | null = null;
  private arena: MapId = "datacenter";
  private stand = new Map<number, Bot>();
  private nextId = 1;
  private clock = 0;
  private ticks = 0;
  private timer = 0;
  private lastCount = -1;
  private emptyFor = 0;
  private dirty = false;

  constructor(
    readonly code: string,
    readonly cfg: RoomConfig,
    private readonly opts: { matchSeconds?: number; countdown: number },
  ) {}

  get humans() { let n = 0; for (const m of this.members.values()) if (m.conn) n++; return n; }
  get full() { return this.members.size >= MAX_TANKS; }
  get dead() { return this.emptyFor > EMPTY_TTL; }

  // ───────────── entrada e saída ─────────────

  join(p: Profile, conn: Conn): Member {
    const m: Member = {
      ...p, id: this.nextId++, token: crypto.randomUUID(), team: this.smallTeam(), ready: false, conn,
      queue: [], last: idleInput(), ack: 0, offAt: 0, events: [], scores: "",
    };
    if (this.state && !this.state.over) this.enterMatch(m);
    this.members.set(m.id, m);
    if (!this.members.has(this.owner)) this.owner = m.id;
    this.welcome(m);
    return m;
  }
  reconnect(token: string, conn: Conn): Member | null {
    for (const m of this.members.values()) {
      if (m.token !== token) continue;
      if (m.conn) { m.conn.send({ t: "bye", why: "replaced" }); m.conn.close(); }
      m.conn = conn;
      m.queue = [];
      m.ack = 0;
      m.last = idleInput(m.last.aim);
      m.events = [];
      m.scores = "";
      this.stand.delete(m.id);
      this.welcome(m);
      return m;
    }
    return null;
  }
  private welcome(m: Member) {
    m.conn?.send({ t: "welcome", id: m.id, token: m.token, code: this.code });
    this.emptyFor = 0;
    this.lastCount = -1;
    this.broadcastRoom();
  }
  disconnect(m: Member, conn: Conn) {
    if (m.conn !== conn) return;
    m.conn = null;
    m.offAt = this.clock;
    m.queue = [];
    m.last = idleInput(m.last.aim);
    this.dirty = true;
  }
  leave(m: Member) {
    if (!this.members.delete(m.id)) return;
    m.conn = null;
    this.stand.delete(m.id);
    const s = this.state;
    if (s && !s.over) {
      // Um bot herda o tanque enquanto a sala precisar completar vagas.
      if (s.tanks.length <= this.target()) this.addBot(m.team, m.id);
      else removeTank(s, m.id);
    }
    if (this.owner === m.id) {
      const rest = [...this.members.values()];
      this.owner = (rest.find((x) => x.conn) ?? rest[0])?.id ?? 0;
    }
    this.dirty = true;
  }

  private enterMatch(m: Member) {
    const s = this.state!;
    const bots = [...this.bots.values()];
    if (s.mode === "teams") {
      const humans = [0, 0];
      for (const x of this.members.values()) humans[x.team]++;
      m.team = humans[1] < humans[0] ? 1 : 0;
    }
    const out = bots.find((b) => b.team === m.team) ?? bots[0];
    if (out) {
      if (s.mode === "teams") m.team = out.team;
      this.bots.delete(out.id);
      removeTank(s, out.id);
    }
    addTank(s, { id: m.id, cls: m.cls, team: m.team });
    this.flushEvents();
  }
  private smallTeam(): number {
    const n = [0, 0];
    for (const m of [...this.members.values(), ...this.bots.values()]) n[m.team]++;
    return n[1] < n[0] ? 1 : 0;
  }
  private addBot(team: number, id = this.nextId++) {
    const all = [...this.bots.values(), ...this.members.values()];
    const names = BOT_NAMES.filter((n) => !all.some((b) => b.name === n));
    const colors = COLORS.filter((c) => !all.some((b) => b.color === c));
    const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
    const tank = this.state?.tanks.find((t) => t.id === id);
    this.bots.set(id, {
      id, team, name: pick(names) ?? `Bot ${id}`, color: pick(colors.length ? colors : COLORS), cls: tank?.cls ?? pick(CLASS_IDS),
      brain: new Bot(this.cfg.level, (Math.random() * 2 ** 32) >>> 0),
    });
  }
  /** Total de tanques desejado, contando humanos; uma partida precisa de dois. */
  private target() { return Math.max(2, this.cfg.fill); }

  // ───────────── mensagens ─────────────

  handle(m: Member, msg: ClientMsg) {
    const boss = m.id === this.owner;
    const idle = this.phase === "lobby" || this.phase === "result";
    switch (msg.t) {
      case "in":
        if (this.phase !== "match") return;
        for (const i of msg.i) if (i.seq > (m.queue.at(-1)?.seq ?? m.ack)) m.queue.push(i);
        return;
      case "me": Object.assign(m, msg.me); break;
      case "team": if (!idle || this.cfg.mode !== "teams") return; m.team = msg.team; break;
      case "ready": m.ready = msg.on; break;
      case "cfg": if (!boss || !idle) return; Object.assign(this.cfg, msg.cfg); break;
      case "start": if (boss && idle) this.start(); return;
      case "abort": if (boss && (this.phase === "match" || this.phase === "countdown")) this.toLobby(); return;
      case "ping": m.conn?.send({ t: "pong", c: msg.c }); return;
      default: return;
    }
    this.dirty = true;
  }

  start() {
    this.bots.clear();
    this.stand.clear();
    // O sorteio não repete o mapa anterior.
    const pool = MAP_IDS.filter((m) => m !== this.arena);
    this.arena = this.cfg.map === "random" ? pool[Math.floor(Math.random() * pool.length)] : this.cfg.map;
    const s = createState({
      map: this.arena, mode: this.cfg.mode, seed: (Math.random() * 2 ** 32) >>> 0, duration: this.opts.matchSeconds,
    });
    while (this.members.size + this.bots.size < this.target()) this.addBot(this.smallTeam());
    this.balance();
    for (const p of [...this.members.values(), ...this.bots.values()]) addTank(s, p);
    s.events = [];
    this.state = s;
    for (const m of this.members.values()) {
      m.queue = []; m.ack = 0; m.last = idleInput(); m.events = []; m.scores = ""; m.ready = false;
    }
    this.phase = "countdown";
    this.timer = this.opts.countdown;
    this.lastCount = -1;
    this.broadcastRoom();
    this.sendSnapshots();
  }
  /** Times com diferença de mais de um jogador são equilibrados, movendo quem entrou por último. */
  private balance() {
    if (this.cfg.mode !== "teams") return;
    const all = [...this.members.values(), ...this.bots.values()];
    for (;;) {
      const a = all.filter((p) => p.team === 0), b = all.filter((p) => p.team === 1);
      if (Math.abs(a.length - b.length) <= 1) return;
      (a.length > b.length ? a : b).at(-1)!.team ^= 1;
    }
  }
  private toLobby() {
    this.phase = "lobby";
    this.state = null;
    this.bots.clear();
    this.stand.clear();
    this.broadcastRoom();
  }

  // ───────────── tempo ─────────────

  tick() {
    this.clock += DT;
    this.ticks++;
    this.emptyFor = this.humans ? 0 : this.emptyFor + DT;
    for (const m of [...this.members.values()]) {
      if (!m.conn && this.clock - m.offAt > OFF_TO_DROP) this.leave(m);
    }
    if (this.phase === "countdown") {
      this.timer -= DT;
      const left = Math.ceil(this.timer);
      if (left !== this.lastCount && left > 0) { this.lastCount = left; this.broadcast({ t: "count", left }); }
      if (this.timer <= 0) { this.phase = "match"; this.broadcast({ t: "count", left: 0 }); this.dirty = true; }
    } else if (this.phase === "match") this.play(this.state!);
    else if (this.phase === "result") {
      this.timer -= DT;
      if (this.timer <= 0) this.toLobby();
    }
    if (this.dirty) this.broadcastRoom();
  }

  private play(s: State) {
    const inputs = new Map<number, Input>();
    for (const t of s.tanks) {
      const bot = this.bots.get(t.id);
      if (bot) { inputs.set(t.id, bot.brain.think(s, t)); continue; }
      const m = this.members.get(t.id);
      if (!m) continue;
      if (!t.alive) t.cls = m.cls; // troca de classe vale no próximo renascimento
      if (!m.conn) {
        if (this.clock - m.offAt > OFF_TO_BOT) {
          let b = this.stand.get(m.id);
          if (!b) this.stand.set(m.id, (b = new Bot("mid", m.id)));
          inputs.set(t.id, b.think(s, t));
        } else inputs.set(t.id, m.last);
        continue;
      }
      inputs.set(t.id, nextInput(m));
    }
    step(s, inputs);
    this.flushEvents();
    if (s.over) {
      this.sendSnapshots();
      this.phase = "result";
      this.timer = RESULT_TIME;
      this.broadcast(this.results(s));
      this.dirty = true;
    } else if (this.ticks % 2 === 0) this.sendSnapshots();
  }
  private flushEvents() {
    const s = this.state!;
    if (!s.events.length) return;
    for (const m of this.members.values()) {
      if (!m.conn) continue;
      for (const e of s.events) m.events.push([s.tick, e]);
      if (m.events.length > 400) m.events.splice(0, m.events.length - 400);
    }
    s.events = [];
  }
  private sendSnapshots() {
    const s = this.state!;
    // A parte comum é serializada uma vez e completada com os campos de cada jogador.
    const shared = JSON.stringify(encodeShared(s)).slice(0, -1);
    const scores = encodeScores(s), key = JSON.stringify(scores);
    for (const m of this.members.values()) {
      if (!m.conn || m.conn.buffered() > MAX_BUFFER) continue;
      const t = s.tanks.find((x) => x.id === m.id);
      const own: Omit<SnapMsg, keyof SharedSnap> = {
        a: m.ack, me: t ? encodeBody(t) : null, w: t && !t.alive ? Math.round(t.respawnT * 10) / 10 : 0,
        ...(m.scores !== key && { S: scores }), ...(m.events.length && { E: m.events }),
      };
      m.conn.raw(`${shared},${JSON.stringify(own).slice(1)}`);
      m.scores = key;
      m.events = [];
    }
  }

  private results(s: State): EndMsg {
    const info = new Map<number, Profile & { bot: boolean }>();
    for (const m of this.members.values()) info.set(m.id, { ...m, bot: false });
    for (const b of this.bots.values()) info.set(b.id, { ...b, bot: true });
    const row = (t: Tank): ResultRow => {
      const p = info.get(t.id)!;
      return {
        id: t.id, name: p.name, color: p.color, cls: t.cls, bot: p.bot, team: t.team, score: t.score, kills: t.kills,
        deaths: t.deaths, assists: t.assists, dealt: Math.round(t.dealt), streak: t.bestStreak, level: t.level, minor: t.minor, patch: t.patch,
        accuracy: t.shots ? Math.min(1, t.hits / t.shots) : 0,
      };
    };
    const rows = s.tanks.map(row).sort((a, b) =>
      (s.mode === "ffa" && +(b.id === s.winner) - +(a.id === s.winner)) || b.score - a.score || b.dealt - a.dealt);
    return { t: "end", mode: s.mode, winner: s.winner, teamScore: s.teamScore, rows, highlight: highlight(rows) };
  }

  // ───────────── envio ─────────────

  broadcast(msg: ServerMsg) { for (const m of this.members.values()) m.conn?.send(msg); }
  broadcastRoom() {
    this.dirty = false;
    const members: PublicMember[] = [];
    for (const m of this.members.values())
      members.push({ id: m.id, name: m.name, color: m.color, cls: m.cls, team: m.team, ready: m.ready, bot: false, on: !!m.conn });
    for (const b of this.bots.values())
      members.push({ id: b.id, name: b.name, color: b.color, cls: b.cls, team: b.team, ready: true, bot: true, on: true });
    this.broadcast({ t: "room", code: this.code, phase: this.phase, owner: this.owner, arena: this.arena, ...this.cfg, members });
  }
}

/** Consome uma entrada por tick; sem novidade, repete a última. */
export function nextInput(m: Pick<Member, "queue" | "last" | "ack">): Input {
  if (m.queue.length > MAX_QUEUE) {
    // Atrasou demais: descarta o excesso, mas não perde toques de botão.
    const cut = m.queue.splice(0, m.queue.length - KEEP_QUEUE);
    const head = m.queue[0];
    for (const c of cut) { head.dash ||= c.dash; head.ability ||= c.ability; head.fire ||= c.fire; }
  }
  const i = m.queue.shift();
  if (i) { m.last = i; m.ack = i.seq; }
  return m.last;
}

export function highlight(rows: ResultRow[]): EndMsg["highlight"] {
  const top = (k: "streak" | "dealt" | "accuracy" | "assists", list = rows) => list.reduce((a, b) => (b[k] > a[k] ? b : a), list[0]);
  if (!rows.length) return null;
  const s = top("streak");
  if (s.streak >= 5) return { id: s.id, title: "Uptime de 99,99%", text: `${s.streak} eliminações sem cair` };
  const sharp = rows.filter((r) => r.kills >= 3);
  const a = sharp.length ? top("accuracy", sharp) : null;
  if (a && a.accuracy >= 0.45) return { id: a.id, title: "Passou no primeiro teste", text: `${Math.round(a.accuracy * 100)}% de precisão` };
  const h = top("assists");
  if (h.assists >= 5) return { id: h.id, title: "Pair programming", text: `${h.assists} assistências` };
  const d = top("dealt");
  return d.dealt > 0 ? { id: d.id, title: "Carga em produção", text: `${d.dealt} de dano causado` } : null;
}
