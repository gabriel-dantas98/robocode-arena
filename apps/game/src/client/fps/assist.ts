/** Ajuda de mira do toque: o polegar não tem a precisão do mouse. Só mexe na câmera de quem joga; o servidor confere o tiro como qualquer outro. */
import { FPS, type FpsMap } from "../../shared/fps/content";
import { castBody, legsOf, sees } from "../../shared/fps/sim";

type Pos = { x: number; y: number; z: number };
export type Assist = { /** A mira está em cima de alguém ao alcance. */ on: boolean; /** Quanto a mira desacelera, de 0 a 1. */ slow: number; /** Puxão, em radianos, para um segundo. */ yaw: number; pitch: number };
const NONE: Assist = { on: false, slow: 1, yaw: 0, pitch: 0 };
/** Folga angular em volta do alvo em que a ajuda age, e força máxima do puxão. */
const NEAR = 0.075, PULL = 0.9;

export function assist(map: FpsMap, me: Pos, look: { yaw: number; pitch: number }, foes: Pos[], range: number): Assist {
  const c = Math.cos(look.pitch), ray = { x: me.x, y: me.y + FPS.eye, z: me.z, dx: Math.cos(look.yaw) * c, dy: Math.sin(look.pitch), dz: Math.sin(look.yaw) * c };
  const on = legsOf(map, ray, range).some((l) => foes.some((f) => castBody(l.r, f) < l.len));
  let best: Assist = NONE, least = Infinity;
  for (const f of foes) {
    const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz);
    if (d < 0.5 || d > range) continue;
    const yaw = Math.atan2(Math.sin(Math.atan2(dz, dx) - look.yaw), Math.cos(Math.atan2(dz, dx) - look.yaw));
    const pitch = Math.atan2(f.y + 1.1 - ray.y, d) - look.pitch, gap = Math.max(0, Math.hypot(yaw, pitch * 0.6) - FPS.hitHalf / d);
    if (gap > NEAR || gap >= least || !sees(map, me, f)) continue;
    least = gap;
    // O puxão some no centro do corpo, para a cabeça continuar sendo escolha de quem mira.
    const pull = (e: number, free: number) => Math.sign(e) * Math.min(PULL, Math.max(0, Math.abs(e) - free) * 8);
    best = { on: false, slow: 0.5, yaw: pull(yaw, (FPS.hitHalf * 0.5) / d), pitch: pull(pitch, 0.6 / d) * 0.6 };
  }
  return on || best !== NONE ? { ...best, on, slow: 0.5 } : NONE;
}
