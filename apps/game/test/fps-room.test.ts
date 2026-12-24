import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server/app";
import { decodeFpsBody } from "../src/shared/fps/protocol";
import { PROTOCOL } from "../src/shared/protocol";

const dist = mkdtempSync(join(tmpdir(), "arena-"));
writeFileSync(join(dist, "index.html"), "<title>Arena</title>");
let app: ReturnType<typeof createApp>;
beforeAll(() => { app = createApp({ port: 0, dist, version: "test", maxConnections: 40, maxRooms: 8, matchSeconds: 5, countdown: 0.1, allowedOrigins: [], log: () => {} }); });
afterAll(() => app.stop());

async function until(f: () => unknown, ms = 9000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error(`tempo esgotado: ${f}`); await Bun.sleep(10); } }
async function join1(m: Record<string, unknown>, name = "Ana") {
  const msgs: any[] = [], ws = new WebSocket(`ws://127.0.0.1:${app.server.port}/ws/game`);
  ws.onmessage = (e) => msgs.push(JSON.parse(e.data as string));
  await until(() => ws.readyState === 1);
  const c = { msgs, ws, send: (x: unknown) => ws.send(JSON.stringify(x)), last: (t: string) => msgs.findLast((x) => x.t === t) };
  c.send({ t: "hello", v: PROTOCOL, do: "create", code: "", token: "", me: { name, color: "#ff5964", cls: "go" }, ...m });
  await until(() => c.last("welcome") || c.last("err"));
  return c;
}

test("jogo rápido de FPS e de tanques não se misturam; quem chega toma a vaga de um bot", async () => {
  const a = await join1({ do: "quick", mode: "fps" });
  await until(() => a.last("f")?.me);
  expect(a.last("room")).toMatchObject({ mode: "fps" });
  const tank = await join1({ do: "quick" }, "Bia");
  expect(tank.last("welcome").code).not.toBe(a.last("welcome").code);
  const b = await join1({ do: "quick", mode: "fps" }, "Caio");
  expect(b.last("welcome").code).toBe(a.last("welcome").code);
  await until(() => b.last("f")?.me);
  expect(b.last("f").T.length).toBe(8);
  // Anda, e o servidor confirma cada entrada.
  const x = b.last("f").me[2], z = b.last("f").me[4];
  for (let k = 1; k <= 30; k += 2) { b.send({ t: "fi", i: [[k, 100, 0, 0, 0, 2, 0], [k + 1, 100, 0, 0, 0, 0, 0]] }); await Bun.sleep(30); }
  await until(() => b.last("f").a >= 30);
  expect(Math.hypot(b.last("f").me[2] - x, b.last("f").me[4] - z)).toBeGreaterThan(0.3);
  // Alguém na frente, para não cair na prorrogação.
  app.rooms.get(a.last("welcome").code)!.fps!.state.players[0].score = 3;
  await until(() => a.last("end"));
  expect(a.last("end")).toMatchObject({ mode: "fps" });
  expect(a.last("end").rows.length).toBe(8);
  for (const c of [a, b, tank]) c.ws.close();
}, 15_000);

test("volta à partida pelo token, limite de 10 e troca de modo com a sala cheia", async () => {
  const a = await join1({});
  const code = a.last("welcome").code;
  const others = await Promise.all(Array.from({ length: 10 }, (_, k) => join1({ do: "join", code }, `P${k}0`)));
  a.send({ t: "cfg", cfg: { mode: "fps" } });
  await Bun.sleep(100);
  expect(a.last("room").mode).toBe("ffa"); // onze pessoas não cabem no FPS
  others[0].send({ t: "leave" });
  others[0].ws.close();
  await until(() => a.last("room").members.length === 10);
  a.send({ t: "cfg", cfg: { mode: "fps", fill: 12 } });
  await until(() => a.last("room").mode === "fps");
  const late = await join1({ do: "join", code }, "Tarde");
  expect(late.last("err")).toMatchObject({ code: "full" });
  a.send({ t: "start" });
  await until(() => a.last("f"));
  expect(a.last("f").T.length).toBe(10);
  const { id, token } = others[1].last("welcome");
  others[1].ws.close();
  const back = await join1({ do: "join", code, token }, "P10");
  expect(back.last("welcome").id).toBe(id);
  await until(() => back.last("f")?.me);
  for (const c of [a, back, late, ...others]) c.ws.close();
}, 15_000);

test("Gun Game: jogo rápido separado do FPS, arma imposta pelo servidor e resultado do modo", async () => {
  const f = await join1({ do: "quick", mode: "fps" }), g = await join1({ do: "quick", mode: "gungame" }, "Bia"), h = await join1({ do: "quick", mode: "gungame" }, "Caio");
  expect(g.last("welcome").code).not.toBe(f.last("welcome").code);
  expect(h.last("welcome").code).toBe(g.last("welcome").code);
  await until(() => g.last("f")?.me);
  // Pedir outra arma não adianta.
  for (let k = 1; k <= 20; k++) { g.send({ t: "fi", i: [[k, 0, 0, 0, 0, 2 << 3, 0]] }); await Bun.sleep(16); }
  await until(() => g.last("f").a >= 20);
  const body = decodeFpsBody(g.last("f").me);
  expect([body.weapon, body.lock]).toEqual([0, 1]);
  app.rooms.get(g.last("welcome").code)!.fps!.state.players[0].score = 14;
  await until(() => g.last("end"));
  expect(g.last("end")).toMatchObject({ mode: "gungame" });
  for (const c of [f, g, h]) c.ws.close();
}, 15_000);

test("sala escolhe o mapa do FPS; trocar de modo descarta um mapa que o outro não tem", async () => {
  const a = await join1({ do: "create" });
  a.send({ t: "cfg", cfg: { mode: "fps" } });
  a.send({ t: "cfg", cfg: { map: "onprem" } });
  await until(() => a.last("room").map === "onprem");
  a.send({ t: "start" });
  await until(() => a.last("f")?.me);
  expect(a.last("room").stage).toBe("onprem");
  expect(app.rooms.get(a.last("welcome").code)!.fps!.state.map.id).toBe("onprem");
  a.send({ t: "abort" });
  await until(() => a.last("room").phase === "lobby");
  a.send({ t: "cfg", cfg: { mode: "ffa" } });
  await until(() => a.last("room").mode === "ffa");
  expect(a.last("room").map).toBe("random");
  // Um mapa só do FPS não vale para tanques.
  a.send({ t: "cfg", cfg: { map: "aws" } });
  await Bun.sleep(150);
  expect(a.last("room").map).toBe("random");
  a.ws.close();
}, 15_000);
