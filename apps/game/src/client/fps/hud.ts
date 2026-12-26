/** Parte do HUD que só existe em primeira pessoa. */
import { FPS, LADDER, NADE, RUNG, WEAPON_IDS, WEAPONS } from "../../shared/fps/content";
import { ammoOf, dashTime, fpsMaxHp, type FpsBody } from "../../shared/fps/sim";
import { el } from "../ui/dom";

export type Tag = { id: number; name: string; version: string; hp: number; level: number; x: number; y: number };
export class FpsHud {
  private cache = new Map<string, unknown>();
  private cross = el("div", { cls: "cross" }, el("i"), el("i"), el("i"), el("i"), el("u"), el("s"), el("b"));
  private slots = WEAPON_IDS.map((id, i) => el("div", { cls: "slot", "data-act": "swap", "data-weapon": id, style: `--c:${WEAPONS[id].accent}` }, el("kbd", {}, i + 1), el("span", {}, WEAPONS[id].name), el("b")));
  private nade = el("div", { cls: "slot nade", "data-act": "nade", style: `--c:${NADE.accent}` }, el("kbd", {}, "G"), el("span", {}, "ForkBomb"), el("b"));
  /** Gun Game: a sequência de armas, com um marcador por eliminação. */
  private rungs = LADDER.map((id) => el("div", { cls: "rung", "data-weapon": id, style: `--c:${WEAPONS[id].accent}` }, el("span", {}, WEAPONS[id].name), el("div", { cls: "pips" }, Array.from({ length: RUNG }, () => el("i")))));
  private ladder = el("div", { cls: "ladder", hidden: true }, this.rungs);
  private dash = el("div", { cls: "dash", "data-act": "dash" }, el("i"), el("span", {}, "Dash"));
  private tags = el("div", { cls: "labels" });
  private names = new Map<number, { root: HTMLElement; bar: HTMLElement; key: string }>();
  private hint = el("div", { cls: "hint", hidden: true }, "Clique para mirar com o mouse");
  private scope = el("div", { cls: "scope", hidden: true });
  private low = el("div", { cls: "lowhp" });
  private fire = el("div", { cls: "burning", hidden: true });
  private numbers: { e: HTMLElement; x: number; y: number; z: number; life: number }[] = [];
  readonly root = el("div", { cls: "fps" }, this.low, this.fire, this.scope, this.tags, this.cross, el("div", { cls: "arms" }, this.dash), el("div", { cls: "belt" }, this.slots, this.nade), this.ladder, this.hint);

  constructor(parent: HTMLElement) { parent.prepend(this.root); }
  private set(k: string, v: unknown, f: () => void) { if (this.cache.get(k) !== v) { this.cache.set(k, v); f(); } }
  reset() {
    this.cache.clear();
    for (const t of this.names.values()) t.root.remove();
    this.names.clear();
    for (const n of this.numbers) n.e.remove();
    this.numbers = [];
  }
  update(o: { kills: number; body: FpsBody | null; hp: number; zoom: number; free: boolean; tags: Tag[]; project: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean }; dt: number }) {
    const b = o.body, on = !!b?.alive;
    this.set("cross", on, () => { this.cross.hidden = !on; });
    this.set("hint", o.free, () => { this.hint.hidden = !o.free; });
    if (b) {
      const w = WEAPONS[WEAPON_IDS[b.weapon]], scoped = on && w.id === "lambda" && o.zoom > 0.7;
      this.set("scope", scoped, () => { this.scope.hidden = !scoped; });
      const move = Math.min(1, Math.hypot(b.vx, b.vz) / FPS.speed);
      this.cross.style.setProperty("--gap", `${(5 + w.spread * 260 * (1 - o.zoom * 0.3) + move * 3 + b.cd * 14).toFixed(1)}px`);
      this.cross.style.setProperty("--p", String(b.charge));
      this.set("w", b.weapon, () => this.slots.forEach((s, i) => s.classList.toggle("on", i === b.weapon)));
      this.slots.forEach((s, i) => { const n = ammoOf(b, i), t = n === Infinity ? "∞" : String(n); this.set(`a${i}`, t, () => { s.lastElementChild!.textContent = t; s.hidden = n <= 0; }); });
      this.set("nades", b.nades, () => { this.nade.lastElementChild!.textContent = String(b.nades); this.nade.classList.toggle("out", !b.nades); });
      const guns = b.lock > 0;
      this.set("guns", guns, () => { this.slots[0].parentElement!.hidden = guns; this.ladder.hidden = !guns; });
      if (guns) this.set("kills", `${o.kills}/${b.weapon}`, () => this.rungs.forEach((r, i) => {
        const done = o.kills - i * RUNG;
        r.classList.toggle("on", LADDER[i] === w.id);
        r.classList.toggle("done", done >= RUNG);
        [...r.lastElementChild!.children].forEach((p, k) => p.classList.toggle("full", k < done));
      }));
      const ready = b.dashCd <= 0;
      this.set("dash", Math.ceil(b.dashCd * 20), () => { this.dash.classList.toggle("ready", ready); (this.dash.firstElementChild as HTMLElement).style.width = `${(1 - b.dashCd / dashTime(b.level)) * 100}%`; });
      const danger = on ? Math.max(0, 1 - o.hp / (fpsMaxHp(b.level) * 0.4)) : 0;
      this.set("low", Math.round(danger * 10), () => { this.low.style.opacity = String(danger); });
    }
    const seen = new Set<number>();
    for (const t of o.tags) {
      seen.add(t.id);
      let n = this.names.get(t.id);
      if (!n) {
        const bar = el("i");
        n = { root: el("div", { cls: "tag" }, el("span", {}, el("b"), el("u")), el("em", {}, bar)), bar, key: "" };
        this.names.set(t.id, n);
        this.tags.append(n.root);
      }
      n.root.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px)`;
      const key = `${t.name}${t.hp}${t.version}`;
      if (n.key !== key) {
        n.key = key;
        const [v, name] = n.root.firstElementChild!.children;
        v.textContent = t.version.slice(1).replace(" LTS", "");
        name.textContent = t.name;
        n.bar.style.width = `${Math.min(1, t.hp / fpsMaxHp(t.level)) * 100}%`;
      }
    }
    for (const [id, n] of this.names) if (!seen.has(id)) { n.root.remove(); this.names.delete(id); }
    this.numbers = this.numbers.filter((n) => {
      n.life -= o.dt; n.y += o.dt * 0.9;
      if (n.life <= 0) { n.e.remove(); return false; }
      const p = o.project(n.x, n.y, n.z);
      n.e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      n.e.style.opacity = p.ok ? String(Math.min(1, n.life * 3)) : "0";
      return true;
    });
  }
  burn(on: boolean) { this.set("burn", on, () => { this.fire.hidden = !on; }); }
  damage(x: number, y: number, z: number, d: number, head: boolean) {
    const e = el("div", { cls: `dmg ${head ? "head" : ""}` }, d);
    this.tags.append(e);
    this.numbers.push({ e, x: x + (Math.random() - 0.5) * 0.5, y: y + 0.2, z, life: 0.75 });
    if (this.numbers.length > 24) this.numbers.shift()!.e.remove();
  }
  hit(head: boolean, kill = false) {
    const x = this.cross.lastElementChild as HTMLElement;
    x.className = kill ? "kill" : head ? "head" : "";
    x.getAnimations().forEach((a) => a.cancel());
    x.animate([{ opacity: 1, transform: "scale(1.5)" }, { opacity: 1, transform: "scale(1)", offset: 0.4 }, { opacity: 0 }], { duration: kill ? 420 : 200 });
  }
}
