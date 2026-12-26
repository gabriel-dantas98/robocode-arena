/** HUD da partida. Criado uma vez; só toca no DOM quando um valor muda. */
import { CLASSES, LEVEL_XP, MAPS, MAX_LEVEL, PICKUPS, RULES, TEAMS, maxAmmo, maxHp, versionName, type MapId, type ModeId } from "../../shared/content";
import { FLAG, type PublicMember, type ScoreRow } from "../../shared/protocol";
import { inCloud, type Body } from "../../shared/sim";
import type { ViewTank } from "../render/arena";
import { errorOf, type Tech } from "../../shared/errors";
import { el } from "./dom";

export type HudFrame = {
  mode: ModeId; map: MapId; me: number; time: number; overtime: boolean; teamScore: [number, number]; goal: number;
  tanks: ViewTank[]; body: Body | null; hp: number; shield: number; respawn: number; pickups: string;
  ping: number; fps: number | null; pad: boolean;
  cursor: { x: number; y: number }; project: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean };
};
const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

const STREAKS: Record<number, string> = { 3: "Autoscaling", 5: "Alta disponibilidade", 8: "99,9% de uptime", 12: "99,999% de uptime" };
export class Hud {
  private cache = new Map<string, unknown>();
  private timer = el("div", { cls: "timer", "data-testid": "timer" });
  private left = el("b"); private right = el("b"); private caption = el("small");
  private feed = el("ul", { cls: "feed" });
  private hpFill = el("i"); private shieldFill = el("em"); private hpText = el("b"); private cls = el("span");
  private dash = this.skill("Dash"); private ability = this.skill("Super");
  private ammo = el("div", { cls: "ammo", "aria-label": "Munição" });
  private version = el("b", { cls: "version", "data-testid": "version" }); private xp = el("i");
  private pops = el("div", { cls: "pops" });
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
  scores: ScoreRow[] = [];
  private people = new Map<number, PublicMember>();
  private mode: ModeId = "ffa";
  private killer = { error: "", by: "" };
  /** Quedas de cada um desde a última vez que derrubou alguém. */
  private falls = new Map<number, number>();

  constructor(readonly root: HTMLElement) {
    this.dash.root.dataset.act = "dash";
    this.ability.root.dataset.act = "super";
    root.append(this.labels,
      el("div", { cls: "top", "data-act": "board" }, el("div", { cls: "score a" }, this.left), el("div", {}, this.timer, this.caption), el("div", { cls: "score b" }, this.right)),
      this.feed, this.hurt, this.banner, this.pops, this.death,
      el("div", { cls: "vitals" }, el("div", { cls: "who" }, this.version, this.cls, el("div", { cls: "xp" }, this.xp)), el("div", { cls: "hp" }, this.hpFill, this.shieldFill, this.hpText), this.ammo, this.buffs),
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
    this.pops.replaceChildren();
    this.banner.className = "banner";
    this.scores = [];
    this.killer = { error: "", by: "" };
    this.falls.clear(); this.streak = 0;
  }
  setPeople(p: Map<number, PublicMember>, mode: ModeId) { this.people = p; this.mode = mode; this.drawBoard(); }
  setScores(s: ScoreRow[]) { this.scores = s; this.drawBoard(); }
  scoreOf(id: number) { return this.scores.find((s) => s[0] === id)?.[1] ?? 0; }
  showBoard(on: boolean) { this.boardOn = on; this.board.hidden = !on; this.drawBoard(); }

  /** Relógio, placar, morte e rede: igual em todos os modos. */
  match(f: Pick<HudFrame, "mode" | "me" | "time" | "overtime" | "goal" | "teamScore" | "respawn" | "ping" | "fps"> & { dead: boolean }) {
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

    this.set("dead", f.dead ? `${Math.ceil(f.respawn)}${this.killer.error}` : "", () => {
      this.death.hidden = !f.dead;
      if (f.dead) this.death.replaceChildren(el("b", {}, this.killer.error), el("span", {}, `${this.killer.by}Reiniciando em ${Math.max(1, Math.ceil(f.respawn))}`));
    });
    this.net.hidden = f.fps === null;
    if (f.fps !== null) {
      // Verde, amarelo e vermelho: até 220 ms o servidor ainda confere os tiros com folga.
      const fps = f.fps, tone = (good: boolean, ok: boolean) => (good ? "good" : ok ? "ok" : "bad");
      this.set("net", `${fps}/${f.ping}`, () => this.net.replaceChildren(
        el("span", { cls: tone(fps >= 50, fps >= 30) }, `${fps} FPS`), el("span", { cls: tone(f.ping < 120, f.ping <= 220) }, `${f.ping} ms`)));
    }
  }
  /** Vida, versão e barra até a próxima. */
  life(me: number, level: number, hp: number, full: number) {
    this.set("hp", `${hp}/${full}`, () => {
      this.hpFill.style.width = `${(hp / full) * 100}%`;
      this.hpText.textContent = String(hp);
      this.hpFill.parentElement!.classList.toggle("low", hp < full * 0.35);
    });
    const xp = this.scores.find((s) => s[0] === me)?.[6] ?? 0, version = this.versionOf(me, level), from = level > 1 ? LEVEL_XP[level - 2] : 0, to = LEVEL_XP[level - 1];
    this.set("xp", `${version}:${xp}`, () => {
      if (this.version.textContent !== version) {
        this.version.textContent = version;
        this.version.getAnimations().forEach((a) => a.cancel());
        this.version.animate([{ transform: "scale(1.45)" }, { transform: "none" }], { duration: 350, easing: "ease-out" });
      }
      this.version.classList.toggle("max", level >= MAX_LEVEL);
      this.xp.style.width = `${to ? Math.min(1, (xp - from) / (to - from)) * 100 : 100}%`;
    });
  }
  label(name: string, accent: string) { this.set("cls", name, () => { this.cls.textContent = name; this.root.style.setProperty("--accent", accent); }); }

  update(f: HudFrame) {
    this.match({ ...f, dead: !!f.body && !f.body.alive });
    const b = f.body;
    if (b) {
      const c = CLASSES[b.cls];
      this.life(f.me, b.level, f.hp, maxHp(b));
      this.label(c.name, c.accent);
      this.set("super", b.cls, () => { this.ability.label.textContent = c.super.name; });
      this.set("sh", f.shield, () => { this.shieldFill.style.width = `${Math.min(1, f.shield / RULES.firewall) * 100}%`; });
      const slots = maxAmmo(b.level);
      this.set("slots", slots, () => this.ammo.replaceChildren(...Array.from({ length: slots }, () => el("i", {}, el("b")))));
      this.set("ammo", Math.round(b.ammo * 25), () => [...this.ammo.children].forEach((x, i) => {
        const k = Math.max(0, Math.min(1, b.ammo - i));
        x.classList.toggle("full", k >= 1);
        (x.firstElementChild as HTMLElement).style.width = `${k * 100}%`;
      }));
      this.set("pad", f.pad, () => { this.dash.key.textContent = f.pad ? "A" : "Espaço"; this.ability.key.textContent = f.pad ? "LB" : "E"; });
      const dash = Math.ceil(b.dashCd * 10);
      this.set("d", dash, () => {
        this.dash.root.classList.toggle("ready", dash <= 0);
        this.dash.root.style.setProperty("--p", String(1 - b.dashCd / RULES.dashCooldown));
        this.dash.time.textContent = dash > 0 ? String(Math.ceil(b.dashCd)) : "";
      });
      const charge = Math.floor(b.charge * 100);
      this.set("a", charge, () => {
        this.ability.root.classList.toggle("ready", charge >= 100);
        this.ability.root.classList.toggle("super", charge >= 100);
        this.ability.root.style.setProperty("--p", String(b.charge));
        this.ability.time.textContent = charge < 100 ? `${charge}%` : "";
      });
      const on = [b.overT > 0 && ["Overclock", b.overT, PICKUPS.overclock.color], b.shield > 0 && ["Firewall", b.shieldT, PICKUPS.firewall.color],
        b.ownT > 0 && ["Borrow Checker", b.ownT, "#ffb347"], b.hideT > 0 && ["Invisível", b.hideT, "#ff9d2e"], b.cold && ["Dano dobrado", 0, "#ff9d2e"],
        b.alive && b.hideT <= 0 && inCloud(MAPS[f.map], b) && ["Na nuvem", 0, "#dcebfa"], b.protT > 0 && b.alive && ["Protegido", b.protT, "#f2f5f7"]]
        .filter(Boolean) as [string, number, string][];
      this.set("buffs", on.map((x) => x[0] + Math.ceil(x[1])).join(), () =>
        this.buffs.replaceChildren(...on.map(([n, t, col]) => el("span", { style: `--c:${col}` }, n, t > 0 && el("b", {}, Math.ceil(t))))));
      const reload = b.alive && b.ammo < 1 ? b.ammo : 1;
      this.cursor.style.setProperty("--p", String(Math.max(0, reload)));
    }
    this.cursor.style.transform = `translate(${f.cursor.x}px, ${f.cursor.y}px)`;
    this.drawTags(f);
    this.drawMap(f);
  }

  private drawTags(f: HudFrame) {
    const seen = new Set<number>();
    const team = f.tanks.find((t) => t.id === f.me)?.team ?? -1;
    for (const t of f.tanks) {
      if (t.id === f.me || t.hidden || !(t.flags & FLAG.alive)) continue;
      const p = f.project(t.x, 2.6, t.z - 0.4);
      if (!p.ok) continue;
      seen.add(t.id);
      let tag = this.tags.get(t.id);
      if (!tag) {
        const bar = el("i");
        tag = { root: el("div", { cls: "tag" }, el("span", {}, el("b"), el("u")), el("em", {}, bar)), bar, key: "" };
        this.tags.set(t.id, tag);
        this.labels.append(tag.root);
      }
      tag.root.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      const key = `${t.name}${t.hp}${t.cls}${t.team}${this.versionOf(t.id, t.level)}`;
      if (tag.key !== key) {
        tag.key = key;
        const [ver, name] = tag.root.firstElementChild!.children;
        ver.textContent = this.versionOf(t.id, t.level).slice(1).replace(" LTS", "");
        ver.className = t.level >= MAX_LEVEL ? "max" : "";
        name.textContent = t.name;
        tag.root.className = `tag ${team >= 0 && t.team === team ? "ally" : ""}`;
        tag.bar.style.width = `${Math.min(1, t.hp / maxHp(t)) * 100}%`;
      }
    }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.root.remove(); this.tags.delete(id); }
  }
  private drawMap(f: HudFrame) {
    const g = this.map.getContext("2d")!, m = MAPS[f.map], s = 3;
    const X = (x: number) => (x + m.hw) * s, Z = (z: number) => (z + m.hd) * s;
    g.clearRect(0, 0, 240, 168);
    g.fillStyle = "#dcebfa40";
    for (const c of m.clouds) { g.beginPath(); g.arc(X(c.x), Z(c.z), c.r * s, 0, 7); g.fill(); }
    for (const b of m.walls) { g.fillStyle = b.tint ? `${b.tint}b0` : "#5b6d7f"; g.fillRect(X(b.x - b.hw), Z(b.z - b.hd), b.hw * 2 * s, b.hd * 2 * s); }
    m.pickups.forEach((p, i) => {
      if (f.pickups[i] === "0") return;
      g.fillStyle = PICKUPS[p.kind].color;
      g.fillRect(X(p.x) - 3, Z(p.z) - 3, 6, 6);
    });
    for (const t of f.tanks) {
      if (t.hidden || !(t.flags & FLAG.alive)) continue;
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

  private streak = 0;
  /** Devolve se a queda fechou um marco de sequência do próprio jogador. */
  kill(e: { id: number; by: number; as: number[]; x: number; z: number; head?: boolean }, me: number, tech: Tech | undefined = this.people.get(e.by)?.cls, map?: string): boolean {
    const { id, by } = e, who = (n: number) => this.people.get(n)?.name ?? "?";
    const name = (n: number) => {
      const p = this.people.get(n);
      return el("b", { style: `color:${this.mode === "teams" && p ? TEAMS[p.team].color : (p?.color ?? "#fff")}` }, who(n));
    };
    const alone = !this.people.has(by) || by === id, falls = (this.falls.get(id) ?? 0) + 1;
    this.falls.set(id, falls);
    if (!alone) this.falls.set(by, 0);
    const error = errorOf({ ...e, tech: alone && tech !== "fall" && tech !== "fire" ? undefined : tech, falls, map }), tag = el("code", {}, error);
    const li = alone ? el("li", {}, name(id), " caiu ", tag) : el("li", { cls: by === me ? "mine" : id === me ? "lost" : "" }, name(by), " derrubou ", name(id), " ", tag);
    this.feed.prepend(li);
    while (this.feed.children.length > 5) this.feed.lastElementChild!.remove();
    setTimeout(() => li.remove(), 6000);
    if (id === me) this.killer = { error, by: alone ? "" : `${who(by)} derrubou você. ` };
    if (by === me && id !== me) this.pop(error, who(id), "down");
    else if (e.as.includes(me)) this.pop("Assistência");
    // Sequência sem cair: cada marco é anunciado e tem som próprio.
    if (id === me) this.streak = 0;
    else if (by === me) {
      const mark = STREAKS[++this.streak];
      if (mark) this.pop(mark, `${this.streak} sem cair`, "up");
      return !!mark;
    }
    return false;
  }
  private pop(text: string, small = "", cls = "") {
    const p = el("p", { cls: `pop ${cls}` }, text, small && el("small", {}, small));
    this.pops.append(p);
    while (this.pops.children.length > 3) this.pops.firstElementChild!.remove();
    setTimeout(() => p.remove(), cls === "up" ? 3200 : 1500);
  }
  /** O placar só vem quando muda; até chegar o da versão nova, vale `x.0.0`. */
  versionOf(id: number, level: number) {
    const s = this.scores.find((r) => r[0] === id);
    return s && s[5] === level ? versionName(level, s[7], s[8]) : versionName(level);
  }
  levelUp(name: string, level: number, perk: string) { this.pop(`${name} ${versionName(level)}`, `Breaking change: ${perk}`, "up"); }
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
      el("thead", {}, el("tr", {}, [head, "Pontos", "Elim.", "Mortes", "Assist.", "Versão"].map((h, i) => el("th", { scope: "col", style: !i && color ? `color:${color}` : undefined }, h)))),
      el("tbody", {}, list.map((s) => {
        const p = this.people.get(s[0]);
        return el("tr", {}, el("td", {}, el("i", { style: `background:${p?.color}` }), p?.name ?? "?", p?.bot && el("small", {}, " bot")), s.slice(1, 5).map((v) => el("td", {}, v)), el("td", {}, versionName(s[5], s[7], s[8])));
      })));
    this.board.replaceChildren(...(this.mode === "teams"
      ? TEAMS.map((t, i) => table(rows.filter((s) => this.people.get(s[0])?.team === i), `Time ${t.name}`, t.color)) : [table(rows, "Jogador")]));
  }
}
