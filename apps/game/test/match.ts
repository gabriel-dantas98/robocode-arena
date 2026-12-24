import { Bot } from "../src/shared/bots";
import { CLASS_IDS, CLASSES, DT, type BotLevel, type MapId, type ModeId } from "../src/shared/content";
import { addTank, blocked, createState, step, worldOf, type Input } from "../src/shared/sim";

export function match(levels: BotLevel[], mode: ModeId, seed: number, n = 8, duration = 300, map: MapId = "datacenter") {
  const s = createState({ mode, seed, duration, map });
  const bots = new Map<number, Bot>();
  for (let i = 1; i <= n; i++) {
    addTank(s, { id: i, cls: CLASS_IDS[(i + seed) % CLASS_IDS.length], team: i % 2 });
    bots.set(i, new Bot(levels[i % levels.length], seed * 100 + i));
  }
  const last = new Map<number, { x: number; z: number; still: number; max: number }>();
  while (!s.over) {
    const w = worldOf(s);
    const inputs = new Map<number, Input>();
    for (const t of s.tanks) {
      const i = bots.get(t.id)!.think(s, t);
      inputs.set(t.id, i);
    }
    step(s, inputs);
    s.events.length = 0;
    for (const t of s.tanks) {
      if (![t.x, t.z, t.hp, t.vx].every(Number.isFinite)) throw new Error("estado inválido");
      if (t.alive && t.leapT <= 0 && blocked(w, t.x, t.z, CLASSES[t.cls].radius - 0.05)) throw new Error(`tanque dentro de parede em ${t.x},${t.z}`);
      const l = last.get(t.id) ?? { x: t.x, z: t.z, still: 0, max: 0 };
      if (t.alive && Math.hypot(t.x - l.x, t.z - l.z) < 1.5) l.still += DT;
      else { l.x = t.x; l.z = t.z; l.still = 0; }
      l.max = Math.max(l.max, l.still);
      last.set(t.id, l);
    }
  }
  return { s, stuck: Math.max(...[...last.values()].map((l) => l.max)) };
}
