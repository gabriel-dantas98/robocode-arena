type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/** Cria um elemento. Texto sempre entra como nó de texto, nunca como HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === "style") e.setAttribute("style", v as string);
    else if (k === "value") (e as HTMLInputElement).value = String(v);
    else e.setAttribute(k === "cls" ? "class" : k, v === true ? "" : String(v));
  }
  e.append(...children.flat().filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === "number" ? String(c) : c)));
  return e;
}

const FOCUS = "button:not(:disabled), input:not(:disabled), a[href]";

/** Navegação espacial dos menus com setas ou controle. */
export class Nav {
  private repeatAt = 0;
  private lastDir = "";
  onMove = () => {};
  onBack = () => {};
  constructor(private readonly root: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (!this.enabled) return;
      const dir = ({ ArrowUp: "u", ArrowDown: "d", ArrowLeft: "l", ArrowRight: "r" } as Record<string, string>)[e.code];
      const input = document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
      if (!dir || (input && (dir === "l" || dir === "r"))) return;
      e.preventDefault();
      this.move(dir);
    });
  }
  enabled = true;
  private list() { return [...this.root.querySelectorAll<HTMLElement>(FOCUS)].filter((e) => e.offsetParent !== null); }

  focusFirst() {
    const l = this.list();
    const e = l.find((e) => e.hasAttribute("autofocus")) ?? l[0];
    // No toque, focar um campo de texto abriria o teclado por cima da tela.
    if (!(e instanceof HTMLInputElement && document.body.dataset.device === "touch")) e?.focus({ preventScroll: true });
  }
  move(dir: string) {
    const cur = document.activeElement as HTMLElement | null;
    if (!cur || !this.root.contains(cur)) return this.focusFirst();
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, cost = Infinity;
    for (const e of this.list()) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect();
      const dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
      const [fwd, side] = dir === "u" ? [-dy, dx] : dir === "d" ? [dy, dx] : dir === "l" ? [-dx, dy] : [dx, dy];
      if (fwd < 4) continue;
      const overlap = dir === "u" || dir === "d" ? b.left < a.right && b.right > a.left : b.top < a.bottom && b.bottom > a.top;
      const c = fwd + Math.abs(side) * (overlap ? 0.4 : 3);
      if (c < cost) { cost = c; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: "nearest" }); this.onMove(); }
  }
  pad(p: { mx: number; mz: number; pressed: Set<number>; down: Set<number> }, now: number) {
    const dir = p.down.has(12) || p.mz < -0.5 ? "u" : p.down.has(13) || p.mz > 0.5 ? "d" : p.down.has(14) || p.mx < -0.5 ? "l" : p.down.has(15) || p.mx > 0.5 ? "r" : "";
    if (dir && (dir !== this.lastDir || now > this.repeatAt)) {
      this.repeatAt = now + (dir === this.lastDir ? 120 : 380);
      const f = document.activeElement;
      if (f instanceof HTMLInputElement && f.type === "range" && (dir === "l" || dir === "r")) {
        if (dir === "l") f.stepDown(5); else f.stepUp(5);
        f.dispatchEvent(new Event("input", { bubbles: true }));
      } else this.move(dir);
    }
    this.lastDir = dir;
    if (p.pressed.has(0)) {
      const f = document.activeElement as HTMLElement | null;
      if (f && this.root.contains(f)) f.click(); else this.focusFirst();
    }
    if (p.pressed.has(1)) this.onBack();
  }
}
