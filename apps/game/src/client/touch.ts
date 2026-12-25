/** Controles de toque: à esquerda, um analógico que nasce sob o dedo; à direita, mira e botões. */
import { el } from "./ui/dom";

export type Act = "fire" | "jump" | "ads" | "dash" | "super" | "nade" | "swap" | "pause" | "board";
type Finger = { role: "move" | "aim" | "none"; act: Act | null; x: number; y: number; ox: number; oy: number; t: number; far: boolean };
/** Curso do analógico em pixels e zona morta, de 0 a 1. */
const REACH = 56, DEAD = 0.16;
/** Nos tanques, a partir daqui o analógico da direita já atira. */
export const SHOOT = 0.45;

export const hasTouch = () => matchMedia("(hover: none) and (pointer: coarse)").matches;

export class Touch {
  move = { x: 0, y: 0 };
  /** Analógico da direita, só nos tanques. */
  aim = { x: 0, y: 0, on: false };
  fire = false;
  /** Mira aproximada: um toque liga, outro desliga. */
  ads = false;
  fps = false;
  private fingers = new Map<number, Finger>();
  private stick = el("div", { cls: "stick left" }, el("i"));
  private right = el("div", { cls: "stick right" }, el("i"));
  private adsKey = el("div", { cls: "key ads", "data-act": "ads" }, "Mira");
  private fireKey = el("div", { cls: "key shoot", "data-act": "fire" }, "Atirar");

  constructor(root: HTMLElement, private readonly on: { enabled: () => boolean; used: () => void; act: (a: Act) => void; look: (dx: number, dy: number) => void; tap: () => void }) {
    root.append(this.stick, this.right,
      el("div", { cls: "key menu-key", "data-act": "pause" }, "Menu"),
      this.fireKey, el("div", { cls: "key jump", "data-act": "jump" }, "Pular"), this.adsKey);
    window.addEventListener("pointerdown", (e) => this.down(e), { capture: true });
    window.addEventListener("pointermove", (e) => this.drag(e));
    for (const k of ["pointerup", "pointercancel"] as const) window.addEventListener(k, (e) => this.up(e, k === "pointerup"));
    // Sem isto o Safari dá zoom com dois dedos e volta a página ao arrastar da borda.
    document.addEventListener("touchstart", (e) => { if (this.on.enabled() && !(e.target as Element).closest?.("#ui")) e.preventDefault(); }, { passive: false });
    document.addEventListener("gesturestart", (e) => e.preventDefault());
  }

  private down(e: PointerEvent) {
    if (e.pointerType === "mouse") return;
    this.on.used();
    const at = e.target as Element;
    if (!this.on.enabled() || at.closest("#ui")) return;
    const key = at.closest<HTMLElement>("[data-act]"), act = (key?.dataset.act ?? null) as Act | null;
    const taken = (r: Finger["role"]) => [...this.fingers.values()].some((f) => f.role === r);
    // O botão de atirar e o de mira também giram a câmera, para mirar sem levantar o dedo.
    const role = act === "fire" || act === "ads" ? "aim" : act ? "none" : e.clientX < innerWidth * 0.45 ? "move" : "aim";
    this.fingers.set(e.pointerId, { role: role !== "none" && !this.fps && taken(role) ? "none" : role === "move" && taken("move") ? "none" : role, act, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, t: e.timeStamp, far: false });
    key?.classList.add("down");
    if (act === "fire") this.fire = true;
    if (act === "ads") this.setAds(!this.ads);
    // O menu abre ao soltar: aberto antes, receberia o fim do mesmo toque.
    if (act && act !== "pause") this.on.act(act);
    this.draw();
  }
  private drag(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    if (Math.hypot(f.x - f.ox, f.y - f.oy) > 10) f.far = true;
    if (f.role === "aim" && this.fps) return this.on.look(dx, dy);
    if (f.role === "none") return;
    const v = this.vector(f);
    if (f.role === "move") this.move = v; else this.aim = { ...v, on: Math.hypot(v.x, v.y) > 0 };
    // Passou do curso: a base acompanha o dedo, e mudar de direção responde na hora.
    const d = Math.hypot(f.x - f.ox, f.y - f.oy);
    if (d > REACH * 1.25) { const k = 1 - (REACH * 1.25) / d; f.ox += (f.x - f.ox) * k; f.oy += (f.y - f.oy) * k; }
    this.draw();
  }
  private up(e: PointerEvent, ok: boolean) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.act) for (const k of document.querySelectorAll(`[data-act="${f.act}"]`)) k.classList.remove("down");
    if (f.act === "fire") this.fire = false;
    if (f.role === "move") this.move = { x: 0, y: 0 };
    if (f.role === "aim" && !this.fps) { this.aim = { x: 0, y: 0, on: false }; if (ok && !f.act && !f.far && e.timeStamp - f.t < 300) this.on.tap(); }
    this.draw();
    if (ok && f.act === "pause") this.on.act("pause");
  }
  private vector(f: Finger) {
    const x = (f.x - f.ox) / REACH, y = (f.y - f.oy) / REACH, m = Math.hypot(x, y);
    if (m < DEAD) return { x: 0, y: 0 };
    const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
    return { x: x * k, y: y * k };
  }
  get busy() { return this.fingers.size > 0; }
  setAds(on: boolean) { this.ads = on; this.adsKey.classList.toggle("on", on); }
  release() {
    this.fingers.clear();
    this.move = { x: 0, y: 0 };
    this.aim = { x: 0, y: 0, on: false };
    this.fire = false;
    this.setAds(false);
    for (const k of document.querySelectorAll("[data-act].down")) k.classList.remove("down");
    this.draw();
  }
  private draw() {
    for (const [e, role] of [[this.stick, "move"], [this.right, "aim"]] as const) {
      const f = this.fps && role === "aim" ? undefined : [...this.fingers.values()].find((x) => x.role === role);
      e.classList.toggle("held", !!f);
      if (!f) { e.style.transform = ""; (e.firstElementChild as HTMLElement).style.transform = ""; continue; }
      const dx = f.x - f.ox, dy = f.y - f.oy, k = Math.min(1, REACH / (Math.hypot(dx, dy) || 1));
      e.style.transform = `translate(${f.ox}px, ${f.oy}px)`;
      (e.firstElementChild as HTMLElement).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    }
  }
}
