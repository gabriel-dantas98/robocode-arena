/** Robôs e armas do modo em primeira pessoa, no mesmo estilo facetado dos tanques. A frente é +x. */
import { Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Material } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { COLORS } from "../../shared/content";
import { WEAPONS, type WeaponId } from "../../shared/fps/content";
import { darkMat, Parts, whiteMat, type Slot, type TankModel } from "../render/models";

type P3 = [number, number, number];
const UP = new Vector3(0, 1, 0);
type Paints = Omit<Record<Slot, string | Color>, "glow">;
const solid = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3, flatShading: true });
/** Monta as peças em duas malhas, a opaca, com a cor nos vértices, e a que brilha: menos desenhos por quadro. */
function bake(f: (p: Parts) => void, paints: Paints, body: Material, glow: Material): Group {
  const p = new Parts(), names = ["paint", "shade", "accent", "dark", "white"] as const;
  f(p);
  const mats = Object.fromEntries(names.map((n) => [n, new MeshStandardMaterial({ color: paints[n] })])) as Record<(typeof names)[number], MeshStandardMaterial>;
  const parts = p.build({ ...mats, glow }), out = new Group(), flat: Mesh["geometry"][] = [];
  for (const m of [...parts.children] as Mesh[]) {
    if (m.material === glow) { out.add(m); continue; }
    const c = (m.material as MeshStandardMaterial).color, n = m.geometry.getAttribute("position").count;
    m.geometry.setAttribute("color", new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    flat.push(m.geometry);
  }
  if (flat.length) { const m = new Mesh(mergeGeometries(flat), body); m.castShadow = m.receiveShadow = true; out.add(m); }
  return out;
}
/** Haste entre dois pontos, mais fina na ponta. */
function rod(p: Parts, slot: Slot, r0: number, r1: number, a: P3, b: P3, seg = 7) {
  const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  const g = new CylinderGeometry(r1, r0, len, seg).applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize()));
  return p.add(slot, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
/** Disco com o eixo em z, para as laterais. */
const disc = (p: Parts, slot: Slot, r: number, w: number, x: number, y: number, z: number, seg = 10) => p.add(slot, new CylinderGeometry(r, r, w, seg).rotateX(Math.PI / 2), x, y, z);
/** Contorno de engrenagem. */
const gear = (r: number, teeth: number, tooth: number): [number, number][] => Array.from({ length: teeth * 4 }, (_, i) => {
  const a = ((i + 0.5) / (teeth * 4)) * Math.PI * 2, k = i % 4 < 2 ? r : r + tooth;
  return [Math.cos(a) * k, Math.sin(a) * k];
});
/** Garra de caranguejo vista de lado, aberta para +x. */
const claw = (p: Parts, slot: Slot, x: number, y: number, z: number, k: number, w: number) => {
  const at = (pts: [number, number][]) => pts.map(([a, b]) => [x + a * k, y + b * k] as [number, number]);
  p.prism(slot, at([[0, -0.2], [0.3, -0.42], [0.8, -0.38], [1.05, -0.06], [0.7, -0.14], [0.42, -0.1], [0.3, 0]]), w, z, w * 0.16);
  p.prism(slot, at([[0, 0.2], [0.3, 0], [0.42, 0.12], [0.7, 0.2], [1, 0.14], [0.76, 0.42], [0.28, 0.42]]), w, z, w * 0.16);
};

/** Peças de uma arma: cano em x, punho na origem. `spin` e `slide` são as partes móveis. */
type Build = { body(p: Parts): void; spin?: { at: P3; axis: "x" | "z"; make(p: Parts): void }; slide?: (p: Parts) => void; paint: string; shade: string; white?: string };
const grip = (p: Parts, slot: Slot = "dark") => p.prism(slot, [[-0.13, -0.27], [0, -0.27], [0.06, 0.01], [-0.08, 0.01]], 0.1, 0, 0.02).prism(slot, [[0.05, -0.1], [0.19, -0.1], [0.19, -0.07], [0.05, -0.07]], 0.04, 0, 0.006);
const GUNS: Record<WeaponId, Build> = {
  // Submetralhadora de canos giratórios, com a cara do gopher voltada para quem segura.
  go: {
    paint: "#3fbfe0", shade: "#a9bac6",
    body(p) {
      grip(p);
      p.prism("paint", [[-0.27, 0.0], [0.24, -0.03], [0.33, 0.03], [0.33, 0.12], [0.2, 0.18], [-0.2, 0.18], [-0.29, 0.1]], 0.2, 0, 0.035).prism("dark", [[-0.2, -0.05], [0.28, -0.06], [0.3, 0.02], [-0.22, 0.02]], 0.15, 0, 0.02);
      // Riscos de velocidade do logo.
      for (const z of [-0.1, 0.1]) p.box("white", 0.2, 0.022, 0.014, 0.1, 0.13, z).box("white", 0.28, 0.022, 0.014, 0.05, 0.09, z).box("white", 0.14, 0.022, 0.014, 0.1, 0.05, z);
      for (const z of [-1, 1]) {
        p.tube("paint", 0.046, 0.05, -0.19, 0.225, z * 0.085, 9).tube("shade", 0.026, 0.012, -0.217, 0.225, z * 0.085, 8);
        p.ball("white", 0.05, -0.3, 0.14, z * 0.052).ball("dark", 0.02, -0.342, 0.147, z * 0.045);
      }
      p.ball("white", 0.036, -0.325, 0.078, 0, 0.7, 0.6, 1.4).ball("dark", 0.017, -0.35, 0.092, 0, 1, 0.8, 1.4).box("white", 0.02, 0.04, 0.034, -0.325, 0.045, 0);
      p.box("dark", 0.16, 0.025, 0.05, 0.12, 0.195, 0).box("glow", 0.02, 0.05, 0.014, 0.19, 0.22, 0);
      // Tambor.
      disc(p, "white", 0.125, 0.13, 0.17, -0.16, 0, 12); disc(p, "dark", 0.085, 0.15, 0.17, -0.16, 0, 12); disc(p, "glow", 0.032, 0.165, 0.17, -0.16, 0, 7);
      p.tube("white", 0.09, 0.06, 0.37, 0.06, 0, 12);
    },
    spin: { at: [0, 0.06, 0], axis: "x", make(p) {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; p.tube("shade", 0.02, 0.38, 0.54, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 6).tube("dark", 0.012, 0.01, 0.732, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 6); }
      p.tube("dark", 0.076, 0.03, 0.46, 0, 0, 12).tube("white", 0.078, 0.04, 0.66, 0, 0, 12).tube("glow", 0.024, 0.36, 0.53, 0, 0, 6);
    } },
  },
  // Escopeta de ferro: a engrenagem do logo gira a cada tiro e as garras seguram a boca.
  rust: {
    paint: "#4d525b", shade: "#8e4a2b",
    body(p) {
      grip(p, "shade");
      p.prism("paint", [[-0.2, -0.04], [0.18, -0.06], [0.26, 0.02], [0.26, 0.14], [0.14, 0.18], [-0.14, 0.17], [-0.24, 0.09]], 0.2, 0, 0.03);
      p.prism("shade", [[-0.52, -0.16], [-0.44, -0.18], [-0.18, -0.03], [-0.2, 0.1], [-0.3, 0.09], [-0.52, 0.04]], 0.13, 0, 0.03).box("dark", 0.035, 0.22, 0.14, -0.535, -0.06, 0);
      for (const z of [-0.075, 0.075]) p.tube("paint", 0.07, 0.56, 0.5, 0.08, z, 10).tube("accent", 0.08, 0.05, 0.76, 0.08, z, 10).tube("dark", 0.052, 0.012, 0.786, 0.08, z, 10).tube("dark", 0.077, 0.03, 0.34, 0.08, z, 10);
      p.box("dark", 0.5, 0.025, 0.04, 0.48, 0.15, 0).ball("glow", 0.02, 0.72, 0.17, 0).tube("paint", 0.035, 0.44, 0.44, -0.03, 0, 8);
      for (const z of [-1, 1]) {
        claw(p, "accent", 0.56, 0.08, z * 0.18, 0.3, 0.05);
        rod(p, "accent", 0.03, 0.03, [0.52, 0.06, z * 0.12], [0.6, 0.08, z * 0.18]);
      }
      // Cartuchos presos na coronha.
      for (let i = 0; i < 3; i++) for (const z of [-0.08, 0.08]) p.drum("accent", 0.024, 0.024, 0.09, -0.26 - i * 0.062, 0.01 - i * 0.014, z, 7).drum("white", 0.026, 0.026, 0.025, -0.26 - i * 0.062, -0.045 - i * 0.014, z, 7);
    },
    spin: { at: [0.02, 0.06, 0], axis: "z", make(p) {
      p.prism("accent", gear(0.105, 11, 0.03), 0.27, 0, 0.008);
      disc(p, "dark", 0.082, 0.28, 0, 0, 0, 14); disc(p, "accent", 0.05, 0.292, 0, 0, 0, 10); disc(p, "glow", 0.02, 0.3, 0, 0, 0, 6);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; disc(p, "accent", 0.013, 0.29, Math.cos(a) * 0.068, Math.sin(a) * 0.068, 0, 6); }
    } },
    slide(p) {
      p.prism("shade", [[0.3, -0.09], [0.56, -0.09], [0.58, 0], [0.28, 0]], 0.2, 0, 0.025);
      for (let i = 0; i < 4; i++) p.box("accent", 0.022, 0.1, 0.216, 0.34 + i * 0.06, -0.045, 0);
    },
  },
  // Rifle de trilhos: a coronha e o punho formam um λ para quem olha da esquerda.
  lambda: {
    paint: "#343f4e", shade: "#8796a6",
    body(p) {
      p.prism("accent", [[-0.56, -0.24], [-0.46, -0.24], [-0.06, 0.12], [-0.17, 0.14]], 0.065, 0, 0.012).prism("accent", [[-0.02, -0.28], [0.07, -0.28], [-0.2, 0.05], [-0.27, -0.01]], 0.065, 0, 0.012);
      p.box("dark", 0.03, 0.15, 0.12, -0.56, -0.2, 0).prism("dark", [[0.05, -0.1], [0.19, -0.1], [0.19, -0.07], [0.05, -0.07]], 0.04, 0, 0.006);
      p.prism("paint", [[-0.24, 0.05], [-0.06, -0.05], [0.36, -0.05], [0.44, 0.0], [0.44, 0.1], [0.3, 0.15], [-0.2, 0.15]], 0.15, 0, 0.03);
      for (const z of [-0.077, 0.077]) p.box("accent", 0.2, 0.02, 0.01, 0.2, 0.1, z).box("glow", 0.06, 0.02, 0.012, 0.05, 0.1, z);
      // Trilhos, núcleo de energia e bobinas.
      p.prism("paint", [[0.4, 0.08], [1.2, 0.09], [1.26, 0.075], [1.22, 0.115], [0.4, 0.135]], 0.07, 0, 0.012).prism("paint", [[0.4, -0.03], [1.22, -0.005], [1.26, 0.025], [1.2, 0.02], [0.4, 0.025]], 0.07, 0, 0.012);
      p.tube("glow", 0.02, 0.82, 0.82, 0.052, 0, 6);
      for (let i = 0; i < 5; i++) p.ring("shade", 0.074 - i * 0.004, 0.015, 0.52 + i * 0.15, 0.052, 0, 8, true);
      p.box("accent", 0.05, 0.17, 0.1, 1.2, 0.052, 0);
      // Luneta.
      p.tube("dark", 0.048, 0.32, 0.04, 0.25, 0, 12).tube("paint", 0.066, 0.1, 0.22, 0.25, 0, 12).tube("paint", 0.06, 0.07, -0.13, 0.25, 0, 12).tube("accent", 0.069, 0.018, 0.265, 0.25, 0, 12).tube("accent", 0.063, 0.014, -0.162, 0.25, 0, 12).tube("dark", 0.05, 0.016, -0.164, 0.25, 0, 12).tube("glow", 0.009, 0.02, -0.166, 0.25, 0, 6).tube("glow", 0.052, 0.012, 0.272, 0.25, 0, 12);
      for (const x of [-0.05, 0.13]) p.box("dark", 0.04, 0.07, 0.05, x, 0.18, 0);
      p.drum("accent", 0.025, 0.025, 0.04, 0.04, 0.31, 0, 8);
      for (const z of [-1, 1]) rod(p, "shade", 0.014, 0.01, [0.62, -0.02, z * 0.03], [0.4, -0.12, z * 0.06], 6);
    },
    slide(p) { p.box("shade", 0.16, 0.035, 0.05, -0.04, 0.155, 0); rod(p, "shade", 0.013, 0.013, [-0.04, 0.12, 0.07], [-0.07, 0.08, 0.15], 6); p.ball("accent", 0.028, -0.07, 0.075, 0.16); },
  },
  // Lança-contêiner: a baleia do logo, com a carga nas costas e o próximo contêiner na boca.
  docker: {
    paint: "#1d6fe0", shade: "#123f8c", white: "#bccbe0",
    body(p) {
      grip(p);
      p.prism("paint", [[-0.34, 0.04], [-0.2, -0.07], [0.3, -0.09], [0.56, -0.05], [0.6, 0.05], [0.56, 0.16], [-0.2, 0.16], [-0.34, 0.12]], 0.27, 0, 0.05);
      p.prism("white", [[-0.16, -0.09], [0.3, -0.115], [0.52, -0.08], [0.52, -0.03], [-0.16, -0.03]], 0.2, 0, 0.025);
      // Cauda erguida, em duas pontas.
      p.prism("paint", [[-0.3, 0.02], [-0.3, 0.14], [-0.46, 0.2], [-0.5, 0.13]], 0.12, 0, 0.025);
      for (const s of [-1, 1]) { rod(p, "paint", 0.045, 0.02, [-0.46, 0.17, s * 0.02], [-0.56, 0.24, s * 0.15], 6); p.ball("white", 0.034, 0.42, 0.08, s * 0.142).ball("dark", 0.019, 0.438, 0.082, s * 0.166); }
      // Boca do canhão.
      p.tube("shade", 0.13, 0.1, 0.62, 0.035, 0, 12).tube("dark", 0.1, 0.02, 0.672, 0.035, 0, 12).box("accent", 0.05, 0.1, 0.1, 0.665, 0.035, 0);
      p.ring("glow", 0.118, 0.012, 0.675, 0.035, 0, 14, true);
      // Contêineres empilhados, com as nervuras.
      const crate = (slot: Slot, x: number, y: number, z: number) => { p.box(slot, 0.125, 0.075, 0.105, x, y, z); for (let i = -1; i <= 1; i++) p.box("dark", 0.012, 0.055, 0.109, x + i * 0.036, y, z); };
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) crate(i % 2 === +(s > 0) ? "accent" : "white", -0.16 + i * 0.133, 0.2, s * 0.056);
      for (let i = 0; i < 2; i++) for (const s of [-1, 1]) crate(i === +(s > 0) ? "white" : "accent", -0.093 + i * 0.133, 0.279, s * 0.056);
      p.box("glow", 0.02, 0.03, 0.014, 0.44, 0.19, 0);
    },
    slide(p) { p.prism("shade", [[0.24, -0.16], [0.46, -0.16], [0.48, -0.1], [0.22, -0.1]], 0.2, 0, 0.02); for (let i = 0; i < 3; i++) p.box("accent", 0.02, 0.05, 0.21, 0.29 + i * 0.06, -0.135, 0); },
  },
  // Rifle de sinais: o telescópio do logo, com um cano para cada sinal.
  otel: {
    paint: "#425cc7", shade: "#c9d3f2",
    body(p) {
      grip(p);
      p.prism("paint", [[-0.24, -0.02], [0.24, -0.05], [0.34, 0.0], [0.34, 0.1], [0.2, 0.14], [-0.2, 0.14], [-0.28, 0.08]], 0.17, 0, 0.03).prism("dark", [[-0.54, -0.14], [-0.47, -0.15], [-0.22, -0.01], [-0.24, 0.09], [-0.54, 0.05]], 0.08, 0, 0.02).box("accent", 0.03, 0.2, 0.1, -0.55, -0.045, 0);
      for (const z of [-0.088, 0.088]) p.box("accent", 0.3, 0.025, 0.012, 0.02, 0.085, z).box("shade", 0.16, 0.02, 0.012, 0.06, 0.045, z);
      // Tubo em três estágios, cada vez mais largo.
      p.tube("accent", 0.075, 0.3, 0.42, 0.04, 0, 12).tube("paint", 0.09, 0.26, 0.62, 0.04, 0, 12).tube("accent", 0.108, 0.2, 0.82, 0.04, 0, 12);
      for (const [x, r] of [[0.5, 0.098], [0.73, 0.116], [0.915, 0.12]]) p.tube("shade", r, 0.025, x, 0.04, 0, 12);
      p.tube("dark", 0.095, 0.012, 0.93, 0.04, 0, 12);
      // Luneta com a lente voltada para quem mira.
      p.tube("paint", 0.045, 0.3, 0.08, 0.225, 0, 10).tube("accent", 0.056, 0.08, 0.24, 0.225, 0, 10).tube("accent", 0.054, 0.05, -0.08, 0.225, 0, 10).tube("dark", 0.042, 0.012, -0.108, 0.225, 0, 10).tube("glow", 0.01, 0.014, -0.112, 0.225, 0, 6);
      for (const x of [0.0, 0.16]) p.box("dark", 0.03, 0.06, 0.04, x, 0.165, 0);
      for (const s of [-1, 1]) rod(p, "shade", 0.014, 0.01, [0.58, -0.04, s * 0.04], [0.42, -0.14, s * 0.09], 6);
    },
    spin: { at: [0.945, 0.04, 0], axis: "x", make(p) {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI / 2; p.tube("shade", 0.034, 0.05, 0, Math.cos(a) * 0.048, Math.sin(a) * 0.048, 8).tube("glow", 0.02, 0.056, 0, Math.cos(a) * 0.048, Math.sin(a) * 0.048, 7); }
    } },
  },
  // Revólver: as duas cobras do logo, a azul no cano e a amarela enrolada nele.
  python: {
    paint: "#3776ab", shade: "#c3ccd6",
    body(p) {
      p.prism("shade", [[-0.2, -0.3], [-0.04, -0.3], [0.06, 0.0], [-0.1, 0.05], [-0.16, -0.06]], 0.1, 0, 0.025).prism("dark", [[0.05, -0.1], [0.2, -0.1], [0.2, -0.07], [0.05, -0.07]], 0.04, 0, 0.006);
      p.prism("paint", [[-0.15, 0.02], [0.02, -0.04], [0.06, -0.05], [0.06, 0.2], [-0.1, 0.19], [-0.17, 0.1]], 0.13, 0, 0.025).box("paint", 0.28, 0.035, 0.09, 0.17, 0.195, 0).box("paint", 0.28, 0.035, 0.08, 0.17, -0.045, 0);
      rod(p, "dark", 0.028, 0.02, [-0.14, 0.14, 0], [-0.22, 0.22, 0], 6);
      // Cano pesado, com trilho em cima e a haste embaixo.
      p.prism("paint", [[0.3, -0.05], [0.4, -0.06], [0.8, 0.02], [0.82, 0.18], [0.3, 0.2]], 0.1, 0, 0.022).tube("shade", 0.052, 0.54, 0.6, 0.11, 0, 10).tube("dark", 0.032, 0.012, 0.874, 0.11, 0, 10).box("dark", 0.42, 0.025, 0.03, 0.55, 0.205, 0).box("dark", 0.03, 0.035, 0.08, -0.08, 0.215, 0).box("accent", 0.012, 0.1, 0.035, -0.166, 0.07, 0).box("glow", 0.03, 0.045, 0.02, 0.79, 0.225, 0);
      // A cobra: dá duas voltas no cano e olha para a frente.
      const at = (i: number): P3 => { const a = i * 0.72 + 0.6; return [0.36 + i * 0.021, 0.085 + Math.sin(a) * 0.125, Math.cos(a) * 0.098]; };
      for (let i = 0; i < 18; i++) rod(p, "accent", 0.026 + Math.min(i, 6) * 0.002, 0.027 + Math.min(i, 6) * 0.002, at(i), at(i + 1), 6);
      const h = at(18);
      p.ball("accent", 0.058, h[0] + 0.03, h[1] + 0.01, h[2], 1.5, 0.8, 1).ball("dark", 0.014, h[0] + 0.06, h[1] + 0.045, h[2] + 0.03).ball("dark", 0.014, h[0] + 0.06, h[1] + 0.045, h[2] - 0.03);
    },
    spin: { at: [0.18, 0.075, 0], axis: "x", make(p) {
      p.tube("shade", 0.105, 0.2, 0, 0, 0, 12);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; p.tube("dark", 0.024, 0.206, 0, Math.cos(a) * 0.066, Math.sin(a) * 0.066, 7).tube("accent", 0.017, 0.21, 0, Math.cos(a) * 0.066, Math.sin(a) * 0.066, 6).box("paint", 0.12, 0.02, 0.02, 0.03, Math.cos(a + 0.52) * 0.1, Math.sin(a + 0.52) * 0.1); }
    } },
  },
  // Minigun: sete canos, um por raio do leme, que gira junto.
  kubernetes: {
    paint: "#326ce5", shade: "#a9b9d6",
    body(p) {
      grip(p);
      p.prism("paint", [[-0.22, -0.02], [-0.14, -0.09], [0.16, -0.1], [0.26, -0.02], [0.26, 0.12], [0.14, 0.16], [-0.14, 0.15], [-0.22, 0.09]], 0.24, 0, 0.045).tube("white", 0.15, 0.06, 0.28, 0.05, 0, 14);
      // Motor à vista na traseira, com o leme.
      p.tube("dark", 0.085, 0.06, -0.24, 0.035, 0, 14).ring("white", 0.07, 0.012, -0.275, 0.035, 0, 14, true).tube("glow", 0.022, 0.02, -0.275, 0.035, 0, 7);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + Math.PI / 2; rod(p, "white", 0.008, 0.008, [-0.275, 0.035, 0], [-0.275, 0.035 + Math.sin(a) * 0.095, Math.cos(a) * 0.095], 4); }
      for (const s of [-1, 1]) {
        // Heptágono do logo nas laterais.
        disc(p, "white", 0.09, 0.02, 0.03, 0.035, s * 0.122, 7); disc(p, "paint", 0.073, 0.026, 0.03, 0.035, s * 0.122, 7); disc(p, "glow", 0.022, 0.032, 0.03, 0.035, s * 0.122, 7);
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + Math.PI / 2; rod(p, "white", 0.007, 0.007, [0.03, 0.035, s * 0.137], [0.03 + Math.cos(a) * 0.06, 0.035 + Math.sin(a) * 0.06, s * 0.137], 4); }
      }
      // Alça em cima e caixa de munição embaixo.
      rod(p, "dark", 0.045, 0.03, [0.3, -0.06, -0.08], [0.32, -0.14, -0.12], 7);
      p.prism("dark", [[0.08, -0.32], [0.28, -0.32], [0.28, -0.09], [0.08, -0.09]], 0.2, 0, 0.02).box("accent", 0.21, 0.03, 0.206, 0.18, -0.15, 0).box("glow", 0.02, 0.09, 0.02, 0.285, -0.23, 0);
    },
    spin: { at: [0, 0.05, 0], axis: "x", make(p) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2, y = Math.cos(a), z = Math.sin(a);
        p.tube("shade", 0.024, 0.74, 0.67, y * 0.078, z * 0.078, 7).tube("dark", 0.014, 0.012, 1.042, y * 0.078, z * 0.078, 6);
        rod(p, "white", 0.012, 0.012, [0.86, y * 0.03, z * 0.03], [0.86, y * 0.215, z * 0.215], 5);
      }
      p.tube("dark", 0.1, 0.035, 0.44, 0, 0, 14).tube("accent", 0.103, 0.03, 0.99, 0, 0, 14).ring("white", 0.165, 0.02, 0.86, 0, 0, 14, true).tube("glow", 0.03, 0.68, 0.67, 0, 0, 7);
    } },
  },
  // Lança-chamas: a tocha do logo na boca e dois tanques atrás.
  prometheus: {
    paint: "#e6522c", shade: "#59616d",
    body(p) {
      grip(p);
      p.prism("shade", [[-0.3, -0.02], [0.24, -0.05], [0.32, 0.02], [0.32, 0.11], [0.2, 0.15], [-0.26, 0.15], [-0.32, 0.08]], 0.15, 0, 0.03);
      for (const s of [-1, 1]) {
        p.tube("paint", 0.075, 0.36, -0.16, 0.19, s * 0.083, 10).ball("paint", 0.075, -0.34, 0.19, s * 0.083).ball("paint", 0.075, 0.02, 0.19, s * 0.083).tube("white", 0.078, 0.035, -0.1, 0.19, s * 0.083, 10).tube("dark", 0.025, 0.05, 0.1, 0.19, s * 0.083, 7);
        rod(p, "dark", 0.016, 0.016, [0.12, 0.19, s * 0.083], [0.36, 0.1, s * 0.05], 6);
      }
      p.tube("shade", 0.055, 0.42, 0.5, 0.05, 0, 10).tube("paint", 0.085, 0.24, 0.5, 0.05, 0, 10);
      for (let i = 0; i < 3; i++) p.tube("dark", 0.088, 0.02, 0.43 + i * 0.07, 0.05, 0, 10);
      // Boca em copa, como a da tocha.
      p.add("white", new CylinderGeometry(0.13, 0.065, 0.15, 10).rotateZ(-Math.PI / 2), 0.78, 0.05, 0).tube("dark", 0.1, 0.012, 0.858, 0.05, 0, 10).tube("glow", 0.06, 0.02, 0.862, 0.05, 0, 8);
      rod(p, "shade", 0.013, 0.013, [0.6, -0.04, 0], [0.86, -0.1, 0], 6); p.ball("glow", 0.026, 0.885, -0.09, 0, 1.4, 1, 1);
      // Manômetro voltado para quem segura.
      p.tube("white", 0.05, 0.03, -0.02, 0.3, 0, 12).tube("dark", 0.04, 0.012, -0.037, 0.3, 0, 12).box("glow", 0.01, 0.036, 0.01, -0.046, 0.314, 0);
    },
  },
  // Marreta: os blocos do logo formam a cabeça, na ponta de um cabo longo.
  terraform: {
    paint: "#7b42bc", shade: "#4b2a7a",
    body(p) {
      rod(p, "dark", 0.034, 0.03, [-0.14, -0.42, 0], [0.26, 0.62, 0], 8);
      for (let i = 0; i < 4; i++) { const k = i * 0.055; rod(p, "accent", 0.042, 0.042, [-0.08 + k * 0.385, -0.27 + k, 0], [-0.072 + k * 0.385, -0.25 + k, 0], 8); }
      p.ball("accent", 0.05, -0.14, -0.43, 0);
      // Quatro losangos: três na frente e o quarto atrás, como no logo.
      const slab = (slot: Slot, x: number, y: number, z: number, w: number) => p.prism(slot, [[x, y], [x + 0.19, y + 0.07], [x + 0.19, y + 0.28], [x, y + 0.21]], w, z, 0.022);
      slab("paint", 0.02, 0.5, 0, 0.27); slab("accent", 0.23, 0.575, 0, 0.27); slab("paint", 0.44, 0.65, 0, 0.27); slab("shade", -0.19, 0.425, 0, 0.27);
      p.prism("glow", [[0.2, 0.6], [0.24, 0.614], [0.24, 0.8], [0.2, 0.786]], 0.24, 0, 0.008).prism("glow", [[0.41, 0.675], [0.45, 0.689], [0.45, 0.875], [0.41, 0.861]], 0.24, 0, 0.008).box("white", 0.02, 0.18, 0.22, 0.65, 0.83, 0);
    },
  },
};
/** Onde a mão de apoio segura cada arma. */
export const SUPPORT: Record<WeaponId, P3> = { go: [0.3, -0.09, -0.04], rust: [0.43, -0.12, -0.03], lambda: [0.44, -0.1, -0.02], docker: [0.36, -0.14, -0.05], otel: [0.42, -0.1, -0.03], python: [0.03, -0.22, -0.05], kubernetes: [0.32, -0.15, -0.13], prometheus: [0.5, -0.07, -0.03], terraform: [-0.1, -0.35, -0.02] };
export type Gun = { root: Group; glow: MeshBasicMaterial; /** Move as peças: força do coice, de 0 a 1, e o tempo. */ move(kick: number, dt: number): void; dispose(): void };
/** As armas são iguais para todos: a geometria é feita uma vez. */
const cast = new Map<WeaponId, { body: Group; spin?: Group; slide?: Group }>(), steel = solid();
function partsOf(id: WeaponId) {
  let c = cast.get(id);
  if (!c) {
    const b = GUNS[id], paints = { paint: b.paint, shade: b.shade, accent: WEAPONS[id].accent, dark: "#252d37", white: b.white ?? "#f4f8fa" }, none = new MeshBasicMaterial();
    const make = (f: (p: Parts) => void) => { const g = bake(f, paints, steel, none); g.children.forEach((m) => { m.userData.shared = true; }); return g; };
    cast.set(id, c = { body: make(b.body), spin: b.spin && make(b.spin.make), slide: b.slide && make(b.slide) });
  }
  return c;
}
export function buildGun(id: WeaponId): Gun {
  const b = GUNS[id], c = partsOf(id), glow = new MeshBasicMaterial({ color: new Color(WEAPONS[id].accent).multiplyScalar(1.8), toneMapped: false });
  const copy = (g: Group) => { const n = g.clone(); for (const m of n.children as Mesh[]) if (m.material !== steel) m.material = glow; return n; };
  const root = copy(c.body), spin = c.spin && copy(c.spin), slide = c.slide && copy(c.slide);
  if (spin) { spin.position.set(...b.spin!.at); root.add(spin); }
  if (slide) root.add(slide);
  let speed = 0;
  return {
    root, glow,
    move(kick, dt) {
      speed = Math.max(speed * Math.exp(-dt * 3.5), kick > (id === "kubernetes" ? 0.05 : 0.2) ? (({ go: 26, kubernetes: 34, docker: 5 } as Partial<Record<WeaponId, number>>)[id] ?? 9) * Math.min(1, kick * (id === "kubernetes" ? 4 : 2)) : 0);
      if (spin) spin.rotation[b.spin!.axis] += speed * dt;
      if (slide) slide.position.x = -Math.min(1, kick) * 0.13;
    },
    dispose() { glow.dispose(); },
  };
}
/** Mão fechada em volta de um punho, com a manga até o ombro. */
function hand(p: Parts, at: P3, elbow: P3, side: number) {
  const [x, y, z] = at, mid: P3 = [x + (elbow[0] - x) * 0.3, y + (elbow[1] - y) * 0.3, z + (elbow[2] - z) * 0.3], cuff: P3 = [x + (elbow[0] - x) * 0.17, y + (elbow[1] - y) * 0.17, z + (elbow[2] - z) * 0.17];
  p.ball("dark", 0.085, x - 0.03, y - 0.02, z + side * 0.03, 1.1, 1.05, 0.9);
  for (let i = 0; i < 3; i++) p.box("dark", 0.07, 0.042, 0.13, x + 0.045, y + 0.045 - i * 0.05, z - side * 0.005);
  p.box("shade", 0.075, 0.03, 0.05, x - 0.03, y + 0.045, z + side * 0.07);
  rod(p, "dark", 0.055, 0.06, at, cuff, 8); rod(p, "glow", 0.084, 0.086, cuff, [cuff[0] + (elbow[0] - x) * 0.025, cuff[1] + (elbow[1] - y) * 0.025, cuff[2] + (elbow[2] - z) * 0.025], 8);
  rod(p, "shade", 0.08, 0.1, cuff, mid, 8); rod(p, "paint", 0.112, 0.15, mid, elbow, 8);
}
/** Braços de quem joga, na cor escolhida. Referencial da arma: a frente é +x. */
export function buildArm(): { root: Group; support: Group; setColor(c: string): void } {
  const paint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.3, flatShading: true }), shade = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.45, flatShading: true });
  const dark = new MeshStandardMaterial({ color: "#2b343f", roughness: 0.7, metalness: 0.2, flatShading: true }), glow = new MeshBasicMaterial({ toneMapped: false });
  const make = (f: (p: Parts) => void) => { const p = new Parts(); f(p); return p.build({ paint, shade, accent: paint, glow, dark, white: whiteMat }); };
  const root = make((p) => hand(p, [-0.05, -0.15, 0], [-1.1, -0.95, 0.22], 1)), support = make((p) => hand(p, [0, 0, 0], [-1, -0.95, -0.55], -1));
  root.add(support);
  return { root, support, setColor(c) { paint.color.set(c); shade.color.set(c).lerp(new Color("#10151b"), 0.55); glow.color.set(c).lerp(new Color("#ffffff"), 0.12).multiplyScalar(1.4); } };
}
const free = (g: Group) => g.traverse((o) => { if (o instanceof Mesh && !o.userData.shared) o.geometry.dispose(); });

/** Quatro personagens; a cor do jogador define qual. A base do pescoço é a origem. */
const HEADS: ((p: Parts) => void)[] = [
  // Terminal: um monitor antigo com o prompt no lugar dos olhos.
  (p) => {
    p.prism("paint", [[-0.24, 0.05], [0.17, 0.02], [0.22, 0.06], [0.22, 0.42], [0.16, 0.46], [-0.16, 0.42], [-0.26, 0.32]], 0.56, 0, 0.05).box("dark", 0.03, 0.31, 0.47, 0.268, 0.24, 0);
    // O prompt: um sinal de maior e o cursor.
    rod(p, "glow", 0.02, 0.02, [0.288, 0.34, 0.14], [0.288, 0.255, 0.05], 5); rod(p, "glow", 0.02, 0.02, [0.288, 0.255, 0.05], [0.288, 0.17, 0.14], 5);
    p.box("glow", 0.02, 0.035, 0.14, 0.288, 0.17, -0.09);
    for (const s of [-1, 1]) disc(p, "shade", 0.08, 0.05, -0.04, 0.23, s * 0.3, 8);
    rod(p, "dark", 0.014, 0.01, [-0.1, 0.43, 0.1], [-0.16, 0.6, 0.2], 5); rod(p, "dark", 0.014, 0.01, [-0.1, 0.43, -0.1], [-0.16, 0.6, -0.2], 5);
    p.ball("glow", 0.03, -0.16, 0.61, 0.2).ball("glow", 0.03, -0.16, 0.61, -0.2);
  },
  // Timoneiro: capacete de sete lados com o leme na testa.
  (p) => {
    p.drum("paint", 0.25, 0.31, 0.3, 0, 0.17, 0, 7).drum("paint", 0.12, 0.25, 0.13, 0, 0.385, 0, 7).drum("white", 0.325, 0.325, 0.05, 0, 0.045, 0, 7);
    p.prism("dark", [[0.12, 0.1], [0.31, 0.1], [0.3, 0.27], [0.12, 0.27]], 0.42, 0, 0.03);
    for (const s of [-1, 1]) p.box("glow", 0.02, 0.1, 0.075, 0.345, 0.185, s * 0.1);
    p.ring("white", 0.085, 0.018, 0.22, 0.37, 0, 7, true).tube("glow", 0.03, 0.05, 0.22, 0.37, 0, 7);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + Math.PI / 2; rod(p, "white", 0.012, 0.012, [0.22, 0.37 + Math.sin(a) * 0.03, Math.cos(a) * 0.03], [0.22, 0.37 + Math.sin(a) * 0.125, Math.cos(a) * 0.125], 5); }
  },
  // Gopher: redondo, olhos enormes e dentes.
  (p) => {
    p.ball("paint", 0.3, 0, 0.21, 0, 0.92, 0.86, 1);
    for (const s of [-1, 1]) p.ball("paint", 0.085, -0.02, 0.44, s * 0.19).ball("shade", 0.045, 0.045, 0.44, s * 0.19).ball("white", 0.115, 0.2, 0.28, s * 0.115).ball("dark", 0.052, 0.292, 0.285, s * 0.1).ball("glow", 0.016, 0.335, 0.31, s * 0.085);
    p.ball("white", 0.075, 0.26, 0.15, 0, 0.8, 0.65, 1.3).ball("dark", 0.036, 0.315, 0.18, 0, 1, 0.8, 1.3).box("white", 0.03, 0.07, 0.036, 0.29, 0.085, -0.02).box("white", 0.03, 0.07, 0.036, 0.29, 0.085, 0.02);
  },
  // Caranguejo: casco baixo, espinhos e olhos em hastes.
  (p) => {
    p.prism("paint", [[-0.24, 0.05], [0.2, 0.03], [0.28, 0.14], [0.18, 0.27], [-0.1, 0.3], [-0.27, 0.2]], 0.62, 0, 0.07).prism("shade", [[-0.2, 0.0], [0.2, 0.0], [0.24, 0.08], [-0.22, 0.08]], 0.5, 0, 0.03);
    for (let i = -2; i <= 2; i++) p.drum("paint", 0.004, 0.05, 0.11, -0.05, 0.335 - Math.abs(i) * 0.018, i * 0.12, 5);
    for (const s of [-1, 1]) {
      rod(p, "shade", 0.028, 0.024, [0.14, 0.24, s * 0.11], [0.2, 0.36, s * 0.08], 6);
      p.ball("white", 0.075, 0.21, 0.4, s * 0.085).ball("dark", 0.038, 0.268, 0.405, s * 0.078).ball("glow", 0.012, 0.302, 0.422, s * 0.072);
      rod(p, "shade", 0.04, 0.03, [-0.05, 0.12, s * 0.28], [0.02, 0.24, s * 0.4], 6);
      claw(p, "paint", 0.0, 0.3, s * 0.42, 0.27, 0.09);
    }
    p.box("dark", 0.03, 0.03, 0.2, 0.345, 0.12, 0);
  },
];
const headOf = (color: string) => { const i = COLORS.indexOf(color); return (i < 0 ? 0 : i) % HEADS.length; };

export type Robot = TankModel & {
  /** `pitch` da mira, fase e força do passo. */
  pose(o: { pitch: number; phase: number; stride: number; air: number; weapon: WeaponId; kick: number; dt: number }): void;
};
export function buildRobot(color: string, level = 1): Robot {
  const body0 = solid(), glow = new MeshBasicMaterial({ color: new Color(color).lerp(new Color("#ffffff"), 0.12).multiplyScalar(1.5), toneMapped: false });
  const paints = { paint: color, accent: color, shade: new Color(color).lerp(new Color("#10151b"), 0.62), dark: darkMat.color, white: "#eef3f6" };
  const make = (f: (p: Parts) => void) => bake(f, paints, body0, glow);

  const torso = make((p) => {
    // Cintura estreita, peito largo e um núcleo de sete lados, como o do Kubernetes.
    p.drum("dark", 0.17, 0.2, 0.16, 0, 0.7, 0, 8).drum("shade", 0.24, 0.19, 0.08, 0, 0.64, 0, 8);
    p.prism("paint", [[-0.17, 0.76], [0.16, 0.76], [0.27, 0.98], [0.23, 1.16], [0.1, 1.22], [-0.16, 1.22], [-0.24, 1.0]], 0.52, 0, 0.06);
    p.prism("white", [[0.12, 0.8], [0.2, 0.8], [0.32, 0.98], [0.28, 1.13], [0.18, 1.13]], 0.36, 0, 0.03).tube("dark", 0.115, 0.05, 0.335, 0.99, 0, 7).tube("glow", 0.075, 0.06, 0.345, 0.99, 0, 7);
    for (const s of [-1, 1]) p.box("shade", 0.2, 0.13, 0.06, 0.02, 0.66, s * 0.23).ball("shade", 0.12, 0, 1.11, s * 0.33).prism("paint", [[-0.15, 1.1], [0.15, 1.1], [0.12, 1.24], [-0.1, 1.27]], 0.2, s * 0.38, 0.03).box("white", 0.2, 0.025, 0.05, 0, 1.12, s * 0.485);
    // Mochila: um rack de servidores.
    p.prism("shade", [[-0.44, 0.74], [-0.2, 0.74], [-0.2, 1.24], [-0.4, 1.24], [-0.44, 1.18]], 0.4, 0, 0.025);
    for (let i = 0; i < 4; i++) p.box("dark", 0.03, 0.08, 0.34, -0.468, 0.81 + i * 0.108, 0).box("glow", 0.02, 0.022, 0.035, -0.485, 0.81 + i * 0.108, -0.12 + (i % 2) * 0.05).box("glow", 0.02, 0.022, 0.1, -0.485, 0.81 + i * 0.108, 0.08);
    p.drum("dark", 0.12, 0.14, 0.08, 0, 1.24, 0, 8);
    // Cada versão acrescenta uma peça.
    if (level >= 2) for (const s of [-1, 1]) p.prism("glow", [[-0.1, 1.27], [0.1, 1.24], [0.1, 1.27], [-0.1, 1.31]], 0.1, s * 0.4, 0.01);
    if (level >= 3) for (const s of [-1, 1]) p.tube("dark", 0.07, 0.24, -0.5, 0.86, s * 0.15).tube("shade", 0.08, 0.05, -0.6, 0.86, s * 0.15).tube("glow", 0.05, 0.03, -0.63, 0.86, s * 0.15);
    if (level >= 4) p.ring("glow", 0.32, 0.025, -0.1, 1.95, 0, 7);
  });
  const head = make(HEADS[headOf(color)]);
  head.position.y = 1.27;
  const leg = (s: number) => {
    const g = make((p) => {
      rod(p, "dark", 0.075, 0.065, [0, 0, 0], [0.02, -0.28, 0]);
      p.ball("shade", 0.085, 0.03, -0.29, 0).prism("paint", [[-0.09, -0.54], [0.1, -0.54], [0.13, -0.32], [0.06, -0.26], [-0.07, -0.28]], 0.19, 0, 0.03);
      p.prism("shade", [[-0.15, -0.66], [0.22, -0.66], [0.23, -0.6], [0.1, -0.5], [-0.12, -0.5]], 0.23, 0, 0.03).prism("white", [[0.1, -0.645], [0.255, -0.645], [0.25, -0.59], [0.14, -0.55]], 0.19, 0, 0.02).box("glow", 0.012, 0.09, 0.05, 0.12, -0.4, 0);
    });
    g.position.set(0, 0.67, s * 0.15);
    return g;
  };
  const legs = [leg(-1), leg(1)];
  const arm = (p: Parts, side: number, elbow: P3, palm: P3) => {
    rod(p, "dark", 0.065, 0.06, [0, 0, side * 0.36], elbow);
    p.ball("shade", 0.08, ...elbow);
    rod(p, "paint", 0.1, 0.075, elbow, [elbow[0] + (palm[0] - elbow[0]) * 0.8, elbow[1] + (palm[1] - elbow[1]) * 0.8, elbow[2] + (palm[2] - elbow[2]) * 0.8]);
    p.ball("dark", 0.085, ...palm);
  };
  const arms = make((p) => arm(p, 1, [0.12, -0.24, 0.38], [0.4, -0.16, 0.18]));
  arms.position.y = 1.1;
  const at: P3 = [0.45, -0.02, 0.18];
  // Cada arma só é montada na primeira vez em que aparece na mão.
  const guns = new Map<WeaponId, Gun & { set: Group }>();
  const held = (id: WeaponId) => {
    let e = guns.get(id);
    if (!e) {
      const g = buildGun(id), k = SUPPORT[id], hold = make((p) => arm(p, -1, [0.24, -0.27, -0.3], [at[0] + k[0] * 0.7, at[1] + k[1], at[2] + k[2]]));
      g.root.position.set(...at);
      const set = new Group();
      set.add(g.root, hold);
      arms.add(set);
      guns.set(id, e = { ...g, set });
    }
    return e;
  };
  const root = new Group(), body = new Group(), turret = new Group();
  body.add(...legs);
  turret.add(torso, head, arms);
  root.add(body, turret);
  let ghost = false;
  const own = [body0, glow];
  const model: Robot = {
    root, body, turret,
    // A cor faz parte da malha: outra cor é outro robô.
    setColor() {},
    flash(k) { body0.emissive.setScalar(k); },
    ghost(on) { if (on === ghost) return; ghost = on; for (const m of own) { m.transparent = on; m.opacity = on ? 0.45 : 1; m.needsUpdate = true; } },
    pose(o) {
      const s = Math.sin(o.phase) * o.stride * 0.85;
      legs[0].rotation.z = o.air ? 0.5 : s;
      legs[1].rotation.z = o.air ? -0.35 : -s;
      const bob = Math.abs(Math.cos(o.phase)) * o.stride * 0.05;
      turret.position.y = bob;
      head.rotation.z = o.pitch * 0.7;
      arms.rotation.z = o.pitch - (WEAPONS[o.weapon].arc ? o.kick * 0.9 : 0);
      arms.position.x = -o.kick * 0.08;
      const gun = held(o.weapon);
      for (const g of guns.values()) g.set.visible = g === gun;
      gun.move(o.kick, o.dt);
    },
    dispose() { free(root); for (const m of own) m.dispose(); for (const g of guns.values()) g.dispose(); },
  };
  model.pose({ pitch: 0, phase: 0, stride: 0, air: 0, weapon: "go", kick: 0, dt: 0 });
  return model;
}
