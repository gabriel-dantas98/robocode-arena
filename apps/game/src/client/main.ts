import "@fontsource/oxanium/latin-400.css";
import "@fontsource/oxanium/latin-600.css";
import "@fontsource/oxanium/latin-800.css";
import "./style.css";
import { Bot } from "../shared/bots";
import { BOT_NAMES, CLASS_IDS, COLORS, DT, MAP_IDS, MODES, maxHp, perkOf, CLASSES, TICK_RATE, isFps, type BotLevel, type ModeId } from "../shared/content";
import { decodeTank, FLAG, flagsOf, quantize, type EndMsg, type ErrCode, type Profile, type PublicMember, type RoomMsg, type ServerMsg, type SnapMsg } from "../shared/protocol";
import { addTank, createState, step, type Input, type SimEvent, type State } from "../shared/sim";
import { Sound } from "./audio";
import { FpsGame } from "./fps/game";
import { Controls } from "./input";
import { Net, type Lost } from "./net";
import { Interpolator, Predictor } from "./predict";
import { ArenaView, hide, type ViewState, type ViewTank } from "./render/arena";
import { Engine } from "./render/engine";
import { Home } from "./render/home";
import { Stage } from "./render/stage";
import { loadOptions, loadProfile, saveOptions, saveProfile } from "./store";
import { Nav } from "./ui/dom";
import { Hud } from "./ui/hud";
import * as ui from "./ui/screens";

type Screen = "title" | "menu" | "garage" | "join" | "train" | "options" | "room" | "game" | "result" | "message";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

class App {
  private engine = new Engine($<HTMLCanvasElement>("view"));
  private arena = new ArenaView();
  private home = new Home();
  private stage = new Stage();
  private sound = new Sound();
  private controls = new Controls($("view"), $("pad"));
  private uiRoot = $("ui");
  private nav = new Nav(this.uiRoot);
  private hud = new Hud($("hud"));
  private opt = loadOptions();
  private me = loadProfile();
  private predictor = new Predictor();
  private interp = new Interpolator();
  private screen: Screen = "title";
  private onBack: (() => void) | null = null;
  private room: RoomMsg | null = null;
  private people = new Map<number, PublicMember>();
  private id = 0;
  private seq = 0;
  private acc = 0;
  private last = performance.now();
  private snap: SnapMsg | null = null;
  private events: [number, SimEvent][] = [];
  private end: EndMsg | null = null;
  private paused = false;
  /** O super já estava carregado no quadro anterior. */
  private charged = false;
  /** Último disparo próprio que já apareceu na tela. */
  private drawn = 0;
  private live = false;
  /** Rivais do último quadro, para o tiro sem mira do toque. */
  private foes: ViewTank[] = [];
  private level: BotLevel = "mid";
  private trainMode: ModeId = "ffa";
  /** Criado na primeira partida em primeira pessoa. */
  private fpsGame: FpsGame | null = null;
  private get firstPerson() { return isFps(this.room?.mode); }
  private demo = this.newDemo();
  private demoFocus = { id: 1, until: 0 };
  private frames = 0;
  private fps = 0;
  private fpsAt = 0;

  private net = new Net({
    message: (m) => this.message(m),
    reconnecting: () => { this.live = false; this.controls.active = false; this.show("message", ui.waiting("A conexão caiu. Tentando voltar para a partida.", () => this.leave())); },
    lost: (why) => this.lost(why),
  });

  start() {
    this.applyOptions();
    this.nav.onMove = () => this.sound.move();
    this.nav.onBack = () => this.back();
    this.uiRoot.addEventListener("click", (e) => { if ((e.target as Element).closest("button, a")) this.sound.click(); });
    this.uiRoot.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse" && (e.target as Element).closest(".item, .mode")) this.sound.move(); });
    this.controls.onPause = () => this.back();
    this.controls.onScore = (on) => this.hud.showBoard(on && this.screen === "game");
    this.controls.nearest = () => {
      const b = this.predictor.body, foes = this.foes.filter((t) => !t.hidden);
      if (!b || !foes.length) return null;
      const t = foes.reduce((n, f) => (Math.hypot(f.x - b.x, f.z - b.z) < Math.hypot(n.x - b.x, n.z - b.z) ? f : n));
      return { a: Math.atan2(t.z - b.z, t.x - b.x), d: Math.hypot(t.x - b.x, t.z - b.z) };
    };
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) { this.last = performance.now(); this.acc = 0; return; }
      // Sem quadros em segundo plano: avisa que o jogador soltou os controles.
      this.controls.release();
      if (this.live) for (let k = 0; k < 2; k++) { if (this.firstPerson) this.fpsGame?.tick(); else this.tick(); }
    });
    const go = () => { if (this.screen === "title") this.enter(); };
    window.addEventListener("keydown", (e) => {
      if (["Tab", "Shift", "Control", "Alt", "Meta", "F5", "F11", "F12"].includes(e.key) || this.screen !== "title") return;
      // Sem isto, a mesma tecla também acionaria o botão que acaba de receber foco.
      e.preventDefault();
      go();
    });
    this.home.dress(this.me);
    this.show("title", ui.title(go, this.controls.device === "touch"));
    requestAnimationFrame((t) => this.frame(t));
  }

  // ───────────── telas ─────────────

  private show(screen: Screen, node: HTMLElement | null, back: (() => void) | null = null) {
    const same = this.screen === screen, key = (document.activeElement as HTMLElement | null)?.getAttribute("k");
    this.screen = screen;
    this.onBack = back;
    document.body.dataset.screen = screen;
    this.uiRoot.replaceChildren(...(node ? [node] : []));
    const game = screen === "game";
    this.nav.enabled = !!node;
    this.controls.fps = this.controls.touch.fps = this.firstPerson;
    this.controls.active = game && !node;
    if (!this.controls.active) this.controls.unlock();
    $("hud").hidden = !game;
    document.body.classList.toggle("playing", game && !node);
    if (!node) { (document.activeElement as HTMLElement | null)?.blur(); return; }
    const again = same && key ? [...node.querySelectorAll<HTMLElement>("[k]")].find((e) => e.getAttribute("k") === key) : null;
    if (again) again.focus({ preventScroll: true });
    else if (screen !== "title") this.nav.focusFirst();
  }
  private back() {
    if (this.screen === "game" && !this.paused) this.pause();
    else this.onBack?.();
  }
  private enter() {
    this.sound.unlock();
    this.sound.click();
    if (this.controls.device === "touch") void this.fullscreen(true).catch(() => { /* o iPhone não permite: segue na página */ });
    const m = location.pathname.match(/^\/g\/([^/]+)/);
    if (!m) return this.menu();
    const code = m[1].toUpperCase();
    const token = Net.saved(code);
    this.withProfile(() => this.connect({ do: "join", code }, token));
  }
  /** Tela cheia e deitada, onde o navegador deixa. */
  private async fullscreen(on: boolean) {
    if (!on) return document.exitFullscreen();
    await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
    await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> } | undefined)?.lock?.("landscape").catch(() => { /* só no celular */ });
  }
  private menu() {
    this.paused = false;
    this.sound.intensity = 0;
    if (location.pathname !== "/") history.replaceState(null, "", "/");
    const home = () => this.menu();
    this.home.dress(this.me);
    this.show("menu", ui.menu({
      quick: () => this.withProfile(() => this.connect({ do: "quick" })),
      fps: () => this.withProfile(() => this.connect({ do: "quick", mode: "fps" })),
      guns: () => this.withProfile(() => this.connect({ do: "quick", mode: "gungame" })),
      create: () => this.withProfile(() => this.connect({ do: "create" })),
      join: () => this.show("join", ui.join({ go: (code) => this.withProfile(() => this.connect({ do: "join", code }, Net.saved(code))), back: home }), home),
      train: () => this.train(),
      garage: () => this.garage(home, "Salvar", home),
      options: () => this.options(home),
      look: (m) => { this.home.squad = m; },
    }, this.me));
  }
  private train() {
    const home = () => this.menu();
    this.show("train", ui.train(this.level, this.trainMode, this.controls.device === "touch", {
      mode: (m) => { this.trainMode = m; this.train(); },
      set: (l) => { this.level = l; this.train(); },
      go: () => this.withProfile(() => this.connect({ do: "train", level: this.level, mode: this.trainMode })),
      back: home,
    }), home);
  }
  /** Exige nick antes de entrar em uma partida. */
  private withProfile(next: () => void) {
    if (this.me.name) next();
    else this.garage(next, "Jogar", () => this.menu());
  }
  private garage(done: () => void, action: string, back: () => void) {
    this.show("garage", ui.garage(this.me, {
      action, back,
      done: (p) => { this.me = p; saveProfile(p); done(); },
      preview: (p) => this.stage.show([p], false),
    }), back);
  }
  private options(back: () => void) {
    const screen: Screen = this.screen === "game" ? "game" : "options";
    const draw = () => this.show(screen, ui.options(this.opt, {
      back, fullscreen: document.fullscreenEnabled ? () => void this.fullscreen(!document.fullscreenElement).catch(() => this.toast("O navegador não permitiu tela cheia.")) : null,
      touch: this.controls.device === "touch",
      set: (p) => {
        this.opt = { ...this.opt, ...p };
        saveOptions(this.opt);
        this.applyOptions("quality" in p);
        if (!["master", "music", "sfx", "sens", "fov"].some((k) => k in p)) draw();
      },
    }), back);
    draw();
  }
  private applyOptions(quality = true) {
    const o = this.opt;
    this.sound.volumes({ master: o.master / 100, music: o.music / 100, sfx: o.sfx / 100 });
    this.arena.shakeScale = o.shake ? 1 : 0;
    this.arena.flashScale = o.calm ? 0.15 : 1;
    this.fpsGame?.options(o);
    document.body.classList.toggle("calm", o.calm);
    if (quality) { this.engine.setQuality(o.quality); this.arena.setQuality(o.quality); this.home.setQuality(o.quality); this.fpsGame?.view.setQuality(o.quality); }
  }
  private pause() {
    this.paused = true;
    const resume = () => { this.paused = false; this.show("game", null); this.controls.lock(); };
    const open = () => this.show("game", ui.pause(this.firstPerson ? null : this.me.cls, {
      resume, leave: () => this.leave(),
      options: () => this.options(open),
      abort: this.room?.owner === this.id ? () => { resume(); this.net.send({ t: "abort" }); } : null,
      swap: (cls) => { this.me = { ...this.me, cls }; saveProfile(this.me); this.net.send({ t: "me", me: this.me }); open(); },
    }), resume);
    this.controls.release();
    open();
  }
  private roomScreen() {
    const r = this.room!;
    this.sound.intensity = 0;
    this.show("room", ui.room(r, this.id, {
      start: () => this.net.send({ t: "start" }),
      ready: (on) => this.net.send({ t: "ready", on }),
      team: (team) => this.net.send({ t: "team", team }),
      cfg: (cfg) => this.net.send({ t: "cfg", cfg }),
      garage: () => { const back = () => this.roomScreen(); this.garage(() => { this.net.send({ t: "me", me: this.me }); back(); }, "Salvar", back); },
      leave: () => this.leave(),
      copy: (link) => void this.copy(link),
    }));
  }
  private async copy(link: string) {
    try { await navigator.clipboard.writeText(link); this.toast("Link copiado."); } catch {
      // A área de transferência exige HTTPS; em HTTP na rede interna, mostra o link para copiar à mão.
      window.prompt("Copie o link da sala:", link);
    }
  }
  private toast(text: string) {
    const t = $("toast");
    t.textContent = text;
    t.classList.add("on");
    setTimeout(() => t.classList.remove("on"), 2600);
  }

  // ───────────── rede ─────────────

  private connect(hello: Parameters<Net["connect"]>[0], token = "") {
    this.room = null;
    this.end = null;
    this.show("message", ui.waiting("Entrando na sala", () => this.leave()));
    this.net.connect(hello, this.me, token);
  }
  private leave() {
    this.net.leave();
    this.exitGame();
    this.menu();
  }
  private exitGame() {
    this.live = this.paused = false;
    this.room = null;
    this.end = null;
    this.snap = null;
    this.arena.clear();
    this.demo = this.newDemo();
  }
  private fail(head: string, text: string, quick = false) {
    this.exitGame();
    this.menu();
    const home = () => this.menu();
    this.show("message", ui.message(head, text, [
      ...(quick ? [{ label: "Jogo rápido", go: () => this.withProfile(() => this.connect({ do: "quick" })) }] : []), { label: "Ir para o menu", go: home },
    ]), home);
  }
  private lost(why: Lost) {
    const m: Record<Lost, [string, string]> = {
      network: ["Conexão perdida", "Não foi possível voltar para a partida. Verifique sua rede e tente de novo."],
      restart: ["Servidor reiniciado", "A partida terminou porque o servidor foi reiniciado."],
      gone: ["A partida terminou", "A sala não existe mais ou sua vaga foi ocupada."],
      error: ["A sala foi encerrada", "Um erro no servidor fechou esta sala. As outras continuam no ar."],
      replaced: ["Aberto em outra aba", "Você entrou nesta mesma partida em outra aba ou janela."],
      abuse: ["Conexão encerrada", "O servidor recebeu mensagens inválidas deste navegador. Recarregue a página."],
      refused: ["Servidor indisponível", "O servidor não respondeu ou está cheio. Tente novamente em instantes."],
    };
    this.fail(...m[why]);
  }
  private error(code: ErrCode) {
    this.net.leave();
    const m: Record<ErrCode, [string, string, boolean]> = {
      full: ["Sala cheia", "Todas as vagas desta sala estão ocupadas.", true],
      notfound: ["Sala não encontrada", "O código está errado ou a sala já fechou.", true],
      limit: ["Servidor cheio", "O limite de salas foi atingido. Entre em uma sala existente ou tente mais tarde.", false],
      version: ["Versão antiga", "O jogo foi atualizado. Recarregue a página para continuar.", false],
      bad: ["Não foi possível entrar", "O servidor recusou o pedido.", false],
    };
    this.fail(...m[code]);
  }

  private message(m: ServerMsg) {
    switch (m.t) {
      case "welcome":
        this.id = m.id;
        this.seq = 0;
        this.fpsGame?.welcome();
        this.predictor.reset();
        this.interp.reset();
        this.events = [];
        history.replaceState(null, "", `/g/${m.code}`);
        break;
      case "err": this.error(m.code); break;
      case "room": this.onRoom(m); break;
      case "count":
        if (m.left > 0) this.hud.announce(String(m.left), "count", 950);
        else this.hud.announce("Deploy!", "go", 900);
        this.sound.count(m.left === 0);
        break;
      case "s":
        this.snap = m;
        this.interp.add(m, performance.now() / 1000);
        this.predictor.others = m.T.filter((t) => t[0] !== this.id && t[9] & FLAG.alive && !(t[9] & FLAG.leap)).map(decodeTank);
        this.predictor.reconcile(m, performance.now() / 1000);
        if (m.S) this.hud.setScores(m.S);
        for (const e of m.E ?? []) {
          if (!urgent(e[1], this.id)) this.events.push(e);
          else if (!PREDICTED.has(e[1].k)) this.event(e[1]);
        }
        break;
      case "f": this.fps1().message(m); break;
      case "end": this.onEnd(m); break;
    }
  }
  private onRoom(r: RoomMsg) {
    this.room = r;
    this.people = new Map(r.members.map((m) => [m.id, m]));
    this.hud.setPeople(this.people, r.mode);
    if (this.fpsGame) this.fpsGame.people = this.people;
    this.live = r.phase === "match";
    const inGame = this.screen === "game";
    if (r.phase === "countdown" || (r.phase === "match" && !this.end)) { if (!inGame || (this.end && r.phase === "countdown")) this.enterGame(); }
    else if (r.phase === "lobby" && inGame && !this.end) this.roomScreen(); // o dono encerrou
    else if (!inGame && this.screen !== "result" && this.screen !== "garage") this.roomScreen();
  }
  private enterGame() {
    this.end = null;
    this.paused = false;
    this.arena.clear();
    this.arena.setMap(this.room!.arena);
    this.predictor.setMap(this.room!.arena);
    this.charged = false;
    this.drawn = 0;
    this.hud.reset();
    this.hud.setPeople(this.people, this.room!.mode);
    this.interp.reset();
    this.events = [];
    this.sound.intensity = 1;
    this.show("game", null);
    if (this.firstPerson) this.fps1().enter();
  }
  private fps1(): FpsGame {
    if (!this.fpsGame) {
      this.fpsGame = new FpsGame({ controls: this.controls, net: this.net, sound: this.sound, hud: this.hud });
      this.fpsGame.view.setQuality(this.opt.quality);
      this.fpsGame.options(this.opt);
    }
    this.fpsGame.me = this.id;
    this.fpsGame.mode = this.room?.mode === "gungame" ? "gungame" : "fps";
    if (this.room) this.fpsGame.map = this.room.stage;
    this.fpsGame.people = this.people;
    return this.fpsGame;
  }
  private onEnd(m: EndMsg) {
    this.end = m;
    this.live = false;
    const o = ui.outcome(m, this.id);
    this.hud.announce(o.text, o.won ? "won" : "lost", 3000);
    this.sound.end(!!o.won);
    this.sound.intensity = 0;
    setTimeout(() => { if (this.end === m && this.screen === "game") this.results(m); }, 2600);
  }
  private results(m: EndMsg) {
    const color = (r: EndMsg["rows"][number]) => r.color;
    const top = m.mode === "teams" && m.winner >= 0 ? m.rows.filter((r) => r.team === m.winner) : m.rows;
    this.stage.show(top.slice(0, 3).map((r) => ({ cls: r.cls, color: color(r), level: r.level, name: r.name, robot: isFps(m.mode) })), true);
    const go = () => { this.end = null; if (this.room?.phase === "match") this.enterGame(); else this.roomScreen(); };
    this.show("result", ui.result(m, this.id, { room: go, leave: () => this.leave() }), go);
  }

  // ───────────── quadro ─────────────

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.frames++;
    if (now - this.fpsAt > 500) { if (this.controls.device === "touch" && this.screen === "game" && !document.hidden) this.engine.adapt((this.frames * 1000) / (now - this.fpsAt)); this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt)); this.frames = 0; this.fpsAt = now; }
    const pad = this.controls.poll();
    if (pad && this.screen === "title" && pad.pressed.size) this.enter();
    else if (pad && this.nav.enabled) this.nav.pad(pad, now);
    if (pad?.pressed.has(9)) this.back();

    if (this.screen === "game" && this.firstPerson && this.fpsGame) {
      this.fpsGame.frame(dt, this.live, this.opt.stats ? this.fps : null);
      this.engine.render(this.fpsGame.view);
      return;
    }
    if (this.screen === "game" && this.snap) this.gameFrame(dt);
    else if (this.screen === "garage" || this.screen === "result") { this.stage.update(dt); this.engine.render(this.stage); return; }
    else if (this.screen !== "room") {
      if (this.screen === "title") this.home.squad = "all";
      this.home.update(dt, this.opt.calm);
      this.engine.render(this.home);
      return;
    } else this.demoFrame(dt);
    this.engine.render(this.arena);
  }

  private aim() {
    const b = this.predictor.body!, p = this.arena.ground(this.controls.mouse.x, this.controls.mouse.y);
    return { a: Math.atan2(p.z - b.z, p.x - b.x), d: Math.hypot(p.x - b.x, p.z - b.z) };
  }
  /** Um tick local: lê os controles, prevê e envia. */
  private tick() {
    const b = this.predictor.body;
    if (!b) return;
    const i = quantize({ seq: ++this.seq, ...this.controls.sample(() => this.aim()) });
    const acts = this.predictor.push(i, performance.now() / 1000);
    this.net.input(i);
    if (!acts) return;
    if (acts.shot) {
      mark("arena:shot");
      this.event({ k: "shot", id: this.id, x: b.x, z: b.z, a: b.turret });
      const team = this.room!.mode === "teams" ? (this.people.get(this.id)?.team ?? 0) : -1;
      for (const e of this.predictor.shots.fire(this.predictor.world, b, { id: this.id, team }, i.dist, this.predictor.lag)) this.event(e);
    }
    if (acts.dash) this.event({ k: "dash", id: this.id, x: b.x, z: b.z });
    if (acts.super) this.event({ k: "super", id: this.id, x: b.x, z: b.z });
  }

  private gameFrame(dt: number) {
    const now = performance.now() / 1000, snap = this.snap!;
    if (this.live) {
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) { this.acc -= DT; this.tick(); }
    } else this.acc = 0;

    const s = this.interp.sample(now);
    if (!s) return;
    const at = this.interp.renderTick(now);
    // Volta de aba em segundo plano: eventos velhos não viram uma explosão coletiva.
    while (this.events.length && this.events[0][0] <= at) { const [k, e] = this.events.shift()!; if (at - k < TICK_RATE && !this.predictor.shots.echo(e)) this.event(e); }

    const body = this.predictor.body;
    const teams = this.room!.mode === "teams";
    const tanks: ViewTank[] = s.tanks.map((t) => {
      const p = this.people.get(t.id);
      return { ...t, name: p?.name ?? "", color: p?.color ?? "#ffffff", team: teams ? (p?.team ?? 0) : -1 };
    });
    const mine = tanks.find((t) => t.id === this.id), raw = snap.T.find((t) => t[0] === this.id);
    let fx = 0, fz = 0, ax = 0, az = 0;
    let cursor = { x: ((this.controls.mouse.x + 1) / 2) * innerWidth, y: ((1 - this.controls.mouse.y) / 2) * innerHeight };
    if (mine && body && raw) {
      const real = decodeTank(raw), p = this.predictor.view(this.live ? this.acc / DT : 1, dt);
      Object.assign(mine, real, { x: p.x, z: p.z, vx: body.vx, vz: body.vz, body: body.body, turret: body.turret });
      fx = p.x; fz = p.z;
      if (body.alive) {
        const pad = this.controls.device !== "keys";
        const a = pad ? { a: body.turret, d: 9 } : this.aim();
        if (!this.live) mine.turret = a.a;
        ax = Math.cos(a.a) * a.d; az = Math.sin(a.a) * a.d;
        if (pad && (this.controls.device === "pad" || this.controls.touch.aim.on)) cursor = this.arena.screen(fx + ax, 0.8, fz + az);
      }
    }
    const { shots, world } = this.predictor;
    const foes = tanks.filter((t) => t.id !== this.id && t.flags & FLAG.alive && !(t.flags & FLAG.leap) && !(teams && t.team === this.people.get(this.id)?.team));
    this.foes = foes;
    for (const e of shots.update(dt, world, foes)) this.event(e);
    const bullets = shots.merge(s.bullets, this.id);
    // Medido pelos testes: do disparo ao primeiro quadro com o projétil.
    for (const b of bullets) if (b.owner === this.id && b.tag >> 4 > this.drawn) { this.drawn = b.tag >> 4; mark("arena:bullet"); }
    const view: ViewState = { mode: this.room!.mode, me: this.id, tanks, bullets, zones: shots.mergeBlocks(s.zones, this.id), pods: s.pods, crates: s.crates, pickups: s.pickups };
    hide(this.arena.mapId, tanks, this.id);
    if (body) {
      if (body.charge >= 1 && !this.charged) this.sound.charged();
      this.charged = body.charge >= 1;
    }
    this.sound.listener = { x: fx, z: fz };
    if (this.live) this.sound.intensity = snap.r <= 30 || snap.o ? 2 : 1;
    this.arena.follow(fx, fz, ax, az, dt);
    this.arena.update(view, dt);
    this.hud.update({
      mode: view.mode, map: this.arena.mapId, me: this.id, time: snap.r, overtime: !!snap.o, teamScore: snap.g, goal: MODES[view.mode].goal,
      tanks, body, hp: raw?.[7] ?? 0, shield: raw?.[8] ?? 0, respawn: snap.w, pickups: s.pickups,
      ping: this.net.ping, fps: this.opt.stats ? this.fps : null, pad: this.controls.device === "pad",
      cursor, project: (x, y, z) => this.arena.screen(x, y, z),
    });
  }

  private event(e: SimEvent) {
    const a = this.arena, s = this.sound, me = this.id;
    a.event(e, me);
    const tank = (id: number) => { const r = this.snap?.T.find((t) => t[0] === id); return r && decodeTank(r); };
    const type = (id: number) => tank(id)?.cls ?? "go";
    const where = (id: number): [number, number] => {
      if (id === me && this.predictor.body) return [this.predictor.body.x, this.predictor.body.z];
      const t = tank(id);
      return t ? [t.x, t.z] : [0, 0];
    };
    switch (e.k) {
      case "shot": s.shot(type(e.id), e.x, e.z); break;
      case "bounce": s.bounce(e.x, e.z); break;
      case "puff": s.puff(e.x, e.z); break;
      case "hit":
        if (e.id === me) { s.hurt(); this.hud.damage(e.a); } else s.hit(e.x, e.z);
        if (e.by === me && e.id !== me) { s.marker(); this.hud.hitMarker(); }
        break;
      case "kill":
        s.boom(e.x, e.z);
        this.hud.kill(e, me);
        if (e.by === me && e.id !== me) s.frag();
        break;
      case "dash": s.dash(e.x, e.z); break;
      case "super": s.super(type(e.id), e.x, e.z); break;
      case "blast": s.blast(e.x, e.z, e.r > 3.2); break;
      case "own": s.own(e.x, e.z); break;
      case "pod": s.pod(e.x, e.z, e.up); break;
      case "level": if (e.id === me) { s.levelUp(); this.hud.levelUp(CLASSES[type(me)].name, e.level, perkOf(type(me), e.level)); } break;
      case "pickup": s.pickup(...where(e.id)); break;
      case "crate": { const c = this.predictor.world.map.crates[e.i]; s.crate(c.x, c.z); break; }
      case "spawn": if (e.id === me) s.spawn(); break;
      case "overtime": this.hud.announce("Prorrogação", "go", 1800); s.alarm(); break;
    }
  }

  // ───────────── demonstração ao fundo do menu ─────────────

  private newDemo(): { s: State; bots: Map<number, Bot>; info: Map<number, { name: string; color: string }>; acc: number } {
    const seed = (Math.random() * 1e9) | 0, map = MAP_IDS[seed % MAP_IDS.length], s = createState({ mode: "ffa", seed, map, duration: 1e6, goal: 1e6 });
    this.arena.setMap(map);
    const bots = new Map<number, Bot>(), info = new Map<number, { name: string; color: string }>();
    for (let i = 1; i <= CLASS_IDS.length; i++) {
      addTank(s, { id: i, cls: CLASS_IDS[i % CLASS_IDS.length] });
      bots.set(i, new Bot("mid", seed + i));
      info.set(i, { name: BOT_NAMES[i], color: COLORS[(seed + i * 3) % COLORS.length] });
    }
    s.events = [];
    return { s, bots, info, acc: 0 };
  }
  private demoFrame(dt: number) {
    const d = this.demo;
    d.acc = Math.min(d.acc + dt, 0.05);
    while (d.acc >= DT) {
      d.acc -= DT;
      const inputs = new Map<number, Input>();
      for (const t of d.s.tanks) inputs.set(t.id, d.bots.get(t.id)!.think(d.s, t));
      step(d.s, inputs);
      for (const e of d.s.events) this.arena.event(e, 0);
      d.s.events = [];
    }
    const now = performance.now();
    let hero = d.s.tanks.find((t) => t.id === this.demoFocus.id && t.alive);
    if (!hero || now > this.demoFocus.until) {
      hero = d.s.tanks.filter((t) => t.alive).sort((a, b) => b.streak - a.streak)[0] ?? d.s.tanks[0];
      this.demoFocus = { id: hero.id, until: now + 9000 };
    }
    this.arena.orbit(hero.x, hero.z, dt);
    this.arena.update({
      mode: "ffa", me: 0,
      tanks: d.s.tanks.map((t) => ({
        ...t, ...d.info.get(t.id)!, hp: t.alive ? t.hp : maxHp(t),
        flags: flagsOf(t) | FLAG.reveal,
      })),
      bullets: d.s.bullets, zones: d.s.zones.map((z) => ({ ...z, f: z.t / z.max })), pods: d.s.pods, crates: d.s.crates.map((c) => +(c.hp > 0)).join(""), pickups: d.s.pickups.map((p) => +(p <= 0)).join(""),
    }, dt);
  }
}

/** O cliente já mostrou estes ao prever a própria ação. */
const PREDICTED = new Set<SimEvent["k"]>(["shot", "dash", "super"]);
const mark = (name: string) => { performance.clearMarks(name); performance.mark(name); };
/** Eventos do próprio jogador não esperam o atraso da interpolação. */
function urgent(e: SimEvent, me: number): boolean {
  return ("id" in e && e.id === me) || (e.k === "hit" && e.by === me);
}

if (!document.createElement("canvas").getContext("webgl2")) {
  $("ui").append(ui.message("Este navegador não roda o jogo", "O jogo precisa de WebGL 2. Atualize o navegador ou ative a aceleração de hardware nas configurações.", [{ label: "Tentar de novo", go: () => location.reload() }]));
} else {
  // As fontes entram nas texturas do chão, então espera por elas (sem travar se falharem).
  void Promise.race([document.fonts.load("800 40px Oxanium"), new Promise((r) => setTimeout(r, 1500))]).finally(() => new App().start());
}
