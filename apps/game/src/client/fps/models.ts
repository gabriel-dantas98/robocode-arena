/** Robôs e armas do modo em primeira pessoa, no mesmo estilo facetado dos tanques. A frente é +x. */
import { Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material } from "three";
import { WEAPONS, type WeaponId } from "../../shared/fps/content";
import { darkMat, Parts, whiteMat, type Slot, type TankModel } from "../render/models";

/** Cano em x, punho na origem. */
const GUNS: Record<WeaponId, (p: Parts) => void> = {
  go(p) {
    p.prism("dark", [[-0.34, 0.02], [-0.1, -0.04], [0.3, -0.04], [0.36, 0.08], [0.2, 0.14], [-0.2, 0.13], [-0.34, 0.08]], 0.13, 0, 0.03).prism("dark", [[-0.12, -0.24], [0, -0.24], [0.05, 0], [-0.08, 0]], 0.09, 0, 0.015);
    p.box("accent", 0.34, 0.07, 0.16, 0.06, 0.08, 0).tube("shade", 0.035, 0.42, 0.52, 0.06, -0.035, 8).tube("shade", 0.035, 0.42, 0.52, 0.06, 0.035, 8);
    p.tube("glow", 0.045, 0.03, 0.72, 0.06, -0.035, 8).tube("glow", 0.045, 0.03, 0.72, 0.06, 0.035, 8).box("shade", 0.1, 0.24, 0.09, 0.16, -0.14, 0).box("dark", 0.16, 0.05, 0.03, -0.06, 0.17, 0).box("glow", 0.02, 0.02, 0.035, 0.03, 0.17, 0);
  },
  rust(p) {
    p.prism("dark", [[-0.4, 0], [-0.1, -0.06], [0.16, -0.06], [0.22, 0.12], [-0.2, 0.12], [-0.4, 0.06]], 0.16, 0, 0.03).prism("shade", [[-0.16, -0.26], [-0.02, -0.26], [0.04, 0], [-0.1, 0]], 0.1, 0, 0.015);
    p.tube("shade", 0.062, 0.62, 0.48, 0.06, -0.066, 8).tube("shade", 0.062, 0.62, 0.48, 0.06, 0.066, 8).tube("glow", 0.07, 0.03, 0.78, 0.06, -0.066, 8).tube("glow", 0.07, 0.03, 0.78, 0.06, 0.066, 8);
    p.box("accent", 0.26, 0.11, 0.24, 0.42, -0.02, 0);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; p.box("accent", 0.06, 0.06, 0.05, -0.12 + Math.cos(a) * 0.11, 0.05 + Math.sin(a) * 0.11, 0.1); }
  },
  lambda(p) {
    p.prism("dark", [[-0.46, -0.08], [-0.36, -0.08], [-0.1, -0.03], [0.34, -0.03], [0.42, 0.05], [0.3, 0.12], [-0.3, 0.11], [-0.46, 0.06]], 0.12, 0, 0.03).prism("dark", [[-0.12, -0.25], [0, -0.25], [0.05, 0], [-0.08, 0]], 0.09, 0, 0.015);
    p.tube("shade", 0.03, 0.86, 0.74, 0.05, 0, 8).box("accent", 0.1, 0.12, 0.1, 1.16, 0.05, 0).tube("glow", 0.036, 0.04, 1.23, 0.05, 0, 8);
    p.tube("dark", 0.055, 0.34, -0.02, 0.21, 0, 10).tube("glow", 0.045, 0.02, 0.16, 0.21, 0, 10).box("dark", 0.05, 0.08, 0.04, -0.02, 0.14, 0);
    // λ na lateral.
    for (const z of [-0.075, 0.075]) p.prism("accent", [[-0.32, 0.1], [-0.26, 0.1], [-0.14, -0.04], [-0.2, -0.04]], 0.015, z, 0.003).prism("accent", [[-0.3, -0.04], [-0.35, -0.04], [-0.28, 0.05], [-0.25, 0.02]], 0.015, z, 0.003);
  },
};
export type Gun = { root: Group; glow: MeshBasicMaterial; dispose(): void };
export function buildGun(id: WeaponId): Gun {
  const p = new Parts();
  GUNS[id](p);
  const accent = new MeshStandardMaterial({ color: WEAPONS[id].accent, roughness: 0.4, metalness: 0.25, flatShading: true });
  const shade = new MeshStandardMaterial({ color: "#5b6b7a", roughness: 0.45, metalness: 0.6, flatShading: true });
  const dark = new MeshStandardMaterial({ color: "#36424f", roughness: 0.5, metalness: 0.45, flatShading: true });
  const glow = new MeshBasicMaterial({ color: new Color(WEAPONS[id].accent).multiplyScalar(1.8), toneMapped: false });
  const root = p.build({ paint: shade, shade, accent, glow, dark, white: whiteMat });
  return { root, glow, dispose() { free(root); for (const m of [accent, shade, glow, dark]) m.dispose(); } };
}
/** Braço de quem joga, na cor escolhida. Referencial da mão: a frente é +x. */
export function buildArm(): { root: Group; setColor(c: string): void } {
  const p = new Parts();
  p.prism("paint", [[-1.1, -0.74], [-0.95, -0.92], [-0.12, -0.27], [-0.16, -0.1]], 0.2, 0.05, 0.03).box("shade", 0.1, 0.24, 0.25, -0.2, -0.24, 0.05).ball("dark", 0.095, -0.05, -0.14, 0.01, 1.1, 1.1, 1);
  const paint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.3, flatShading: true }), shade = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.45, flatShading: true });
  const root = p.build({ paint, shade, accent: paint, glow: paint, dark: darkMat, white: whiteMat });
  return { root, setColor(c) { paint.color.set(c); shade.color.set(c).lerp(new Color("#10151b"), 0.55); } };
}
const free = (g: Group) => g.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });

export type Robot = TankModel & {
  /** `pitch` da mira, fase e força do passo. */
  pose(o: { pitch: number; phase: number; stride: number; air: number; weapon: WeaponId; kick: number }): void;
};
export function buildRobot(color: string, level = 1): Robot {
  const paint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.3, flatShading: true }), shade = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.45, flatShading: true });
  const glow = new MeshBasicMaterial({ toneMapped: false }), dark = darkMat.clone(), white = whiteMat.clone();
  const mats: Record<Slot, Material> = { paint, shade, accent: paint, glow, dark, white };
  const make = (f: (p: Parts) => void) => { const p = new Parts(); f(p); return p.build(mats); };

  const torso = make((p) => {
    p.prism("paint", [[-0.2, 0.68], [0.16, 0.68], [0.27, 0.98], [0.2, 1.22], [-0.22, 1.22], [-0.28, 0.95]], 0.52, 0, 0.05).box("dark", 0.28, 0.12, 0.36, 0, 0.64, 0);
    p.box("shade", 0.18, 0.36, 0.4, -0.3, 0.98, 0).box("glow", 0.03, 0.06, 0.24, -0.4, 1.05, 0).drum("glow", 0.07, 0.07, 0.03, 0.27, 1.0, 0, 7);
    for (const s of [-1, 1]) p.ball("shade", 0.14, 0, 1.14, s * 0.35);
    // Cada versão acrescenta uma peça.
    if (level >= 2) for (const s of [-1, 1]) p.box("paint", 0.24, 0.08, 0.2, 0, 1.28, s * 0.36);
    if (level >= 3) for (const s of [-1, 1]) p.tube("dark", 0.06, 0.26, -0.4, 0.86, s * 0.14).tube("glow", 0.045, 0.03, -0.54, 0.86, s * 0.14);
    if (level >= 4) p.ring("glow", 0.34, 0.025, -0.1, 1.86, 0, 7);
  });
  const head = make((p) => {
    p.prism("paint", [[-0.2, 0.02], [0.17, 0.02], [0.24, 0.16], [0.2, 0.36], [-0.14, 0.4], [-0.24, 0.24]], 0.42, 0, 0.05).box("dark", 0.06, 0.17, 0.36, 0.22, 0.2, 0);
    for (const s of [-1, 1]) p.box("glow", 0.03, 0.09, 0.08, 0.255, 0.21, s * 0.09).drum("shade", 0.07, 0.07, 0.08, -0.02, 0.2, s * 0.25, 7);
    p.box("dark", 0.025, 0.2, 0.025, -0.12, 0.46, 0.12).ball("glow", 0.04, -0.12, 0.57, 0.12);
  });
  head.position.y = 1.24;
  const leg = (s: number) => {
    const g = make((p) => p.box("dark", 0.13, 0.3, 0.13, 0, -0.16, 0).prism("paint", [[-0.1, -0.58], [0.11, -0.58], [0.09, -0.28], [-0.08, -0.28]], 0.17, 0, 0.02).prism("shade", [[-0.14, -0.66], [0.22, -0.66], [0.18, -0.55], [-0.12, -0.53]], 0.2, 0, 0.02));
    g.position.set(0, 0.67, s * 0.15);
    return g;
  };
  const legs = [leg(-1), leg(1)];
  const arms = make((p) => {
    p.tube("dark", 0.06, 0.34, 0.16, -0.12, 0.3, 7).box("paint", 0.2, 0.13, 0.13, 0.34, -0.12, 0.24).tube("dark", 0.06, 0.42, 0.24, -0.1, -0.24, 7).box("paint", 0.18, 0.12, 0.13, 0.5, -0.08, -0.08);
  });
  arms.position.y = 1.12;
  const guns = Object.fromEntries((["go", "rust", "lambda"] as const).map((id) => {
    const g = buildGun(id);
    g.root.position.set(0.44, -0.02, 0.18);
    arms.add(g.root);
    return [id, g];
  })) as Record<WeaponId, Gun>;
  const root = new Group(), body = new Group(), turret = new Group();
  body.add(...legs);
  turret.add(torso, head, arms);
  root.add(body, turret);
  let ghost = false;
  const own = [paint, shade, glow, dark, white];
  const model: Robot = {
    root, body, turret,
    setColor(c) { paint.color.set(c); shade.color.set(c).lerp(new Color("#10151b"), 0.62); glow.color.set(c).lerp(new Color("#ffffff"), 0.4).multiplyScalar(2.2); },
    flash(k) { paint.emissive.setScalar(k); shade.emissive.setScalar(k * 0.8); },
    ghost(on) { if (on === ghost) return; ghost = on; for (const m of own) { m.transparent = on; m.opacity = on ? 0.45 : 1; m.needsUpdate = true; } },
    pose(o) {
      const s = Math.sin(o.phase) * o.stride * 0.85;
      legs[0].rotation.z = o.air ? 0.5 : s;
      legs[1].rotation.z = o.air ? -0.35 : -s;
      const bob = Math.abs(Math.cos(o.phase)) * o.stride * 0.05;
      turret.position.y = bob;
      head.rotation.z = o.pitch * 0.7;
      arms.rotation.z = o.pitch;
      arms.position.x = -o.kick * 0.08;
      for (const id of Object.keys(guns) as WeaponId[]) guns[id].root.visible = id === o.weapon;
    },
    dispose() { free(root); for (const m of own) m.dispose(); for (const g of Object.values(guns)) g.dispose(); },
  };
  model.setColor(color);
  model.pose({ pitch: 0, phase: 0, stride: 0, air: 0, weapon: "go", kick: 0 });
  return model;
}
