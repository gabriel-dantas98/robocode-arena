/** Entrada para Cloudflare: os arquivos saem da borda e um Durable Object roda o servidor do jogo. */
import { DurableObject } from "cloudflare:workers";
import pkg from "../../apps/game/package.json";
import { createHub, MAX_MESSAGE, sameOrigin, type Socket } from "../../apps/game/src/server/hub";

/** Sem notícia do navegador por este tempo, os estados param de ser enviados até ele voltar. */
const STALL_MS = 5000;

export class Arena extends DurableObject<Env> {
  // Uma instância só: as salas vivem na memória dela, como no contêiner.
  private hub = createHub({
    version: pkg.version, maxConnections: Number(this.env.MAX_CONNECTIONS) || 40, maxRooms: Number(this.env.MAX_ROOMS) || 20, countdown: 3,
    matchSeconds: Number(this.env.MATCH_SECONDS) || undefined,
    log: (level, msg, extra) => console.log(JSON.stringify({ level, msg, ...extra })),
  });

  override async fetch(req: Request): Promise<Response> {
    if (new URL(req.url).pathname !== "/ws/game") return Response.json(this.hub.health());
    if (this.hub.full) return new Response("servidor cheio", { status: 503 });
    const { 0: client, 1: ws } = new WebSocketPair();
    // Sem hibernação: a partida roda na memória a 60 Hz enquanto há gente conectada.
    ws.accept();
    let s: Socket;
    const closed = () => this.hub.closed(s);
    s = this.hub.open({
      send: (json) => { if (ws.readyState === WebSocket.OPEN) ws.send(json); },
      close: (code, why) => {
        try { ws.close(code, why); } catch { /* já estava fechado */ }
        // Se o outro lado sumiu, o evento de fechamento pode nunca chegar.
        queueMicrotask(closed);
      },
      // Aqui não há como medir a fila de envio; o silêncio do navegador serve de sinal.
      buffered: () => (performance.now() - s.seen > STALL_MS ? Infinity : 0),
    });
    ws.addEventListener("message", (e) => {
      if (typeof e.data !== "string" || e.data.length > MAX_MESSAGE) return s.wire.close(1009, "too big");
      this.hub.message(s, e.data);
    });
    ws.addEventListener("close", closed);
    ws.addEventListener("error", closed);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(req, _env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/ws/game") {
      if (req.headers.get("upgrade") !== "websocket") return new Response("WebSocket esperado", { status: 426 });
      if (!sameOrigin(req.headers.get("origin"), url.host, [])) return new Response("origem não permitida", { status: 403 });
    } else if (url.pathname !== "/api/game/health") return new Response("não encontrado", { status: 404 });
    // A dica pede o ponto mais próximo da América do Sul em que a Cloudflare roda Durable Objects.
    return ctx.exports.Arena.getByName("arena", { locationHint: "sam" }).fetch(req);
  },
} satisfies ExportedHandler;
