/** HUD da partida. Criado uma vez; só toca no DOM quando um valor muda. */
import { CLASSES, MAPS, PICKUPS, RULES, TEAMS, type ModeId } from "../../shared/content";
import { FLAG, type PublicMember, type ScoreRow } from "../../shared/protocol";
import type { Body } from "../../shared/sim";
import type { ViewTank } from "../render/arena";
import { el } from "./dom";

export type HudFrame = {
  mode: ModeId; me: number; time: number; overtime: boolean; teamScore: [number, number]; goal: number;
  tanks: ViewTank[]; body: Body | null; hp: number; shield: number; respawn: number; pickups: string;
  ping: number; fps: number | null; pad: boolean;
  cursor: { x: number; y: number }; project: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean };
};
const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

export class Hud {
  private cache = new Map<string, unknown>();
  private timer = el("div", { cls: "timer", "data-testid": "timer" });
  private left = el("b"); private right = el("b"); private caption = el("small");
  private feed = el("ul", { cls: "feed" });
  private hpFill = el("i"); private shieldFill = el("em"); private hpText = el("b"); private cls = el("span");
  private dash = this.skill("Dash"); private ability = this.skill("Habilidade");
  private map = el("canvas", { cls: "map", width: 240, height: 168 });
  private labels = el("div", { cls: "labels" });
  private tags = new Map<number, { root: HTMLElement; bar: HTMLElement; key: string }>();
  private hurt = el("div", { cls: "hurt" });
  private banner = el("div", { cls: "banner" });
  private death = el("div", { cls: "death", hidden: true });
  private cursor = el("div", { cls: "cursor" });
  private net = el("div", { cls: "net" });
  private board = el("div", { cls: "board", hidden: true });
  private boardOn = false;
  private buffs = el("div", { cls: "buffs" });
  private bannerTimer = 0;
  private scores: ScoreRow[] = [];
  private people = new Map<number, PublicMember>();
  private mode: ModeId = "ffa";
  private killer = "";

  constructor(readonly root: HTMLElement) {
    root.append(this.labels,
      el("div", { cls: "top" }, el("div", { cls: "score a" }, this.left), el("div", {}, this.timer, this.caption), el("div", { cls: "score b" }, this.right)),
      this.feed, this.hurt, this.banner, this.death,
      el("div", { cls: "vitals" }, this.cls, el("div", { cls: "hp" }, this.hpFill, this.shieldFill, this.hpText), this.buffs),
      el("div", { cls: "skills" }, this.dash.root, this.ability.root),
      this.map, this.net, this.cursor, this.board);
  }
  private skill(name: string) {
    const key = el("kbd"), label = el("span", {}, name), time = el("b");
    return { root: el("div", { cls: "skill" }, time, key, label), key, label, time };
  }
  private set(key: string, v: unknown, apply: () => void) { if (this.cache.get(key) !== v) { this.cache.set(key, v); apply(); } }

  reset() {
    this.cache.clear();
    this.feed.replaceChildren();
    for (const t of this.tags.values()) t.root.remove();
    this.tags.clear();
    this.hurt.replaceChildren();
    this.banner.className = "banner";
    this.scores = [];
    this.killer = "";
  }
  setPeople(p: Map<number, PublicMember>, mode: ModeId) { this.people = p; this.mode = mode; this.drawBoard(); }
  setScores(s: ScoreRow[]) { this.scores = s; this.drawBoard(); }
  showBoard(on: boolean) { this.boardOn = on; this.board.hidden = !on; this.drawBoard(); }

  update(f: HudFrame) {
    this.set("time", clock(f.time), () => { this.timer.textContent = clock(f.time); });
    this.set("low", f.time <= 30 || f.overtime, () => this.timer.classList.toggle("low", f.time <= 30 || f.overtime));
    this.set("cap", `${f.overtime}${f.goal}`, () => { this.caption.textContent = f.overtime ? "Prorrogação: o próximo ponto vence" : `Meta: ${f.goal}`; });
    const mine = this.scores.find((s) => s[0] === f.me)?.[1] ?? 0;
    const lead = this.scores.reduce((a, s) => (s[0] !== f.me && s[1] > a[1] ? s : a), [0, -99] as number[]);
    const [l, r] = f.mode === "teams" ? f.teamScore : [mine, lead[1] === -99 ? 0 : lead[1]];
    this.set("l", `${f.mode}${l}`, () => { this.left.textContent = String(l); (this.left.parentElement as HTMLElement).dataset.name = f.mode === "teams" ? TEAMS[0].name : "Você"; });
    const rn = f.mode === "teams" ? TEAMS[1].name : (this.people.get(lead[0])?.name ?? "Rival");
    this.set("r", `${rn}${r}`, () => { this.right.textContent = String(r); (this.right.parentElement as HTMLElement).dataset.name = rn; });
    this.set("mode", f.mode, () => { this.root.dataset.mode = f.mode; });

    const b = f.body;
    if (b) {
      const c = CLASSES[b.cls];
      this.set("cls", b.cls, () => { this.cls.textContent = c.name; this.ability.label.textContent = c.ability.name; });
      this.set("hp", f.hp, () => {
        this.hpFill.style.width = `${(f.hp / c.hp) * 100}%`;
        this.hpText.textContent = String(f.hp);
        this.hpFill.parentElement!.classList.toggle("low", f.hp < c.hp * 0.35);
      });
      this.set("sh", f.shield, () => { this.shieldFill.style.width = `${(f.shield / RULES.firewall) * 100}%`; });
      this.set("pad", f.pad, () => { this.dash.key.textContent = f.pad ? "A" : "Espaço"; this.ability.key.textContent = f.pad ? "LB" : "E"; });
      for (const [k, s, cd, max] of [["d", this.dash, b.dashCd, RULES.dashCooldown], ["a", this.ability, b.abilityCd, c.ability.cooldown]] as const) {
        const q = Math.ceil(cd * 10);
        this.set(k, q, () => {
          s.root.classList.toggle("ready", q <= 0);
          s.root.style.setProperty("--p", String(1 - cd / max));
          s.time.textContent = q > 0 ? String(Math.ceil(cd)) : "";
        });
      }
      const on = [b.overT > 0 && ["Overclock", b.overT, PICKUPS.overclock.color], b.shield > 0 && ["Firewall", b.shieldT, PICKUPS.firewall.color],
        b.armorT > 0 && ["Legado", b.armorT, "#ffb347"], b.triple && ["Tiro triplo", 0, "#f2f5f7"], b.protT > 0 && b.alive && ["Protegido", b.protT, "#f2f5f7"]]
        .filter(Boolean) as [string, number, string][];
      this.set("buffs", on.map((x) => x[0] + Math.ceil(x[1])).join(), () =>
        this.buffs.replaceChildren(...on.map(([n, t, col]) => el("span", { style: `--c:${col}` }, n, t > 0 && el("b", {}, Math.ceil(t))))));
      const reload = b.fireCd > 0 && b.alive ? 1 - b.fireCd / c.fireInterval : 1;
      this.cursor.style.setProperty("--p", String(Math.max(0, reload)));
    }
    const dead = !!b && !b.alive;
    this.set("dead", dead ? `${Math.ceil(f.respawn)}${this.killer}` : "", () => {
      this.death.hidden = !dead;
      if (dead) this.death.replaceChildren(el("b", {}, this.killer), el("span", {}, `Voltando em ${Math.max(1, Math.ceil(f.respawn))}`));
    });
    this.cursor.style.transform = `translate(${f.cursor.x}px, ${f.cursor.y}px)`;
    const net = `${f.fps !== null ? `${f.fps} FPS   ` : ""}${f.ping} ms`;
    this.set("net", net, () => { this.net.textContent = net; });
    this.drawTags(f);
    this.drawMap(f);
  }

  private drawTags(f: HudFrame) {
    const seen = new Set<number>();
    const team = f.tanks.find((t) => t.id === f.me)?.team ?? -1;
    for (const t of f.tanks) {
      if (t.id === f.me || !(t.flags & FLAG.alive)) continue;
      const p = f.project(t.x, 2.6, t.z - 0.4);
      if (!p.ok) continue;
      seen.add(t.id);
      let tag = this.tags.get(t.id);
      if (!tag) {
        const bar = el("i");
        tag = { root: el("div", { cls: "tag" }, el("span"), el("em", {}, bar)), bar, key: "" };
        this.tags.set(t.id, tag);
        this.labels.append(tag.root);
      }
      tag.root.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      const key = `${t.name}${t.hp}${t.cls}${t.team}`;
      if (tag.key !== key) {
        tag.key = key;
        tag.root.firstElementChild!.textContent = t.name;
        tag.root.className = `tag ${team >= 0 && t.team === team ? "ally" : ""}`;
        tag.bar.style.width = `${(t.hp / CLASSES[t.cls].hp) * 100}%`;
      }
    }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.root.remove(); this.tags.delete(id); }
  }
  private drawMap(f: HudFrame) {
    const g = this.map.getContext("2d")!, m = MAPS.datacenter, s = 3;
    const X = (x: number) => (x + m.hw) * s, Z = (z: number) => (z + m.hd) * s;
    g.clearRect(0, 0, 240, 168);
    g.fillStyle = "#5b6d7f";
    for (const b of m.walls) g.fillRect(X(b.x - b.hw), Z(b.z - b.hd), b.hw * 2 * s, b.hd * 2 * s);
    m.pickups.forEach((p, i) => {
      if (f.pickups[i] === "0") return;
      g.fillStyle = PICKUPS[p.kind].color;
      g.fillRect(X(p.x) - 3, Z(p.z) - 3, 6, 6);
    });
    for (const t of f.tanks) {
      if (!(t.flags & FLAG.alive)) continue;
      const x = X(t.x), z = Z(t.z);
      g.fillStyle = t.id === f.me ? "#ffffff" : f.mode === "teams" ? TEAMS[t.team].color : "#ff7a6b";
      g.beginPath();
      if (t.id === f.me) {
        const c = Math.cos(t.turret), n = Math.sin(t.turret);
        g.moveTo(x + c * 9, z + n * 9); g.lineTo(x - c * 5 - n * 6, z - n * 5 + c * 6); g.lineTo(x - c * 5 + n * 6, z - n * 5 - c * 6);
      } else if (f.mode === "teams" && t.team === 1) { g.moveTo(x, z - 6); g.lineTo(x + 6, z); g.lineTo(x, z + 6); g.lineTo(x - 6, z); }
      else g.arc(x, z, 4.5, 0, 7);
      g.fill();
    }
  }

  kill(id: number, by: number, as: number[], me: number) {
    const name = (n: number) => {
      const p = this.people.get(n);
      return el("b", { style: `color:${this.mode === "teams" && p ? TEAMS[p.team].color : (p?.color ?? "#fff")}` }, p?.name ?? "?");
    };
    const li = id === by ? el("li", {}, name(id), " se eliminou") : el("li", { cls: by === me ? "mine" : id === me ? "lost" : "" }, name(by), " eliminou ", name(id));
    this.feed.prepend(li);
    while (this.feed.children.length > 5) this.feed.lastElementChild!.remove();
    setTimeout(() => li.remove(), 6000);
    if (id === me) this.killer = id === by ? "Você se eliminou" : `Eliminado por ${this.people.get(by)?.name ?? "?"}`;
    if (by === me && id !== me) this.pop(`Eliminou ${this.people.get(id)?.name ?? "?"}`);
    else if (as.includes(me)) this.pop("Assistência");
  }
  private pop(text: string) {
    const p = el("p", { cls: "pop" }, text);
    this.root.append(p);
    setTimeout(() => p.remove(), 1500);
  }
  damage(a: number) {
    const d = el("i", { style: `--a:${a + Math.PI}rad` });
    this.hurt.append(d);
    setTimeout(() => d.remove(), 700);
  }
  hitMarker() { this.cursor.classList.remove("hit"); void this.cursor.offsetWidth; this.cursor.classList.add("hit"); }
  announce(text: string, kind = "", ms = 1200) {
    clearTimeout(this.bannerTimer);
    this.banner.textContent = text;
    this.banner.className = "banner";
    void this.banner.offsetWidth;
    this.banner.className = `banner on ${kind}`;
    this.bannerTimer = window.setTimeout(() => { this.banner.className = "banner"; }, ms);
  }
  private drawBoard() {
    if (!this.boardOn) return;
    const rows = [...this.scores].sort((a, b) => b[1] - a[1]);
    const table = (list: ScoreRow[], head: string, color?: string) => el("table", { cls: "scores" },
      el("thead", {}, el("tr", {}, [head, "Pontos", "Elim.", "Mortes", "Assist."].map((h, i) => el("th", { scope: "col", style: !i && color ? `color:${color}` : undefined }, h)))),
      el("tbody", {}, list.map((s) => {
        const p = this.people.get(s[0]);
        return el("tr", {}, el("td", {}, el("i", { style: `background:${p?.color}` }), p?.name ?? "?", p?.bot && el("small", {}, " bot")), s.slice(1).map((v) => el("td", {}, v)));
      })));
    this.board.replaceChildren(...(this.mode === "teams"
      ? TEAMS.map((t, i) => table(rows.filter((s) => this.people.get(s[0])?.team === i), `Time ${t.name}`, t.color)) : [table(rows, "Jogador")]));
  }
}
