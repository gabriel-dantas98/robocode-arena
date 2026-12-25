import { test, expect, type Page } from "@playwright/test";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const zips = path.resolve(__dirname, "../../bots/fixture/zips");

test("lobby happy path — 3 players ready → play → results", async ({
  browser,
}, testInfo) => {
  // Explicit recordVideo — browser.newContext() does not inherit config `use.video`.
  const newContext = () =>
    browser.newContext({
      recordVideo: {
        dir: testInfo.outputDir,
        size: { width: 1280, height: 720 },
      },
    });
  const ctx = await newContext();
  const owner = await ctx.newPage();
  await owner.goto("/");
  await owner.getByRole("button", { name: "Criar lobby" }).click();
  await expect(owner).toHaveURL(/\/r\/[A-Z0-9]+/, { timeout: 30_000 });
  await expect(owner.locator("h1, .brand, .room-title").first()).toBeVisible();

  const url = owner.url();
  const code = url.split("/r/")[1]?.split("?")[0];
  expect(code).toMatch(/^[A-Z0-9]+$/);

  const players = [
    { nick: "Alice", color: "#E4572E", zip: "AlphaBot.zip" },
    { nick: "Bob", color: "#17BEBB", zip: "BravoBot.zip" },
    { nick: "Carol", color: "#FFC914", zip: "CharlieBot.zip" },
  ];

  const playerContexts = [];
  for (const p of players) {
    // One context per player: the client keeps playerId in localStorage, so a shared
    // context would open the room as the previous player and hide the join form.
    const playerCtx = await newContext();
    const page = await playerCtx.newPage();
    await page.goto(`/r/${code}`);
    await page.getByPlaceholder("Seu nick").fill(p.nick);
    await page.locator("#color").fill(p.color);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByText("Seu tank")).toBeVisible();
    await page.locator("#zip").setInputFiles(path.join(zips, p.zip));
    await page.getByRole("button", { name: "Enviar zip" }).click();
    await expect
      .poll(async () => page.locator("body").innerText(), { timeout: 60_000 })
      .toMatch(/Bot:\s*\w+|AlphaBot|BravoBot|CharlieBot/i);
    await page.getByRole("button", { name: "Pronto" }).click();
    await expect(page.getByRole("button", { name: "Cancelar pronto" })).toBeVisible();
    playerContexts.push(playerCtx);
  }

  for (const c of playerContexts) await c.close();

  await expect(owner.getByRole("button", { name: "Jogar" })).toBeEnabled({
    timeout: 30_000,
  });
  await owner.getByRole("button", { name: "Jogar" }).click();
  await owner.bringToFront();

  await expect(owner.locator("#arenaWrap")).toBeVisible({ timeout: 60_000 });
  // hold a bit of arena time in the recording before status flips
  await expect
    .poll(async () => owner.locator("body").innerText(), { timeout: 240_000 })
    .toMatch(/Status:\s*(ended|failed)|Resultados|#\d/i);
  await expect(owner.locator("body")).not.toContainText(/Status:\s*failed/i);
  await owner.waitForTimeout(1500);

  await ctx.close();
});

/** Another player joins through the API, which pushes an SSE redraw to every open page. */
async function joinViaApi(page: Page, code: string, nick: string) {
  const res = await page.request.post(`/api/rooms/${code}/join`, {
    data: { nick, color: "#17BEBB" },
  });
  expect(res.ok()).toBeTruthy();
}

test("room redraw keeps the player's unsaved input", async ({ page }) => {
  const { room } = await (await page.request.post("/api/rooms")).json();
  await page.goto(`/r/${room.code}`);
  await expect(page.getByText("Status: lobby")).toBeVisible();

  // Join form: half-typed nick and color.
  await page.locator("#nick").fill("Ali");
  await page.locator("#color").fill("#112233");
  await joinViaApi(page, room.code, "Bob");
  await expect(page.getByText("Jogadores (1)")).toBeVisible();
  await expect(page.locator("#nick")).toHaveValue("Ali");
  await expect(page.locator("#color")).toHaveValue("#112233");

  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Jogadores (2)")).toBeVisible();

  // Own panel: chosen zip plus unsaved nick and color.
  await page.locator("#zip").setInputFiles(path.join(zips, "AlphaBot.zip"));
  await page.locator("#colorEdit").fill("#445566");
  await page.locator("#nickEdit").fill("Alice");
  await joinViaApi(page, room.code, "Carol");
  await expect(page.getByText("Jogadores (3)")).toBeVisible();
  await expect(page.locator("#nickEdit")).toHaveValue("Alice");
  await expect(page.locator("#nickEdit")).toBeFocused();
  await expect(page.locator("#colorEdit")).toHaveValue("#445566");
  expect(
    await page.locator("#zip").evaluate((el: HTMLInputElement) => el.files?.[0]?.name),
  ).toBe("AlphaBot.zip");

  // The surviving selection uploads, is cleared, and leaves the drafts alone.
  await page.getByRole("button", { name: "Enviar zip" }).click();
  await expect(page.locator("#uploadHint")).toContainText("Bot: AlphaBot");
  await expect(page.locator("#zip")).toHaveValue("");
  await expect(page.locator("#ready")).toBeEnabled();
  await expect(page.locator("#nickEdit")).toHaveValue("Alice");

  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.locator("#players")).toContainText("Alice");
});

test("scale report page renders", async ({ page }) => {
  await page.goto("/scale");
  await expect(
    page.getByRole("heading", { name: "Relatório de escala" }),
  ).toBeVisible();
});
