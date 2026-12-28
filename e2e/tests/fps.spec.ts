import { expect, test } from "@playwright/test";

/** Precisa de GAME_MATCH_SECONDS curto no servidor (ex.: 20). Roda também contra a versão publicada com `-g "FPS: o tiro"`. */
const setup = (delay: number) => {
  localStorage.setItem("arena.options", JSON.stringify({ quality: "low" }));
  localStorage.setItem("arena.profile", JSON.stringify({ name: "Ana", color: "#2fe0c8", cls: "go" }));
  const seen: { shot: number[]; tracer: number[] } = { shot: [], tracer: [] };
  Object.assign(window, { seen });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) if (e.name === "fps:shot" || e.name === "fps:tracer") seen[e.name.slice(4) as "shot"].push(e.startTime);
  }).observe({ entryTypes: ["mark"] });
  if (!delay) return;
  const Real = window.WebSocket;
  window.WebSocket = class extends Real {
    send(d: string) { setTimeout(() => this.readyState === 1 && super.send(d), delay); }
    set onmessage(f: (e: MessageEvent) => void) { super.onmessage = (e) => setTimeout(() => f(e), delay); }
  };
};

test("FPS: o tiro aparece na hora, mesmo com 150 ms de rede; Esc pausa e sai", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 400, height: 225 } })).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(setup, 75);
  await page.goto("/");
  await expect(page.locator(".title")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^FPS/ }).click();
  await expect(page.locator("#hud[data-mode=fps] .dash")).toBeVisible({ timeout: 20_000 });
  await page.mouse.move(200, 110);
  await page.mouse.down();
  const seen = () => page.evaluate(() => (window as unknown as { seen: { shot: number[]; tracer: number[] } }).seen);
  await expect.poll(async () => (await seen()).shot.length, { timeout: 60_000 }).toBeGreaterThan(8);
  await page.mouse.up();
  const s = await seen();
  const waits = s.shot.map((t) => (s.tracer.find((b) => b >= t) ?? Infinity) - t).sort((a, b) => a - b);
  console.log("do disparo ao traçado na tela (ms):", waits.map((w) => w.toFixed(1)).join(" "));
  expect(waits[waits.length >> 1]).toBeLessThan(50);
  // Granada: a contagem cai na hora. Se o robô cair antes, tenta na próxima vida.
  const bombs = page.locator(".slot.nade b");
  await expect(async () => { await page.keyboard.press("g"); await expect(bombs).toHaveText(/^[01]$/, { timeout: 600 }); }).toPass({ timeout: 20_000 });
  await page.evaluate(() => document.exitPointerLock());
  await page.keyboard.press("Escape");
  const leave = page.getByRole("button", { name: "Sair da partida" });
  if (!(await leave.isVisible())) await page.keyboard.press("Escape");
  await leave.click();
  await expect(page.locator(".menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test("FPS: treino vai do início ao resultado e volta à sala", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(setup, 0);
  await page.goto("/");
  await expect(page.locator(".title")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Treino" }).click();
  await page.getByRole("button", { name: "FPS", exact: true }).click();
  await expect(page.locator(".keys")).toContainText("Pular");
  await page.getByRole("button", { name: "Começar" }).click();
  await expect(page.locator("#hud[data-mode=fps]")).toBeVisible();
  await page.keyboard.down("KeyW");
  await expect(page.getByTestId("outcome")).toHaveText(/Vitória|Derrota|Empate/, { timeout: 110_000 });
  await page.keyboard.up("KeyW");
  await expect(page.locator(".scores tbody tr")).toHaveCount(6);
  await page.getByRole("button", { name: "Voltar à sala" }).click();
  await expect(page.locator(".room")).toContainText("Cluster Kubernetes");
  expect(errors).toEqual([]);
});

test("Gun Game: começa com a primeira arma da sequência e não deixa trocar", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(setup, 0);
  await page.goto("/");
  await expect(page.locator(".title")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^Gun Game/ }).click();
  await expect(page.locator(".ladder")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".rung")).toHaveText(["GoGun", "Rustgun", "K8sMiniGun", "Dockzooka", "PrometheusFireGun", "OTelescope", "Pystol", "LambdaSniper", "TerraformHammer"]);
  await page.keyboard.press("Digit3");
  await page.waitForTimeout(500);
  await expect(page.locator(".rung.on")).toHaveText("GoGun");
  await expect(page.locator(".slot").first()).toBeHidden();
  expect(errors).toEqual([]);
});

test("FPS: atira com a mira aproximada, e soltar um botão não solta o outro", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 400, height: 225 } })).newPage();
  await page.addInitScript(setup, 0);
  await page.goto("/");
  await expect(page.locator(".title")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^FPS/ }).click();
  await expect(page.locator("#hud[data-mode=fps] .dash")).toBeVisible({ timeout: 20_000 });
  const shots = () => page.evaluate(() => (window as unknown as { seen: { shot: number[] } }).seen.shot.length);
  await page.mouse.move(200, 110);
  await page.mouse.down({ button: "right" });
  await page.mouse.down();
  // A contagem inicial e uma queda podem passar no meio: só importa que o tiro saia com os dois apertados.
  await expect.poll(shots, { timeout: 20_000 }).toBeGreaterThan(5);
  // Solta só o zoom: a rajada continua.
  await page.mouse.up({ button: "right" });
  let n = await shots();
  await expect.poll(shots, { timeout: 15_000 }).toBeGreaterThan(n + 5);
  // Aproxima de novo e solta só o gatilho: a rajada para.
  await page.mouse.down({ button: "right" });
  await page.mouse.up();
  await page.waitForTimeout(600);
  n = await shots();
  await page.waitForTimeout(1200);
  expect(await shots()).toBe(n);
});
