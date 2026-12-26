/** Teclado, mouse, controle e toque reunidos em um único estado. */
import { WEAPON_IDS } from "../shared/fps/content";
import { SHOOT, Touch, hasTouch } from "./touch";

const MELEE = WEAPON_IDS.indexOf("terraform");
export type Pad = { mx: number; mz: number; ax: number; az: number; pressed: Set<number>; down: Set<number> };
const DEAD = 0.2;
const axis = (v = 0) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class Controls {
  private kind: "keys" | "pad" | "touch" = "keys";
  get device() { return this.kind; }
  set device(v) {
    if (this.kind === v) return;
    if (this.kind === "touch") this.touch.release();
    this.kind = v;
    document.body.dataset.device = v;
  }
  readonly touch: Touch;
  /** Tiro automático: no toque, atira quando a mira passa sobre alguém. */
  auto = false;
  /** Nos tanques, direção do alvo mais próximo à vista. */
  nearest: () => { a: number; d: number } | null = () => null;
  /** Posição do mouse em coordenadas de tela, de -1 a 1. */
  mouse = { x: 0, y: 0 };
  /** Só captura ações quando a partida está em foco. */
  active = false;
  onPause = () => {};
  onScore = (_on: boolean) => {};
  private keys = new Set<string>();
  private buttons = new Set<number>();
  private padAim = { a: 0, d: 8 };
  private held = new Set<number>();
  private pad: Pad | null = null;
  /** Toques rápidos não podem se perder entre dois ticks. */
  private taps = { dash: false, ability: false, fire: false, nade: false };

  /** Modo em primeira pessoa: o mouse gira a câmera em vez de apontar no chão. */
  fps = false;
  look = { yaw: 0, pitch: 0 };
  /** Radianos por pixel. */
  sens = 0.0022;
  onWeapon = (_w: { slot?: number; by?: number }) => {};
  private locked = false;
  /** Pedido ou início da captura: nesse instante o navegador manda um salto falso, que é ignorado. */
  private lockedAt = 0;
  private jump = false;

  /** Captura o mouse. O navegador só aceita logo depois de um clique ou tecla. */
  lock() {
    if (!this.fps || this.device === "touch" || document.pointerLockElement === this.target) return;
    this.lockedAt = performance.now();
    try { void Promise.resolve(this.target.requestPointerLock()).catch(() => {}); } catch { /* sem suporte: o mouse segue funcionando solto */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  get free() { return this.fps && this.device === "keys" && !this.locked; }
  private turn(dx: number, dy: number) {
    this.look.yaw = Math.atan2(Math.sin(this.look.yaw + dx), Math.cos(this.look.yaw + dx));
    this.look.pitch = Math.max(-1.5, Math.min(1.5, this.look.pitch - dy));
  }

  constructor(private readonly target: HTMLElement, pad: HTMLElement) {
    this.touch = new Touch(pad, {
      enabled: () => this.active,
      used: () => { this.device = "touch"; },
      look: (dx, dy) => { const k = this.sens * 3.2; this.turn(dx * k, dy * k); },
      tap: () => { this.taps.fire = true; },
      act: (a) => {
        if (a === "pause") this.onPause();
        else if (a === "board") { this.board = !this.board; this.onScore(this.board); }
        else if (a === "swap") this.onWeapon({ by: 1 });
        else if (a === "jump") this.jump = true;
        else if (a === "dash" || a === "nade") this.taps[a] = true;
        else if (a === "super") this.taps.ability = true;
        else if (a === "fire") this.taps.fire = true;
      },
    });
    document.body.dataset.device = this.kind;
    if (hasTouch()) this.device = "touch";
    document.addEventListener("pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === target;
      this.lockedAt = performance.now();
      // Esc com o mouse capturado não chega como tecla: soltar a captura é o pedido de pausa.
      if (was && !this.locked && this.active && this.fps) this.onPause();
    });
    target.addEventListener("wheel", (e) => { if (this.active && this.fps) this.onWeapon({ by: Math.sign(e.deltaY) }); }, { passive: true });
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.device = "keys";
      if (e.code === "Escape") { if (!e.repeat) this.onPause(); return; }
      if (!this.active) return;
      if (e.code === "Tab") { e.preventDefault(); if (!e.repeat) this.onScore(true); return; }
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat && this.fps) {
        if (e.code === "Space") this.jump = true;
        if (e.code.startsWith("Shift")) this.taps.dash = true;
        if (/^Digit[1-9]$/.test(e.code)) this.onWeapon({ slot: +e.code[5] - 1 });
        if (e.code === "KeyG") this.taps.nade = true;
        if (e.code === "KeyQ") this.onWeapon({ by: 1 });
        if (e.code === "KeyF") this.onWeapon({ slot: MELEE });
      } else if (!e.repeat) { if (e.code === "Space") this.taps.dash = true; if (e.code === "KeyE") this.taps.ability = true; }
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => { this.keys.delete(e.code); if (e.code === "Tab") this.onScore(false); });
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.mouse.x = (e.clientX / innerWidth) * 2 - 1;
      this.mouse.y = 1 - (e.clientY / innerHeight) * 2;
      if (e.movementX || e.movementY) this.device = "keys";
      if (this.active && this.fps && e.timeStamp - this.lockedAt > 150 && Math.hypot(e.movementX, e.movementY) < 500) this.turn(e.movementX * this.sens, e.movementY * this.sens);
    });
    // Eventos de mouse, e não de ponteiro: com um botão já apertado, `pointerdown` não avisa do segundo, e atirar com a mira aproximada não funcionaria.
    target.addEventListener("mousedown", (e) => {
      if (!this.active) return;
      this.device = "keys";
      this.lock();
      this.buttons.add(e.button);
      if (e.button === 0) this.taps.fire = true;
      if (e.button === 2) this.taps.ability = true;
    });
    window.addEventListener("mouseup", (e) => this.buttons.delete(e.button));
    target.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("blur", () => this.release());
  }
  private board = false;
  release() {
    this.touch.release();
    this.board = false;
    this.jump = false;
    this.keys.clear();
    this.buttons.clear();
    this.taps = { dash: false, ability: false, fire: false, nade: false };
    this.onScore(false);
  }

  /** Lê o controle uma vez por quadro. */
  poll(): Pad | null {
    const g = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === "standard") ?? null;
    if (!g) { this.held.clear(); return (this.pad = null); }
    const down = new Set<number>();
    g.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.35) down.add(i); });
    const pressed = new Set([...down].filter((i) => !this.held.has(i)));
    const had = this.held;
    this.held = down;
    this.pad = { mx: axis(g.axes[0]), mz: axis(g.axes[1]), ax: axis(g.axes[2]), az: axis(g.axes[3]), pressed, down };
    if (down.size || this.pad.mx || this.pad.mz || this.pad.ax || this.pad.az) this.device = "pad";
    if (this.active && this.fps) {
      if (pressed.has(0)) this.jump = true;
      if (pressed.has(1) || pressed.has(4)) this.taps.dash = true;
      if (pressed.has(5)) this.taps.nade = true;
      if (pressed.has(3)) this.onWeapon({ by: 1 });
      if (pressed.has(2)) this.onWeapon({ slot: MELEE });
      if (pressed.has(7)) this.taps.fire = true;
    }
    if (this.active) {
      if (pressed.has(0) && !this.fps) this.taps.dash = true;
      if (pressed.has(4)) this.taps.ability = true;
      if (pressed.has(8)) this.onScore(true);
      else if (had.has(8) && !down.has(8)) this.onScore(false);
    }
    return this.pad;
  }

  /** Gira a câmera com o analógico direito. */
  steer(dt: number, scale: number) {
    const p = this.pad;
    if (!p || !this.active || !this.fps) return;
    const curve = (v: number) => v * Math.abs(v);
    this.turn(curve(p.ax) * dt * 3.6 * scale, curve(p.az) * dt * 2.4 * scale);
  }
  get zoom() { return this.active && this.fps && (this.buttons.has(2) || !!this.pad?.down.has(6) || this.touch.ads); }
  sampleFps() {
    const k = (...c: string[]) => c.some((x) => this.keys.has(x)), p = this.device === "pad" ? this.pad : null, t = this.taps, jump = this.jump;
    let mf = +k("KeyW", "ArrowUp") - +k("KeyS", "ArrowDown"), ms = +k("KeyD", "ArrowRight") - +k("KeyA", "ArrowLeft");
    if (p && (p.mx || p.mz)) { mf = -p.mz; ms = p.mx; }
    if (this.device === "touch") { mf = -this.touch.move.y; ms = this.touch.move.x; }
    this.taps = { dash: false, ability: false, fire: false, nade: false };
    this.jump = false;
    if (!this.active) return { mf: 0, ms: 0, fire: false, tap: false, jump: false, dash: false, nade: false };
    return {
      mf, ms, fire: this.buttons.has(0) || t.fire || !!p?.down.has(7) || this.touch.fire || this.auto, tap: t.fire,
      jump: jump || k("Space") || !!p?.down.has(0), dash: t.dash, nade: t.nade,
    };
  }

  /** Estado do tick. `aim` converte o mouse em ângulo e distância no mundo. */
  sample(aim: () => { a: number; d: number }) {
    const k = (...c: string[]) => c.some((x) => this.keys.has(x));
    let mx = +k("KeyD", "ArrowRight") - +k("KeyA", "ArrowLeft");
    let mz = +k("KeyS", "ArrowDown") - +k("KeyW", "ArrowUp");
    const p = this.pad;
    const pad = this.device === "pad" && p;
    let at = aim;
    if (pad) {
      if (p.mx || p.mz) { mx = p.mx; mz = p.mz; }
      const m = Math.hypot(p.ax, p.az);
      if (m > 0.1) this.padAim = { a: Math.atan2(p.az, p.ax), d: 2 + Math.min(1, m) * 10 };
      else if (mx || mz) this.padAim = { a: Math.atan2(mz, mx), d: 8 };
      at = () => this.padAim;
    }
    const touch = this.device === "touch" ? this.touch : null;
    if (touch) {
      ({ x: mx, y: mz } = touch.move);
      const m = Math.hypot(touch.aim.x, touch.aim.y);
      if (touch.aim.on) this.padAim = { a: Math.atan2(touch.aim.y, touch.aim.x), d: 3 + m * 14 };
      // Toque rápido ou Super sem mirar: escolhe o alvo mais próximo à vista.
      else if (this.taps.fire || this.taps.ability) this.padAim = this.nearest() ?? this.padAim;
      else if (mx || mz) this.padAim = { a: Math.atan2(mz, mx), d: 8 };
      at = () => this.padAim;
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const { a, d } = at(), t = this.taps;
    this.taps = { dash: false, ability: false, fire: false, nade: false };
    if (!this.active) return { mx: 0, mz: 0, aim: a, dist: d, fire: false, dash: false, ability: false };
    return {
      mx, mz, aim: a, dist: d,
      fire: this.buttons.has(0) || t.fire || !!(pad && p.down.has(7)) || (!!touch && Math.hypot(touch.aim.x, touch.aim.y) > SHOOT),
      dash: k("Space") || t.dash,
      ability: k("KeyE") || this.buttons.has(2) || t.ability,
    };
  }
}
