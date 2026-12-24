/** Conexões, salas e laço de simulação. Não sabe onde roda: Bun e Cloudflare só entregam os sockets. */
import { DT, isFps } from "../shared/content";
import { parseClient, PROTOCOL, type ClientMsg } from "../shared/protocol";
import { Room, type Conn, type Member } from "./room";

export type HubOptions = {
  version: string;
  maxConnections: number;
  maxRooms: number;
  matchSeconds?: number;
  countdown: number;
  log: (level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) => void;
};
/** O que cada ambiente precisa saber fazer com um socket. */
export type Wire = { send(json: string): void; close(code: number, why?: string): void; buffered(): number };
export type Socket = {
  wire: Wire; conn: Conn; room: Room | null; member: Member | null;
  winStart: number; count: number; badStart: number; bad: number; born: number; seen: number;
};

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RATE = 90, BAD_LIMIT = 20;
export const MAX_MESSAGE = 8192;
export const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'self'",
};

export function sameOrigin(origin: string | null, host: string | null, allowed: string[]): boolean {
  if (!origin) return true;
  try { return new URL(origin).host === host || allowed.includes(origin); } catch { return false; }
}

export function createHub(o: HubOptions) {
  const rooms = new Map<string, Room>();
  const sockets = new Set<Socket>();
  const costs: number[] = [];

  const newCode = () => {
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => ALPHABET[b % 32]).join("");
      if (!rooms.has(code)) return code;
    }
  };
  const create = (cfg: Room["cfg"]) => {
    if (rooms.size >= o.maxRooms) return null;
    const r = new Room(newCode(), cfg, { matchSeconds: o.matchSeconds, countdown: o.countdown });
    rooms.set(r.code, r);
    o.log("info", "sala criada", { code: r.code, mode: cfg.mode });
    return r;
  };

  function hello(ws: Socket, msg: Extract<ClientMsg, { t: "hello" }>) {
    const conn = ws.conn;
    if (msg.v !== PROTOCOL) return conn.send({ t: "err", code: "version" });
    let room: Room | null = null;
    let fresh = false;
    if (msg.do === "join") {
      room = rooms.get(msg.code) ?? null;
      if (!room) return conn.send({ t: "err", code: "notfound" });
      const back = msg.token ? room.reconnect(msg.token, conn) : null;
      if (back) { ws.room = room; ws.member = back; return; }
      if (room.full) return conn.send({ t: "err", code: "full" });
    } else {
      if (msg.do === "quick")
        for (const r of rooms.values()) if (r.cfg.pub && (isFps(msg.mode) || isFps(r.cfg.mode) ? r.cfg.mode === msg.mode : true) && !r.full && r.humans > (room?.humans ?? 0)) room = r;
      if (!room) {
        const solo = msg.do === "train";
        room = create({ mode: msg.mode ?? "ffa", fill: solo ? 6 : 8, level: msg.level ?? "mid", pub: msg.do === "quick", map: "random" });
        fresh = msg.do !== "create";
      }
      if (!room) return conn.send({ t: "err", code: "limit" });
    }
    ws.member = room.join(msg.me, conn);
    ws.room = room;
    if (fresh) room.start();
  }

  function onMessage(ws: Socket, raw: string | Uint8Array) {
    const d = ws, now = performance.now();
    d.seen = now;
    if (now - d.winStart > 1000) { d.winStart = now; d.count = 0; }
    // Rajadas acontecem após uma travada da rede; só o excesso é ignorado.
    if (++d.count > RATE) return;
    const msg = parseClient(raw);
    if (!msg || (msg.t === "hello") === !!d.member) {
      if (now - d.badStart > 10_000) { d.badStart = now; d.bad = 0; }
      if (++d.bad >= BAD_LIMIT) { d.conn.send({ t: "bye", why: "abuse" }); ws.wire.close(1008, "abuse"); }
      return;
    }
    if (msg.t === "hello") return hello(ws, msg);
    if (msg.t === "leave") {
      d.room!.leave(d.member!);
      d.room = d.member = null;
      return ws.wire.close(1000);
    }
    d.room!.handle(d.member!, msg);
  }

  function health() {
    const sorted = [...costs].sort((a, b) => a - b);
    const round = (v = 0) => Math.round(v * 1000) / 1000;
    return {
      ok: true, version: o.version, rooms: rooms.size, connections: sockets.size,
      tickMsAvg: round(costs.reduce((a, b) => a + b, 0) / (costs.length || 1)),
      tickMsP99: round(sorted[Math.floor(sorted.length * 0.99)]),
    };
  }

  function tickAll() {
    const t0 = performance.now();
    for (const [code, r] of rooms) {
      try {
        r.tick();
      } catch (e) {
        o.log("error", "sala encerrada por erro", { code, error: e instanceof Error ? e.stack : String(e) });
        for (const m of r.members.values()) { m.conn?.send({ t: "bye", why: "error" }); m.conn?.close(); }
        rooms.delete(code);
        continue;
      }
      if (r.dead) { rooms.delete(code); o.log("info", "sala vazia removida", { code }); }
    }
    costs.push(performance.now() - t0);
    if (costs.length > 3600) costs.shift();
  }
  // O laço só existe enquanto há alguém conectado ou uma sala aberta.
  let loop: ReturnType<typeof setInterval> | null = null, sweeper: ReturnType<typeof setInterval> | null = null;
  function sleep() {
    if (loop) clearInterval(loop);
    if (sweeper) clearInterval(sweeper);
    loop = sweeper = null;
  }
  function wake() {
    if (loop) return;
    let next = performance.now();
    loop = setInterval(() => {
      const now = performance.now();
      // Depois de uma pausa longa, não tenta recuperar tudo de uma vez.
      if (now - next > 250) next = now;
      while (now >= next) { tickAll(); next += DT * 1000; }
      if (!sockets.size && !rooms.size) sleep();
    }, 4);
    sweeper = setInterval(() => {
      const now = performance.now();
      // O navegador manda um ping a cada 2 s, então silêncio longo é conexão morta.
      for (const ws of sockets) if ((!ws.member && now - ws.born > 15_000) || now - ws.seen > 40_000) ws.wire.close(1000);
    }, 5000);
  }

  return {
    rooms, health,
    get full() { return sockets.size >= o.maxConnections; },
    get awake() { return !!loop; },
    open(wire: Wire): Socket {
      const conn: Conn = { raw: wire.send, send: (m) => wire.send(JSON.stringify(m)), buffered: wire.buffered, close: () => wire.close(1000) };
      const ws: Socket = { wire, conn, room: null, member: null, winStart: 0, count: 0, badStart: 0, bad: 0, born: performance.now(), seen: performance.now() };
      sockets.add(ws);
      wake();
      return ws;
    },
    message: onMessage,
    closed(ws: Socket) {
      if (sockets.delete(ws) && ws.member) ws.room!.disconnect(ws.member, ws.conn);
    },
    stop() {
      sleep();
      for (const ws of sockets) { ws.conn.send({ t: "bye", why: "shutdown" }); ws.wire.close(1001, "shutdown"); }
    },
  };
}
