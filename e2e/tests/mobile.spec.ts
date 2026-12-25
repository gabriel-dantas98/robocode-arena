import { expect, test, type Page } from "@playwright/test";

/** Celular emulado, com dois dedos de verdade na tela. */
async function open(page: Page, mode: RegExp) {
  await page.addInitScript(() => {
    localStorage.setItem("arena.profile", JSON.stringify({ name: "Ana", color: "#2fe0c8", cls: "go" }));
    Object.assign(window, { seen: [] });
    new PerformanceObserver((l) => (window as unknown as { seen: string[] }).seen.push(...l.getEntries().map((e) => e.name))).observe({ entryTypes: ["mark"] });
  });
  await page.goto("/");
  await expect(page.locator(".press")).toHaveText("Toque para jogar");
  await page.locator(".title").tap();
  await page.getByRole("button", { name: mode }).tap();
  await expect(page.locator("#pad .menu-key")).toBeVisible({ timeout: 20_000 });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: { id: number; x: number; y: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const shots = (name: string) => page.evaluate((n) => (window as unknown as { seen: string[] }).seen.filter((x) => x === n).length, name);
  return { touch, shots };
}
const phone = { viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true };

test("celular, FPS: anda, atira segurando o botão, joga granada e sai pelo Menu", async ({ browser }) => {
  const page = await (await browser.newContext(phone)).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const { touch, shots } = await open(page, /^FPS/);
  await expect(async () => {
    await touch("touchStart", [{ id: 1, x: 120, y: 260 }]);
    await touch("touchMove", [{ id: 1, x: 120, y: 205 }]);
    await touch("touchStart", [{ id: 1, x: 120, y: 205 }, { id: 2, x: 590, y: 300 }]);
    await expect(page.locator(".stick.left")).toHaveClass(/held/);
    await expect.poll(() => shots("fps:shot"), { timeout: 5000 }).toBeGreaterThan(5);
    await touch("touchEnd", []);
  }).toPass({ timeout: 40_000 });
  await expect(page.locator(".stick.left")).not.toHaveClass(/held/);
  await expect(async () => {
    const b = (await page.locator(".slot.nade").boundingBox({ timeout: 1000 }))!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator(".slot.nade b")).toHaveText(/^[01]$/, { timeout: 600 });
  }).toPass({ timeout: 20_000 });
  await page.locator(".menu-key").tap();
  await page.getByRole("button", { name: "Sair da partida" }).tap();
  await expect(page.locator(".menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test("celular, tanques: o analógico da direita atira e o toque rápido também", async ({ browser }) => {
  const page = await (await browser.newContext(phone)).newPage();
  const { touch, shots } = await open(page, /^Tanques/);
  await expect(async () => {
    const n = await shots("arena:shot");
    await touch("touchStart", [{ id: 1, x: 500, y: 200 }]);
    await touch("touchMove", [{ id: 1, x: 440, y: 180 }]);
    await expect.poll(() => shots("arena:shot"), { timeout: 5000 }).toBeGreaterThan(n + 1);
    await touch("touchEnd", []);
  }).toPass({ timeout: 40_000 });
  await expect(async () => {
    const n = await shots("arena:shot");
    await page.touchscreen.tap(420, 190);
    await expect.poll(() => shots("arena:shot"), { timeout: 1500 }).toBeGreaterThan(n);
  }).toPass({ timeout: 20_000 });
});
