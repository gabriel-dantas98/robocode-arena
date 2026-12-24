/** Carga: 40 clientes em 4 salas. Uso: bun scripts/load.ts [url] [segundos] */
import { encodeInput, PROTOCOL } from "../src/shared/protocol";
import { CLASS_IDS } from "../src/shared/content";
import { idleInput } from "../src/shared/sim";

const url = process.argv[2] ?? "http://127.0.0.1:7620", seconds = Number(process.argv[3] ?? 60);
const ws = `${url.replace(/^http/, "ws")}/ws/game`;
const codes: string[] = [];
let snaps = 0, bytes = 0, closed = 0, worstGap = 0;
const gaps: number[] = [];

async function client(n: number) {
  const room = Math.floor(n / 10), s = new WebSocket(ws);
  let seq = 0, last = 0, owner = false;
  await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
  s.onclose = () => closed++;
  await new Promise<void>((ok, no) => {
    s.onmessage = (e) => {
      const m = JSON.parse(e.data as string);
      if (m.t === "welcome") { codes[room] ??= m.code; ok(); }
      if (m.t === "err") no(new Error(m.code));
      // Mantém a sala sempre em partida.
      if (m.t === "room" && owner && m.phase === "lobby") s.send(JSON.stringify({ t: "start" }));
      if (m.t !== "s") { last = 0; return; }
      const now = performance.now();
      snaps++; bytes += (e.data as string).length;
      if (last) { gaps.push(now - last); worstGap = Math.max(worstGap, now - last); }
      last = now;
    };
    s.send(JSON.stringify({ t: "hello", v: PROTOCOL, do: codes[room] ? "join" : "create", code: codes[room] ?? "", token: "", me: { name: `Carga ${n}`, color: "#ff5964", cls: CLASS_IDS[n % CLASS_IDS.length] } }));
  });
  if (n % 10 === 0) { owner = true; s.send(JSON.stringify({ t: "cfg", cfg: { fill: 12, mode: room % 2 ? "teams" : "ffa" } })); }
  setInterval(() => {
    const t = performance.now() / 1000 + n * 7;
    const i = () => encodeInput({ ...idleInput(Math.sin(t) * 3), seq: ++seq, mx: Math.cos(t * 0.7), mz: Math.sin(t * 0.9), fire: true, dash: seq % 200 < 2, ability: seq % 300 < 2 });
    s.send(JSON.stringify({ t: "in", i: [i(), i()] }));
  }, 1000 / 30);
  return () => { if (owner) s.send(JSON.stringify({ t: "start" })); };
}

const starts: (() => void)[] = [];
for (let n = 0; n < 40; n++) starts.push(await client(n));
starts.forEach((f) => f());
await Bun.sleep(3500);
snaps = bytes = worstGap = 0; gaps.length = 0;
const cpu = process.cpuUsage();
await Bun.sleep(seconds * 1000);
gaps.sort((a, b) => a - b);
const health = await (await fetch(`${url}/api/game/health`)).json();
console.log({
  ...health, segundos: seconds, clientesCaidos: closed,
  snapshotsPorCliente: +(snaps / 40 / seconds).toFixed(1), kBporClienteS: +(bytes / 40 / seconds / 1024).toFixed(1),
  intervaloP50ms: +gaps[Math.floor(gaps.length * 0.5)].toFixed(1), intervaloP99ms: +gaps[Math.floor(gaps.length * 0.99)].toFixed(1), maiorIntervaloMs: +worstGap.toFixed(1),
  cpuDoTesteS: +((process.cpuUsage(cpu).user) / 1e6).toFixed(1),
});
if (closed || health.tickMsP99 >= 8) { console.error("REPROVADO"); process.exit(1); }
process.exit(0);
