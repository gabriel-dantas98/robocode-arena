/** HTTP, WebSocket e laço de simulação. */
import { join, normalize } from "node:path";
import { DT } from "../shared/content";
import { parseClient, PROTOCOL, type ClientMsg, type ServerMsg } from "../shared/protocol";
import { Room, type Conn, type Member } from "./room";

export type Options = {
  port: number;
  dist: string;
  version: string;
  maxConnections: number;
  maxRooms: number;
  matchSeconds?: number;
  countdown: number;
  allowedOrigins: string[];
  log: (level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) => void;
};
type Data = {
  room: Room | null; member: Member | null; conn: Conn | null;
  winStart: number; count: number; badStart: number; bad: number; born: number;
};
type Socket = Bun.ServerWebSocket<Data>;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RATE = 90, BAD_LIMIT = 20;
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'self'",
};

const NO_CLASSIC = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Clássico indisponível</title>
<body style="font:20px sans-serif;background:#0a1016;color:#f2f5f7;display:grid;place-content:center;min-height:90vh;padding:24px"><h1>O Clássico não está neste endereço</h1><p>Aqui só roda o jogo novo.</p><a href="/" style="color:#2fe0c8">Voltar ao jogo</a>`;

export function createApp(o: Options) {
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
    const conn = ws.data.conn!;
    if (msg.v !== PROTOCOL) return conn.send({ t: "err", code: "version" });
    let room: Room | null = null;
    let fresh = false;
    if (msg.do === "join") {
      room = rooms.get(msg.code) ?? null;
      if (!room) return conn.send({ t: "err", code: "notfound" });
      const back = msg.token ? room.reconnect(msg.token, conn) : null;
      if (back) { ws.data.room = room; ws.data.member = back; return; }
      if (room.full) return conn.send({ t: "err", code: "full" });
    } else {
      if (msg.do === "quick")
        for (const r of rooms.values()) if (r.cfg.pub && !r.full && r.humans > (room?.humans ?? 0)) room = r;
      if (!room) {
        const solo = msg.do === "train";
        room = create({ mode: "ffa", fill: solo ? 6 : 8, level: msg.level ?? "mid", pub: msg.do === "quick", map: "random" });
        fresh = msg.do !== "create";
      }
      if (!room) return conn.send({ t: "err", code: "limit" });
    }
    ws.data.member = room.join(msg.me, conn);
    ws.data.room = room;
    if (fresh) room.start();
  }

  function onMessage(ws: Socket, raw: string | Buffer) {
    const d = ws.data, now = performance.now();
    if (now - d.winStart > 1000) { d.winStart = now; d.count = 0; }
    // Rajadas acontecem após uma travada da rede; só o excesso é ignorado.
    if (++d.count > RATE) return;
    const msg = parseClient(raw);
    if (!msg || (msg.t === "hello") === !!d.member) {
      if (now - d.badStart > 10_000) { d.badStart = now; d.bad = 0; }
      if (++d.bad >= BAD_LIMIT) { d.conn!.send({ t: "bye", why: "abuse" }); ws.close(1008, "abuse"); }
      return;
    }
    if (msg.t === "hello") return hello(ws, msg);
    if (msg.t === "leave") {
      d.room!.leave(d.member!);
      d.room = d.member = null;
      return ws.close(1000);
    }
    d.room!.handle(d.member!, msg);
  }

  const server = Bun.serve<Data>({
    port: o.port,
    hostname: "0.0.0.0",
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/ws/game") {
        const origin = req.headers.get("origin");
        if (origin && !sameOrigin(origin, req) && !o.allowedOrigins.includes(origin)) return new Response("origem não permitida", { status: 403 });
        if (sockets.size >= o.maxConnections) return new Response("servidor cheio", { status: 503 });
        const data: Data = { room: null, member: null, conn: null, winStart: 0, count: 0, badStart: 0, bad: 0, born: performance.now() };
        return srv.upgrade(req, { data }) ? undefined : new Response("WebSocket esperado", { status: 426 });
      }
      if (url.pathname === "/api/game/health") return Response.json(health());
      if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
      // Só chega aqui sem o gateway, por exemplo no túnel que publica apenas o jogo novo.
      if (/^\/classic(\/|$)/.test(url.pathname)) return new Response(NO_CLASSIC, { status: 404, headers: { ...SECURITY, "Content-Type": "text/html; charset=utf-8" } });
      return serveFile(url.pathname);
    },
    websocket: {
      maxPayloadLength: 8192,
      idleTimeout: 30,
      open(ws) {
        sockets.add(ws);
        const raw = (json: string) => { if (ws.readyState === WebSocket.OPEN) ws.send(json); };
        ws.data.conn = {
          raw,
          send: (m: ServerMsg) => raw(JSON.stringify(m)),
          buffered: () => ws.getBufferedAmount(),
          close: () => ws.close(1000),
        };
      },
      message: onMessage,
      close(ws) {
        sockets.delete(ws);
        if (ws.data.member) ws.data.room!.disconnect(ws.data.member, ws.data.conn!);
      },
    },
  });

  async function serveFile(path: string): Promise<Response> {
    let rel: string;
    try { rel = normalize(decodeURIComponent(path)); } catch { return new Response(null, { status: 400 }); }
    if (rel.includes("\0") || rel.split("/").includes("..")) return new Response(null, { status: 400 });
    if (rel === "/" || /^\/g\/[^/]*\/?$/.test(rel)) rel = "/index.html";
    const file = Bun.file(join(o.dist, rel));
    if (!(await file.exists())) return new Response("não encontrado", { status: 404, headers: SECURITY });
    return new Response(file, {
      headers: { ...SECURITY, "Cache-Control": rel.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" },
    });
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
  let next = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    // Depois de uma pausa longa, não tenta recuperar tudo de uma vez.
    if (now - next > 250) next = now;
    while (now >= next) { tickAll(); next += DT * 1000; }
  }, 4);
  const sweeper = setInterval(() => {
    const now = performance.now();
    for (const ws of sockets) if (!ws.data.member && now - ws.data.born > 15_000) ws.close(1000);
  }, 5000);

  return {
    server, rooms, health,
    async stop() {
      clearInterval(loop);
      clearInterval(sweeper);
      for (const ws of sockets) { ws.data.conn!.send({ t: "bye", why: "shutdown" }); ws.close(1001, "shutdown"); }
      await Promise.race([server.stop(), Bun.sleep(3000)]);
    },
  };
}

function sameOrigin(origin: string, req: Request): boolean {
  try { return new URL(origin).host === req.headers.get("host"); } catch { return false; }
}
