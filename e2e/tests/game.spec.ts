import { expect, test, type Browser, type Page } from "@playwright/test";

/** Precisa de GAME_MATCH_SECONDS curto no servidor (ex.: 20) para a partida acabar logo. */
async function player(browser: Browser, name: string, path = "/"): Promise<{ page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.addInitScript((n) => {
    localStorage.setItem("arena.options", JSON.stringify({ quality: "low" }));
    if (n) localStorage.setItem("arena.profile", JSON.stringify({ name: n, color: "#2fe0c8", cls: "segfault" }));
  }, name);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(path);
  await expect(page.locator(".title")).toBeVisible();
  await page.keyboard.press("Enter");
  return { page, errors };
}

test("duas pessoas: link, partida em times, resultado e volta à sala", async ({ browser }) => {
  const a = await player(browser, "Ana");
  await a.page.getByRole("button", { name: "Criar sala" }).click();
  const code = await a.page.getByTestId("code").innerText();
  const b = await player(browser, "Bia", `/g/${code}`);
  await expect(b.page.locator(".people")).toContainText("Ana");
  await expect(a.page.locator(".room")).toContainText("Bia");

  await a.page.getByRole("button", { name: "Times" }).click();
  await a.page.getByRole("button", { name: "4", exact: true }).click();
  await b.page.getByRole("button", { name: "Estou pronto" }).click();
  await expect(a.page.locator(".room")).toContainText("1 de 1 prontos");
  await a.page.getByRole("button", { name: "Iniciar partida" }).click();

  for (const p of [a, b]) await expect(p.page.locator("#hud")).toBeVisible();
  const before = await a.page.getByTestId("timer").innerText();
  await a.page.mouse.move(700, 200);
  await a.page.mouse.down();
  await a.page.keyboard.down("KeyD");
  await expect(a.page.getByTestId("timer")).not.toHaveText(before, { timeout: 15_000 });
  await a.page.keyboard.up("KeyD");
  await a.page.mouse.up();

  // Recarregar a página no meio devolve a pessoa à mesma partida.
  await b.page.reload();
  await expect(b.page.locator(".title")).toBeVisible();
  await b.page.keyboard.press("Enter");
  await expect(b.page.locator("#hud")).toBeVisible();

  for (const p of [a, b]) await expect(p.page.getByTestId("outcome")).toHaveText(/Vitória|Derrota|Empate/, { timeout: 110_000 });
  await expect(a.page.locator(".scores tbody tr")).toHaveCount(4);
  await a.page.getByRole("button", { name: "Voltar à sala" }).click();
  await expect(a.page.getByRole("button", { name: "Iniciar partida" })).toBeVisible();
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test("primeira vez: escolhe nick e entra pelo jogo rápido", async ({ browser }) => {
  const { page, errors } = await player(browser, "");
  await page.getByRole("button", { name: "Jogo rápido" }).click();
  await page.getByRole("button", { name: "Jogar" }).click();
  await expect(page.getByRole("alert")).toContainText("2 letras");
  await page.getByLabel("Nick").fill("Novata");
  await page.getByRole("button", { name: "Tech Debt" }).click();
  await page.getByRole("button", { name: "Jogar" }).click();
  await expect(page.locator("#hud")).toBeVisible();
  await expect(page.locator(".vitals")).toContainText("Tech Debt");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sair da partida" }).click();
  await expect(page.locator(".menu")).toBeVisible();
  expect(errors).toEqual([]);
});

test("código inexistente explica o problema; menus funcionam só com o teclado", async ({ browser }) => {
  const { page } = await player(browser, "Ana", "/g/ZZZZZ");
  await expect(page.getByRole("alertdialog")).toContainText("Sala não encontrada");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Jogo rápido" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: "Criar sala" })).toBeFocused();
});

test("o Clássico continua no ar", async ({ page }) => {
  test.skip(!!process.env.GAME_ONLY, "só o jogo novo está rodando");
  await page.goto("/classic");
  await expect(page.getByRole("button", { name: "Criar lobby" })).toBeVisible();
  await page.goto("/lab");
  await expect(page.locator(".lab-brand")).toBeVisible();
});
