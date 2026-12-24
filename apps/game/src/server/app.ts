/** Entrada para Bun e Docker: HTTP, arquivos e WebSocket. */
import { join, normalize } from "node:path";
import { createHub, MAX_MESSAGE, sameOrigin, SECURITY, type HubOptions, type Socket } from "./hub";

export type Options = HubOptions & { port: number; dist: string; allowedOrigins: string[] };

export function createApp(o: Options) {
  const hub = createHub(o);
  type Data = { s: Socket | null };
  const server = Bun.serve<Data>({
    port: o.port,
    hostname: "0.0.0.0",
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/ws/game") {
        if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"), o.allowedOrigins)) return new Response("origem não permitida", { status: 403 });
        if (hub.full) return new Response("servidor cheio", { status: 503 });
        return srv.upgrade(req, { data: { s: null } }) ? undefined : new Response("WebSocket esperado", { status: 426 });
      }
      if (url.pathname === "/api/game/health") return Response.json(hub.health());
      if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
      return serveFile(url.pathname);
    },
    websocket: {
      maxPayloadLength: MAX_MESSAGE,
      idleTimeout: 30,
      open(ws) {
        ws.data.s = hub.open({
          send: (json) => { if (ws.readyState === WebSocket.OPEN) ws.send(json); },
          close: (code, why) => ws.close(code, why),
          buffered: () => ws.getBufferedAmount(),
        });
      },
      message: (ws, raw) => hub.message(ws.data.s!, raw),
      close: (ws) => hub.closed(ws.data.s!),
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

  return {
    server, rooms: hub.rooms, health: hub.health, hub,
    async stop() {
      hub.stop();
      await Promise.race([server.stop(), Bun.sleep(3000)]);
    },
  };
}
