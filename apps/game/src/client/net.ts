/** Conexão com o servidor: entrada, reconexão automática e latência. */
import { encodeInput, PROTOCOL, type ClientMsg, type HelloAction, type Profile, type ServerMsg } from "../shared/protocol";
import type { BotLevel, ModeId } from "../shared/content";
import { encodeFpsInput } from "../shared/fps/protocol";
import type { FpsInput } from "../shared/fps/sim";
import type { Input } from "../shared/sim";

type Hello = { do: HelloAction; code?: string; level?: BotLevel; mode?: ModeId };
export type Lost = "network" | "restart" | "gone" | "error" | "replaced" | "abuse" | "refused";
type Handlers = { message(m: ServerMsg): void; reconnecting(): void; lost(why: Lost): void };

const KEY = "arena.session";
const RETRY_FOR = 28_000;

export class Net {
  ping = 0;
  private ws: WebSocket | null = null;
  private session: { code: string; token: string } | null = null;
  private outbox: Input[] = [];
  private outFps: FpsInput[] = [];
  private pinger = 0;
  private lostAt = 0;
  private timer = 0;

  constructor(private readonly h: Handlers) {
    // `pagehide` cobre fechar e recarregar; o token na sessão permite voltar.
    this.pinger = window.setInterval(() => this.send({ t: "ping", c: Math.round(performance.now()) }), 2000);
  }
  /** Sessão guardada para esta sala, se a página foi recarregada no meio do jogo. */
  static saved(code: string): string {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
      return s?.code === code ? s.token : "";
    } catch { return ""; }
  }

  connect(hello: Hello, me: Profile, token = "") {
    this.drop();
    this.lostAt = 0;
    this.open(hello, me, token);
  }
  private open(hello: Hello, me: Profile, token: string) {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/game`);
    this.ws = ws;
    let final: Lost | null = null;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      ws.send(JSON.stringify({ t: "hello", v: PROTOCOL, code: "", ...hello, token, me } satisfies ClientMsg));
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      const m = JSON.parse(e.data as string) as ServerMsg;
      if (m.t === "pong") { this.ping = Math.round(performance.now() - m.c); return; }
      if (m.t === "welcome") {
        this.session = { code: m.code, token: m.token };
        this.lostAt = 0;
        try { sessionStorage.setItem(KEY, JSON.stringify(this.session)); } catch { /* modo privado */ }
      }
      if (m.t === "bye") { final = m.why === "shutdown" ? "restart" : m.why; return; }
      if (m.t === "err" && this.lostAt) { final = "gone"; ws.close(); return; }
      this.h.message(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (final) return this.end(final);
      if (!this.session) return this.end(opened ? "network" : "refused");
      const now = performance.now();
      if (!this.lostAt) { this.lostAt = now; this.h.reconnecting(); }
      if (now - this.lostAt > RETRY_FOR) return this.end("network");
      const s = this.session;
      this.timer = window.setTimeout(() => this.open({ do: "join", code: s.code }, me, s.token), 800);
    };
  }
  private end(why: Lost) { this.forget(); this.h.lost(why); }
  private forget() {
    this.session = null;
    try { sessionStorage.removeItem(KEY); } catch { /* modo privado */ }
  }
  private drop() {
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    this.forget();
    ws?.close();
  }
  leave() { this.send({ t: "leave" }); this.drop(); }

  send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  /** As entradas vão em pares, a 30 mensagens por segundo. */
  input(i: Input) {
    this.outbox.push(i);
    if (this.outbox.length < 2) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "in", i: this.outbox.slice(-8).map(encodeInput) }));
    this.outbox = [];
  }
  inputFps(i: FpsInput) {
    this.outFps.push(i);
    if (this.outFps.length < 2) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "fi", i: this.outFps.slice(-8).map(encodeFpsInput) }));
    this.outFps = [];
  }
}
