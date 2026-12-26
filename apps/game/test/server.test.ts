import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server/app";
import { createHub } from "../src/server/hub";
import { nextInput } from "../src/server/room";
import { decodeTank, PROTOCOL } from "../src/shared/protocol";
import { idleInput } from "../src/shared/sim";

const dist = mkdtempSync(join(tmpdir(), "arena-"));
writeFileSync(join(dist, "index.html"), "<title>Arena</title>");
let app: ReturnType<typeof createApp>;
const boot = (o = {}) => createApp({
  port: 0, dist, version: "test", maxConnections: 20, maxRooms: 5, matchSeconds: 6, countdown: 0.1,
  allowedOrigins: [], log: () => {}, ...o,
});
beforeAll(() => { app = boot(); });
afterAll(() => app.stop());

class Client {
  msgs: any[] = [];
  closed = false;
  ws: WebSocket;
  constructor(port = app.server.port, headers?: Record<string, string>) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws/game`, headers ? ({ headers } as any) : undefined);
    this.ws.onmessage = (e) => this.msgs.push(JSON.parse(e.data as string));
    this.ws.onclose = () => { this.closed = true; };
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  async open(m: Record<string, unknown> = {}, name = "Ana") {
    await until(() => this.ws.readyState === 1);
    this.send({ t: "hello", v: PROTOCOL, do: "create", code: "", token: "", me: { name, color: "#ff5964", cls: "lambda" }, ...m });
    await until(() => this.last("welcome") || this.last("err"));
    return this;
  }
  last(t: string) { return this.msgs.findLast((m) => m.t === t); }
}
async function until(f: () => unknown, ms = 4000) {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`tempo esgotado: ${f}`);
    await Bun.sleep(10);
  }
}

describe("salas", () => {
  test("criar, entrar, configurar, jogar até o fim e voltar à sala", async () => {
    const a = await new Client().open();
    const code = a.last("welcome").code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    const b = await new Client().open({ do: "join", code: code.toLowerCase() }, "Bia");
    b.send({ t: "cfg", cfg: { fill: 0 } });
    b.send({ t: "start" });
    await Bun.sleep(80);
    expect(a.last("room")).toMatchObject({ fill: 8, phase: "lobby" }); // só o dono manda
    a.send({ t: "cfg", cfg: { fill: 4, mode: "teams", map: "datacenter" } });
    a.send({ t: "start" });
    await until(() => a.last("room").phase === "match");
    expect(a.last("room").members.length).toBe(4);
    const id = a.last("welcome").id;
    const pos = () => decodeTank(a.last("s").T.find((r: number[]) => r[0] === id));
    const from = pos();
    for (let k = 1; k <= 30; k++) { a.send({ t: "in", i: [[k, 0, from.z > 0 ? -100 : 100, 0, 80, 0]] }); await Bun.sleep(16); }
    await until(() => a.last("s").a === 30);
    expect(Math.abs(pos().z - from.z)).toBeGreaterThan(2);
    // dois bots empatados em 0 podem ir à prorrogação; força o placar
    app.rooms.get(code)!.state!.teamScore[0] = 5;
    await until(() => a.last("end") && b.last("end"), 9000);
    expect(a.last("end")).toMatchObject({ mode: "teams", winner: 0 });
    expect(a.last("end").rows.length).toBe(4);
    await until(() => a.last("room").phase === "lobby", 8000);
    a.ws.close(); b.ws.close();
  }, 25_000);

  test("reconectar recupera tanque e placar; dono sai e outro assume", async () => {
    const a = await new Client().open();
    const { code, token, id } = a.last("welcome");
    const b = await new Client().open({ do: "join", code }, "Bia");
    a.send({ t: "start" });
    await until(() => b.last("room").phase === "match");
    const room = app.rooms.get(code)!;
    room.state!.tanks.find((t) => t.id === id)!.score = 3;
    a.ws.close();
    await until(() => b.last("room").members.find((m: any) => m.id === id).on === false);
    const a2 = await new Client().open({ do: "join", code, token });
    expect(a2.last("welcome").id).toBe(id);
    await until(() => a2.last("s"));
    expect(a2.last("s").S.find((r: number[]) => r[0] === id)[1]).toBe(3);
    a2.send({ t: "in", i: [[1, 0, 0, 0, 0, 0]] });
    await until(() => a2.last("s").a === 1);
    a2.send({ t: "leave" });
    await until(() => a2.closed);
    await until(() => b.last("room").owner === b.last("welcome").id);
    expect(b.last("room").members.length).toBe(8); // um bot herdou a vaga
    b.ws.close();
  }, 15_000);

  test("sala cheia e inexistente", async () => {
    const own = boot({ port: 0 });
    const cs = [await new Client(own.server.port).open()];
    const code = cs[0].last("welcome").code;
    for (let k = 1; k < 12; k++) cs.push(await new Client(own.server.port).open({ do: "join", code }, `J ${k}`));
    expect((await new Client(own.server.port).open({ do: "join", code })).last("err").code).toBe("full");
    expect((await new Client(own.server.port).open({ do: "join", code: "ZZZZZ" })).last("err").code).toBe("notfound");
    await own.stop();
    await until(() => cs[0].closed);
    expect(cs[0].last("bye").why).toBe("shutdown");
  }, 15_000);

  test("jogo rápido reúne pessoas; quem chega no meio troca de lugar com um bot", async () => {
    const own = boot({ matchSeconds: 60 });
    const a = await new Client(own.server.port).open({ do: "quick" });
    await until(() => a.last("room").phase === "match");
    const b = await new Client(own.server.port).open({ do: "quick" }, "Bia");
    expect(b.last("welcome").code).toBe(a.last("welcome").code);
    await until(() => b.last("s"));
    expect(b.last("s").T.length).toBe(8);
    const t = await new Client(own.server.port).open({ do: "train", level: "senior" });
    expect(t.last("room")).toMatchObject({ pub: false, level: "senior" });
    await own.stop();
  }, 15_000);

  test("queda longa: bot assume em 5 s e a vaga cai em 30 s; sala vazia some", async () => {
    const own = boot({ matchSeconds: 200 });
    const a = await new Client(own.server.port).open({ do: "train" });
    const room = own.rooms.get(a.last("welcome").code)!;
    await until(() => room.phase === "match");
    const id = a.last("welcome").id;
    a.ws.close();
    await until(() => room.humans === 0);
    const tank = room.state!.tanks.find((t) => t.id === id)!;
    tank.protT = 99;
    const at = [tank.x, tank.z];
    for (let k = 0; k < 60 * 4; k++) room.tick();
    expect(Math.hypot(tank.x - at[0], tank.z - at[1])).toBeLessThan(3);
    let far = 0; // o bot anda em zigue-zague: vale a maior distância, não a final
    for (let k = 0; k < 60 * 6; k++) { room.tick(); far = Math.max(far, Math.hypot(tank.x - at[0], tank.z - at[1])); }
    expect(far).toBeGreaterThan(3);
    for (let k = 0; k < 60 * 22; k++) room.tick();
    expect(room.members.size).toBe(0);
    for (let k = 0; k < 60 * 30; k++) room.tick();
    await until(() => own.rooms.size === 0);
    await own.stop();
  }, 15_000);
});

describe("robustez", () => {
  test("o laço para quando não há ninguém e volta na próxima conexão", async () => {
    const hub = createHub({ version: "t", maxConnections: 2, maxRooms: 1, countdown: 0, log: () => {} });
    expect(hub.awake).toBe(false);
    for (let k = 0; k < 2; k++) {
      const s = hub.open({ send() {}, close() {}, buffered: () => 0 });
      expect(hub.awake).toBe(true);
      hub.closed(s);
      await until(() => !hub.awake);
    }
    hub.stop();
  });
  test("abuso encerra a conexão", async () => {
    const c = await new Client().open();
    for (let k = 0; k < 25; k++) c.ws.send("lixo");
    await until(() => c.closed);
    expect(c.last("bye").why).toBe("abuse");
  });
  test("erro em uma sala não derruba as outras", async () => {
    const a = await new Client().open(), b = await new Client().open();
    app.rooms.get(a.last("welcome").code)!.tick = () => { throw new Error("boom"); };
    await until(() => a.closed);
    expect(a.last("bye").why).toBe("error");
    b.send({ t: "ping", c: 5 });
    await until(() => b.last("pong"));
    b.ws.close();
  });
  test("origem de outro site é recusada", async () => {
    const c = new Client(app.server.port, { Origin: "https://evil.example" });
    await until(() => c.closed);
    expect(c.msgs.length).toBe(0);
  });
  test("arquivos, saúde e travessia de diretório", async () => {
    const base = `http://127.0.0.1:${app.server.port}`;
    expect(await (await fetch(`${base}/g/ABCDE`)).text()).toContain("Arena");
    expect(await (await fetch(`${base}/api/game/health`)).json()).toMatchObject({ ok: true, version: "test" });
    expect((await fetch(`${base}/..%2f..%2fetc/passwd`)).status).toBe(404);
    expect((await fetch(`${base}/nada`)).status).toBe(404);
  });
  test("fila atrasada é cortada sem perder o dash", () => {
    const m = { queue: Array.from({ length: 12 }, (_, k) => ({ ...idleInput(), seq: k + 1, dash: k === 2 })), last: idleInput(), ack: 0 };
    expect(nextInput(m)).toMatchObject({ seq: 10, dash: true });
    expect(m.queue.length).toBe(2);
  });
});
