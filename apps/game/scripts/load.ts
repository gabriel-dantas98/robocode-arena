/**
 * Carga: clientes que andam e atiram sem parar, em salas cheias.
 * Uso: bun run load [url] [segundos] [clientes] [ffa|teams|fps|gungame]
 * Acima de 40 clientes, suba o servidor com GAME_MAX_CONNECTIONS e GAME_MAX_ROOMS maiores.
 */
import { CLASS_IDS, isFps, type ModeId } from "../src/shared/content";
import { encodeFpsInput } from "../src/shared/fps/protocol";
import { idleFps } from "../src/shared/fps/sim";
import { encodeInput, PROTOCOL } from "../src/shared/protocol";
import { idleInput } from "../src/shared/sim";

const url = process.argv[2] ?? "http://127.0.0.1:7620", seconds = Number(process.argv[3] ?? 60), total = Number(process.argv[4] ?? 40), mode = (process.argv[5] ?? "ffa") as ModeId;
const SEATS = 10, WARM = 4, part = process.env.LOAD_PART?.split("/").map(Number);
type Part = { snaps: number; bytes: number; closed: number; refused: number; gaps: number[]; pings: number[]; cpu: number };
const at = (l: number[], q: number) => +(l[Math.floor(l.length * q)] ?? 0).toFixed(1), pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Um processo cuida de algumas salas inteiras. */
async function work(rooms: number[]): Promise<Part> {
  const r: Part = { snaps: 0, bytes: 0, closed: 0, refused: 0, gaps: [], pings: [], cpu: 0 }, all: (() => void)[] = [], open: WebSocket[] = [];
  let on = false;
  async function client(n: number, code: string): Promise<string> {
    const s = new WebSocket(`${url.replace(/^http/, "ws")}/ws/game`, (url.startsWith("https") && process.env.HTTPS_PROXY ? { proxy: process.env.HTTPS_PROXY } : undefined) as never), owner = !code;
    let seq = 0, last = 0, first = true;
    open.push(s);
    await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
    s.onclose = () => { if (on) r.closed++; };
    const got = await new Promise<string>((ok, no) => {
      s.onmessage = (e) => {
        const raw = e.data as string;
        // Os estados são a maioria: só mede, sem interpretar.
        if (raw.startsWith('{"t":"s"') || raw.startsWith('{"t":"f"') || raw.startsWith('{"D":')) {
          const now = performance.now();
          if (on) { r.snaps++; r.bytes += raw.length; if (last) r.gaps.push(now - last); }
          last = now;
          return;
        }
        const m = JSON.parse(raw);
        if (m.t === "pong") { if (on) r.pings.push(performance.now() - m.c); return; }
        if (m.t === "welcome") ok(m.code);
        if (m.t === "err") no(new Error(m.code));
        // Mantém a sala sempre em partida; a pausa entre partidas não conta como engasgo.
        if (m.t === "room") { if (owner && m.phase === "lobby" && !first) s.send(JSON.stringify({ t: "start" })); if (m.phase !== "match") last = 0; }
        if (m.t === "end" || m.t === "count") last = 0;
      };
      s.send(JSON.stringify({ t: "hello", v: PROTOCOL, do: owner ? "create" : "join", code, token: "", me: { name: `Carga ${n}`, color: "#ff5964", cls: CLASS_IDS[n % CLASS_IDS.length] } }));
    });
    if (owner) { s.send(JSON.stringify({ t: "cfg", cfg: { mode } })); s.send(JSON.stringify({ t: "cfg", cfg: { fill: isFps(mode) ? 10 : 12 } })); all.push(() => { first = false; s.send(JSON.stringify({ t: "start" })); }); }
    setInterval(() => {
      const t = performance.now() / 1000 + n * 7;
      const fps = () => encodeFpsInput({ ...idleFps(Math.sin(t * 0.6) * 3), seq: ++seq, mf: 1, ms: Math.sin(t), fire: true, jump: seq % 90 < 2, dash: seq % 200 < 2, nade: seq % 300 < 2 });
      const tank = () => encodeInput({ ...idleInput(Math.sin(t) * 3), seq: ++seq, mx: Math.cos(t * 0.7), mz: Math.sin(t * 0.9), fire: true, dash: seq % 200 < 2, ability: seq % 300 < 2 });
      s.send(JSON.stringify(isFps(mode) ? { t: "fi", i: [fps(), fps()] } : { t: "in", i: [tank(), tank()] }));
    }, 1000 / 30);
    setInterval(() => s.send(JSON.stringify({ t: "ping", c: performance.now() })), 1000);
    return got;
  }
  for (const room of rooms) {
    let code = "";
    for (let k = 0; k < Math.min(SEATS, total - room * SEATS); k++) try { code = await client(room * SEATS + k, code); } catch { r.refused++; }
  }
  all.forEach((f) => f());
  await pause(WARM * 1000);
  on = true;
  const cpu = process.cpuUsage();
  await pause(seconds * 1000);
  on = false;
  r.cpu = process.cpuUsage(cpu).user / 1e6 / seconds;
  open.forEach((s) => s.close());
  await pause(300);
  return r;
}

const rooms = Array.from({ length: Math.ceil(total / SEATS) }, (_, i) => i);
if (part) { console.log(JSON.stringify(await work(rooms.filter((i) => i % part[1] === part[0])))); process.exit(0); }
const procs = Math.min(3, Math.ceil(total / 100)), list: Part[] = await Promise.all(Array.from({ length: procs }, async (_, i) => {
  const p = Bun.spawn([process.execPath, import.meta.path, url, String(seconds), String(total), mode], { env: { ...process.env, LOAD_PART: `${i}/${procs}` }, stdout: "pipe", stderr: "inherit" });
  return JSON.parse(await new Response(p.stdout).text());
}));
const sum = (f: (p: Part) => number) => list.reduce((n, p) => n + f(p), 0), sorted = (f: (p: Part) => number[]) => list.flatMap(f).sort((a, b) => a - b);
const health = await (await fetch(`${url}/api/game/health`)).json(), gaps = sorted((p) => p.gaps), pings = sorted((p) => p.pings), refused = sum((p) => p.refused), alive = total - refused;
const out = {
  modo: mode, clientes: alive, recusados: refused, caidos: sum((p) => p.closed), tickMsAvg: health.tickMsAvg, tickMsP99: health.tickMsP99,
  estadosPorCliente: +(sum((p) => p.snaps) / alive / seconds).toFixed(1), kBporClienteS: +(sum((p) => p.bytes) / alive / seconds / 1024).toFixed(1),
  intervaloP50: at(gaps, 0.5), intervaloP99: at(gaps, 0.99), maiorIntervalo: at(gaps, 0.99999), pingP50: at(pings, 0.5), pingP99: at(pings, 0.99), cpuDoGerador: list.map((p) => +p.cpu.toFixed(2)),
};
console.log(JSON.stringify(out));
// O navegador desenha os outros com 67 ms de atraso: acima disso, a tela engasga. Ping alto com estados em dia é fila de entrada: as jogadas chegam tarde.
if (refused || out.caidos || out.estadosPorCliente < 28 || out.intervaloP99 > 67 || out.pingP99 > 250) { console.error("REPROVADO"); process.exit(1); }
process.exit(0);
