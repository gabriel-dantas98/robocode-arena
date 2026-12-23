/** Teclado, mouse e controle reunidos em um único estado. */
export type Pad = { mx: number; mz: number; ax: number; az: number; pressed: Set<number>; down: Set<number> };
const DEAD = 0.2;
const axis = (v = 0) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class Controls {
  device: "keys" | "pad" = "keys";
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
  private taps = { dash: false, ability: false, fire: false };

  constructor(target: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.device = "keys";
      if (e.code === "Escape") { if (!e.repeat) this.onPause(); return; }
      if (!this.active) return;
      if (e.code === "Tab") { e.preventDefault(); if (!e.repeat) this.onScore(true); return; }
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat) { if (e.code === "Space") this.taps.dash = true; if (e.code === "KeyE") this.taps.ability = true; }
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => { this.keys.delete(e.code); if (e.code === "Tab") this.onScore(false); });
    window.addEventListener("pointermove", (e) => {
      this.mouse.x = (e.clientX / innerWidth) * 2 - 1;
      this.mouse.y = 1 - (e.clientY / innerHeight) * 2;
      if (e.movementX || e.movementY) this.device = "keys";
    });
    target.addEventListener("pointerdown", (e) => {
      if (!this.active) return;
      this.device = "keys";
      this.buttons.add(e.button);
      if (e.button === 0) this.taps.fire = true;
      if (e.button === 2) this.taps.ability = true;
    });
    window.addEventListener("pointerup", (e) => this.buttons.delete(e.button));
    target.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("blur", () => this.release());
  }
  release() {
    this.keys.clear();
    this.buttons.clear();
    this.taps = { dash: false, ability: false, fire: false };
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
    if (this.active) {
      if (pressed.has(0)) this.taps.dash = true;
      if (pressed.has(4)) this.taps.ability = true;
      if (pressed.has(8)) this.onScore(true);
      else if (had.has(8) && !down.has(8)) this.onScore(false);
    }
    return this.pad;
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
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const { a, d } = at(), t = this.taps;
    this.taps = { dash: false, ability: false, fire: false };
    if (!this.active) return { mx: 0, mz: 0, aim: a, dist: d, fire: false, dash: false, ability: false };
    return {
      mx, mz, aim: a, dist: d,
      fire: this.buttons.has(0) || t.fire || !!(pad && p.down.has(7)),
      dash: k("Space") || t.dash,
      ability: k("KeyE") || this.buttons.has(2) || t.ability,
    };
  }
}
