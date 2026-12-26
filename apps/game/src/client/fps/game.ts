/** Partida em primeira pessoa no navegador: junta controles, predição, cena, HUD e som. */
import { DT, MODES, TICK_RATE } from "../../shared/content";
import { FPS_PERKS, fireAt, inFire, LADDER, sightAt, WEAPON_IDS, WEAPONS, type FpsMapId } from "../../shared/fps/content";
import { decodePlayer, FF, quantizeFps, type FpsSnap, type NetPlayer } from "../../shared/fps/protocol";
import { mapAt, routeIn, ROUTES } from "../../shared/fps/live";
import { ammoOf, fpsMaxHp, launch, sees, strike, type FpsEvent } from "../../shared/fps/sim";
import type { PublicMember } from "../../shared/protocol";
import type { Sound } from "../audio";
import type { Controls } from "../input";
import type { Net } from "../net";
import type { Options } from "../store";
import type { Hud } from "../ui/hud";
import { assist } from "./assist";
import { FpsHud, type Tag } from "./hud";
import { FpsInterp, FpsPredictor, Guesses, Trigger } from "./predict";
import { FpsView } from "./view";

const mark = (name: string) => { performance.clearMarks(name); performance.mark(name); };
export class FpsGame {
  readonly view = new FpsView();
  private hud: FpsHud;
  private predictor = new FpsPredictor();
  private interp = new FpsInterp();
  private guesses = new Guesses();
  private trigger = new Trigger();
  private snap: FpsSnap | null = null;
  private events: [number, FpsEvent][] = [];
  private seen: (NetPlayer & { color: string })[] = [];
  private walked = new Map<number, { x: number; z: number; d: number }>();
  private want = 0;
  private zoom = 0;
  private acc = 0;
  private seq = 0;
  private charging = false;
  private alive = false;
  /** Há um tiro próprio que ainda não foi desenhado. */
  private fresh = false;
  /** O pager já tocou neste incidente. */ private paged = false;
  private burnT = 0;
  private rerouting = false;
  private eye: "open" | "soon" | "shut" = "shut";
  /** Números dos tiros próprios já desenhados nesta partida. */
  private drawn = new Set<number>();
  private thrown = new Set<number>();
  private opt!: Options;
  me = 0;
  mode: "fps" | "gungame" = "fps";
  people = new Map<number, PublicMember>();

  constructor(private readonly o: { controls: Controls; net: Net; sound: Sound; hud: Hud }) {
    this.hud = new FpsHud(o.hud.root);
    o.controls.onWeapon = (w) => this.pick(w);
  }
  set map(id: FpsMapId) { this.view.setMap(id); this.predictor.map = this.view.map; }
  options(o: Options) {
    this.opt = o;
    this.view.shakeScale = o.shake ? 1 : 0;
    this.view.flashScale = o.calm ? 0.15 : 1;
  }
  welcome() { this.seq = 0; this.reset(); }
  enter() { this.reset(); this.hud.reset(); this.view.clear(); this.o.controls.lock(); }
  private reset() {
    this.predictor.reset();
    this.interp.reset();
    this.guesses.reset();
    this.trigger.reset();
    this.events = [];
    this.snap = null;
    this.walked.clear();
    this.drawn.clear();
    this.thrown.clear();
    this.want = this.acc = 0;
    this.eye = "shut";
    this.paged = this.rerouting = false; this.burnT = 0;
    this.alive = this.charging = false;
  }
  private pick(w: { slot?: number; by?: number }) {
    const b = this.predictor.body;
    if (!b?.alive || b.lock) return;
    let n = w.slot ?? this.want;
    if (w.by) for (let k = 0; k < WEAPON_IDS.length; k++) { n = (n + w.by + WEAPON_IDS.length) % WEAPON_IDS.length; if (ammoOf(b, n) > 0) break; }
    if (ammoOf(b, n) > 0 && n !== this.want) { this.want = n; this.o.sound.swap(); }
  }

  message(m: FpsSnap) {
    const now = performance.now() / 1000;
    this.snap = m;
    this.interp.add(m, now);
    if (m.D) {
      for (const p of this.view.setPods(m.D)) {
        if (p.up) this.o.sound.pad(p.x, p.z); else this.o.sound.blast(p.x, p.z, false);
        this.view.puff(p.x, p.y, p.z, p.up ? "#ffd43b" : "#ff5a3c", 2.2);
      }
      this.predictor.map = this.view.map;
    }
    this.predictor.reconcile(m);
    const b = this.predictor.body;
    if (b?.alive && !this.alive) {
      // Renasceu: a câmera assume a direção escolhida pelo servidor.
      this.o.controls.look = { yaw: b.yaw, pitch: 0 };
      this.want = 0;
    }
    this.alive = !!b?.alive;
    if (m.S) this.o.hud.setScores(m.S);
    for (const e of m.E ?? []) {
      const own = e[1];
      if (!("id" in own && own.id === this.me) && !("by" in own && own.by === this.me)) this.events.push(e);
      else if (own.k === "shot") {
        // Depois de um engasgo, o tiro pode sair só na conta do servidor: aparece agora, em vez de sumir.
        if (!this.drawn.has(own.n)) { this.drawn.add(own.n); mark("fps:late"); this.event(own); }
      } else if (own.k === "nade") { if (!this.thrown.has(own.n)) { this.thrown.add(own.n); this.event(own); } } else if (own.k !== "dash" && own.k !== "pad" && own.k !== "warp") this.event(own);
    }
  }
  /** Um tick local: lê os controles, prevê e envia. */
  tick() {
    const c = this.o.controls, b = this.predictor.body, s = this.o.sound;
    if (!b) return;
    if (b.lock) this.want = b.lock - 1;
    else if (ammoOf(b, this.want) <= 0) this.want = 0;
    const { tap, ...keys } = c.sampleFps(), fire = this.trigger.pull({ tap, held: keys.fire, charges: WEAPONS[WEAPON_IDS[this.want]].cold > 0 });
    const i = quantizeFps({ seq: ++this.seq, ...keys, fire, yaw: c.look.yaw, pitch: c.look.pitch, weapon: b.lock ? 0 : this.want, view: this.interp.tick(performance.now() / 1000) });
    const acts = this.predictor.push(i);
    this.o.net.inputFps(i);
    if (!acts) return;
    if (acts.warp) { c.look.yaw += acts.warp.turn; this.event({ k: "warp", id: this.me, from: acts.warp.from, to: acts.warp.to, x: b.x, y: b.y, z: b.z }); }
    const world = mapAt(this.view.map, this.predictor.tick);
    if (acts.shot) {
      this.trigger.fired();
      mark("fps:shot");
      const shot = { id: this.me, n: b.shotN, w: b.weapon, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch };
      this.drawn.add(b.shotN);
      this.event({ k: "shot", ...shot });
      this.fresh = true;
      // Mesma conta e mesmo instante que o servidor vai conferir.
      const now = performance.now() / 1000, foes = (this.interp.sample(now)?.players ?? []).filter((t) => t.id !== this.me && t.flags & FF.alive);
      // Com atraso acima do que o servidor compensa, só vale a confirmação dele.
      if (this.o.net.ping < 350) for (const [t, h] of strike(world, shot, b.level, foes)) {
        // Protegido, ou já derrubado por dano que o servidor ainda vai confirmar.
        const row = this.snap?.T.find((r) => r[0] === t.id);
        if (t.flags & FF.prot || (row && decodePlayer(row).hp <= this.guesses.pending(t.id, now))) continue;
        this.guesses.add(t.id, h.d, now);
        this.landed({ k: "hit", id: t.id, by: this.me, ...h, d: Math.round(h.d) });
      }
    }
    if (acts.nade) { this.thrown.add(b.nadeN); this.event({ k: "nade", id: this.me, n: b.nadeN, ...launch(b) }); }
    if (acts.dash) this.event({ k: "dash", id: this.me, x: b.x, y: b.y, z: b.z });
    if (acts.pad) this.event({ k: "pad", id: this.me, x: b.x, y: b.y, z: b.z });
    if (acts.jump) s.jump(b.x, b.z);
    if (b.charge > 0 && !this.charging) { const w = WEAPONS[WEAPON_IDS[b.weapon]]; s.charge(b.warmT > 0 ? w.warm : w.cold); }
    this.charging = b.charge > 0;
  }

  frame(dt: number, live: boolean, fps: number | null) {
    const { controls: c, sound, hud } = this.o, now = performance.now() / 1000, snap = this.snap;
    if (!snap) return;
    // Mirar aproxima a visão e deixa o giro proporcionalmente mais lento.
    this.zoom += ((c.zoom && this.alive ? 1 : 0) - this.zoom) * (1 - Math.exp(-dt * 16));
    this.view.fov = (2 * Math.atan(Math.tan((this.opt.fov * Math.PI) / 360) / Math.max(1.2, innerWidth / innerHeight)) * 180) / Math.PI;
    const slow = this.view.camera.fov / this.view.fov;
    c.sens = 0.00055 * 1.024 ** this.opt.sens * slow;
    this.aid(dt, live);
    c.steer(dt, 1.024 ** (this.opt.sens - 40) * slow);
    if (live) { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.tick(); } } else this.acc = 0;

    const s = this.interp.sample(now);
    if (!s) return;
    this.seen = s.players.map((p) => ({ ...p, color: this.people.get(p.id)?.color ?? "#ffffff" }));
    const at = this.interp.tick(now);
    while (this.events.length && this.events[0][0] <= at) { const [k, e] = this.events.shift()!; if (at - k < TICK_RATE) this.event(e); }

    const b = this.predictor.body, raw = snap.T.find((r) => r[0] === this.me), hp = raw ? decodePlayer(raw).hp : 0;
    const p = b ? this.predictor.view(live ? this.acc / DT : 1, dt) : { x: 0, y: 6, z: 0 };
    const move = b?.alive ? Math.hypot(b.vx, b.vz) : 0;
    this.view.arm.setColor(this.people.get(this.me)?.color ?? "#ffffff");
    this.view.setTick(Math.max(0, this.predictor.tick - 1 + (live ? this.acc / DT : 1)));
    this.view.players(this.seen, this.me, dt);
    this.view.eye(p, c.look, b, { zoom: this.zoom, dead: !b?.alive, move }, dt);
    this.view.update(dt, s.pickups, (x, z) => sound.tick(x, z));
    // Só vale durante a partida: no resultado, o olho fecha.
    const eye = live || snap.r > 0 ? sightAt(this.view.map, snap.k) : "shut";
    if (eye !== this.eye) {
      this.eye = eye;
      if (eye === "soon") hud.announce("Auditoria a caminho", "", 1800);
      if (eye === "open") { hud.announce("Auditoria: todos à vista", "lost", 1800); sound.alarm(); }
    }
    if (this.view.map.portals && live) {
      const soon = routeIn(snap.k) < ROUTES.warn;
      if (soon && !this.rerouting) hud.announce("As rotas vão mudar", "", 1500);
      if (!soon && this.rerouting) { hud.announce("Rotas atualizadas", "go", 1300); sound.swap(); }
      this.rerouting = soon;
    }
    this.view.sight(eye === "open");
    const fire = live || snap.r > 0 ? fireAt(this.view.map, snap.k) : null, burning = !!fire?.hot && !!b?.alive && b.protT <= 0 && inFire(this.view.map, fire, b);
    if (fire && !fire.hot && !this.paged) { hud.announce(`Pager: SEV1 em ${fire.name}`, "lost", 2200); sound.alarm(); }
    this.paged = !!fire;
    this.view.fire = fire;
    if (burning && !this.burnT) { hud.announce("This is fine.", "", 1500); }
    if (burning && (this.burnT -= dt) <= 0) { this.burnT = 0.45; sound.hurt(); }
    if (!burning) this.burnT = 0;
    this.hud.burn(burning);
    // Medido pelos testes: do disparo ao primeiro quadro com o traçado.
    if (this.fresh) { this.fresh = false; mark("fps:tracer"); }
    sound.listener = { x: p.x, z: p.z, yaw: c.look.yaw };
    if (live) sound.intensity = snap.r <= 30 || snap.o ? 2 : 1;
    this.steps(p, b?.alive && b.ground ? move : 0);

    hud.match({ mode: "fps", me: this.me, time: snap.r, overtime: !!snap.o, goal: MODES[this.mode].goal, teamScore: [0, 0], respawn: snap.w, ping: this.o.net.ping, fps, dead: !!b && !b.alive });
    if (b) { const w = WEAPONS[WEAPON_IDS[b.weapon]]; hud.life(this.me, b.level, hp, fpsMaxHp(b.level)); hud.label(w.kind, w.accent); }
    const project = (x: number, y: number, z: number) => this.view.screen(x, y, z);
    this.hud.update({ kills: raw ? this.o.hud.scoreOf(this.me) : 0, body: b, hp, zoom: this.zoom, free: live && c.active && c.free, tags: b?.alive ? this.tags(p) : [], project, dt });
  }
  /** Ajuda do toque: desacelera e puxa a mira perto de alguém e, se a opção estiver ligada, atira sozinha. */
  private aid(dt: number, live: boolean) {
    const c = this.o.controls, b = this.predictor.body;
    c.auto = false;
    if (c.device !== "touch" || !live || !c.active || !b?.alive) { this.locked = 0; return; }
    const w = WEAPONS[WEAPON_IDS[b.weapon]], foes = this.seen.filter((t) => t.id !== this.me && t.flags & FF.alive && !(t.flags & FF.prot));
    const a = assist(mapAt(this.view.map, this.predictor.tick), b, c.look, foes, Math.min(60, w.range));
    c.sens *= a.slow;
    // O puxão só acompanha quem está jogando com os dedos na tela.
    if (c.touch.busy) { c.look.yaw += a.yaw * dt; c.look.pitch += a.pitch * dt; }
    this.locked = a.on ? this.locked + dt : 0;
    // Um décimo de segundo de reação, para não acertar quem só cruza a mira.
    c.auto = this.opt.auto && this.locked > 0.1;
  }
  private locked = 0;
  /** Nomes só de quem está à vista: o HUD não pode denunciar ninguém atrás da parede. */
  private tags(p: { x: number; y: number; z: number }): Tag[] {
    return this.seen.flatMap((t) => {
      if (t.id === this.me || !(t.flags & FF.alive) || Math.hypot(t.x - p.x, t.z - p.z) > 45) return [];
      const q = this.view.screen(t.x, t.y + 2.15, t.z);
      return q.ok && sees(this.view.map, p, t) ? [{ id: t.id, name: this.people.get(t.id)?.name ?? "", version: this.o.hud.versionOf(t.id, t.level), hp: t.hp, level: t.level, x: q.x, y: q.y }] : [];
    });
  }
  private steps(p: { x: number; z: number }, own: number) {
    for (const t of this.seen) {
      const me = t.id === this.me, x = me ? p.x : t.x, z = me ? p.z : t.z, w = this.walked.get(t.id) ?? { x, z, d: 0 }, d = Math.hypot(x - w.x, z - w.z);
      this.walked.set(t.id, w);
      w.x = x; w.z = z;
      if (d > 2 || (me ? own < 1 : !(t.flags & FF.ground && t.flags & FF.alive))) continue;
      w.d += d;
      if (w.d > 2.7) { w.d = 0; this.o.sound.footstep(x, z, me); }
    }
  }

  /** Mostra um acerto do próprio jogador. */
  private landed(e: Extract<FpsEvent, { k: "hit" }>) {
    if (e.head) this.o.sound.head(); else this.o.sound.marker();
    this.view.hit(e, this.people.get(e.id)?.color ?? "#ffffff", this.me);
    this.hud.hit(e.head);
    this.hud.damage(e.x, e.y, e.z, e.d, e.head);
    mark("fps:hit");
  }
  private event(e: FpsEvent) {
    const { sound: s, hud } = this.o, me = this.me, v = this.view, color = (id: number) => this.people.get(id)?.color ?? "#ffffff";
    const where = (id: number) => (id === me && this.predictor.body) || this.seen.find((t) => t.id === id) || { x: 0, y: 0, z: 0 };
    switch (e.k) {
      case "shot": { s.gun(WEAPON_IDS[e.w], e.x, e.z); const at = v.shot(e, me, this.seen); if (at) s.blast(at.x, at.z, false); break; }
      case "hit":
        if (e.id === me) {
          v.hit(e, color(e.id), me);
          s.hurt();
          const f = where(e.by), b = where(me);
          hud.damage(Math.atan2(f.z - b.z, f.x - b.x) - this.o.controls.look.yaw - Math.PI / 2 - Math.PI);
        } else if (e.by !== me) v.hit(e, color(e.id), me);
        else if (!this.guesses.confirm(e.id, performance.now() / 1000)) this.landed(e);
        break;
      case "kill":
        s.boom(e.x, e.z);
        if (e.id !== me) v.wreck(e.x, e.y, e.z, color(e.id));
        if (hud.kill(e, me, e.w === -3 ? "fire" : e.w === -2 ? "fall" : e.w < 0 ? "fork" : WEAPON_IDS[e.w], this.view.map.id)) s.levelUp();
        if (e.by === me && e.id !== me) { s.frag(); this.hud.hit(e.head, true); }
        break;
      case "nade": s.toss(e.x, e.z); v.nade(e); break;
      case "boom": s.blast(e.x, e.z, true); v.boom(e); break;
      case "dash": s.dash(e.x, e.z); if (e.id !== me) v.puff(e.x, e.y, e.z, color(e.id)); break;
      case "pad": s.pad(e.x, e.z); v.puff(e.x, e.y, e.z, "#7dff8a", 2.2); break;
      case "warp": s.warp(e.x, e.z); if (e.id !== me) v.puff(e.x, e.y, e.z, this.view.map.portals?.[e.to]?.color ?? "#ffffff", 1.4); break;
      case "pickup": {
        const o = this.view.map.pickups[e.i];
        s.pickup(o.x, o.z);
        // Quem está com a arma básica já sai usando a que pegou.
        if (e.id === me && o.kind !== "health" && this.want === 0) this.want = WEAPON_IDS.indexOf(o.kind);
        break;
      }
      case "level": if (e.id === me) { s.levelUp(); hud.levelUp("Robô", e.level, FPS_PERKS[e.level]); } break;
      case "gun": {
        const w = WEAPONS[WEAPON_IDS[e.w]], last = w.id === LADDER.at(-1);
        if (e.id === me) { s.levelUp(); hud.announce(last ? `Última arma: ${w.name}` : w.name, "go", 1300); }
        else if (last) hud.announce(`${this.people.get(e.id)?.name ?? "Rival"} chegou à última arma`, "", 1600);
        break;
      }
      case "spawn": if (e.id === me) s.spawn(); else { const p = where(e.id); v.puff(p.x, p.y, p.z, color(e.id)); } break;
      case "node": hud.announce(`node-${e.i + 1} ${e.ready ? "Ready" : "NotReady"}`, e.ready ? "" : "lost", 1600); if (!e.ready) s.alarm(); break;
      case "overtime": hud.announce("Prorrogação", "go", 1800); s.alarm(); break;
    }
  }
}
