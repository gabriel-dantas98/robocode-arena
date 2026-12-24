/** Modelos gerados por código. Tudo aponta para +x; a frente do tanque é +x. */
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  IcosahedronGeometry, MeshStandardMaterial, OctahedronGeometry, Shape, TorusGeometry, type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CLASSES, type ClassId, type PickupKind } from "../../shared/content";

export type Slot = "paint" | "shade" | "dark" | "glow" | "accent" | "white";
export class Parts {
  private geo: Record<Slot, BufferGeometry[]> = { paint: [], shade: [], dark: [], glow: [], accent: [], white: [] };
  add(slot: Slot, g: BufferGeometry, x = 0, y = 0, z = 0, ry = 0) {
    // Extrude não tem índice e Box tem; unir exige que todas sejam iguais.
    const n = g.index ? g.toNonIndexed() : g;
    if (ry) n.rotateY(ry);
    n.translate(x, y, z);
    n.computeVertexNormals();
    this.geo[slot].push(n);
    return this;
  }
  box(slot: Slot, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) {
    return this.add(slot, new BoxGeometry(w, h, d), x, y, z, ry);
  }
  /** Perfil lateral (x, y) extrudado ao longo de z, com chanfro. */
  prism(slot: Slot, pts: [number, number][], depth: number, z = 0, bevel = 0.06) {
    const s = new Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new ExtrudeGeometry(s, {
      depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
    });
    return this.add(slot, g, 0, 0, z - depth / 2 + bevel);
  }
  /** Cilindro deitado ao longo de x. */
  tube(slot: Slot, r: number, len: number, x: number, y: number, z: number, seg = 10) {
    const g = new CylinderGeometry(r, r, len, seg);
    g.rotateZ(Math.PI / 2);
    return this.add(slot, g, x, y, z);
  }
  drum(slot: Slot, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 8) {
    return this.add(slot, new CylinderGeometry(r0, r1, h, seg), x, y, z);
  }
  /** Bola facetada, achatada por eixo. */
  ball(slot: Slot, r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
    return this.add(slot, new IcosahedronGeometry(r, 1).scale(sx, sy, sz), x, y, z);
  }
  /** Olho com pupila voltada para a frente. */
  eye(r: number, x: number, y: number, z: number) {
    return this.ball("white", r, x, y, z).ball("dark", r * 0.55, x + r * 0.62, y + r * 0.1, z);
  }
  /** Aro deitado (eixo y) ou em pé, de frente para +x. */
  ring(slot: Slot, r: number, tube: number, x: number, y: number, z: number, seg = 7, up = false) {
    const g = new TorusGeometry(r, tube, 5, seg);
    if (up) g.rotateY(Math.PI / 2); else g.rotateX(Math.PI / 2);
    return this.add(slot, g, x, y, z);
  }
  build(mats: Record<Slot, Material>): Group {
    const g = new Group();
    for (const slot of Object.keys(this.geo) as Slot[]) {
      if (!this.geo[slot].length) continue;
      const m = new Mesh(mergeGeometries(this.geo[slot]), mats[slot]);
      m.castShadow = slot !== "glow";
      m.receiveShadow = slot !== "glow";
      g.add(m);
    }
    return g;
  }
}

const tracks = (p: Parts, len: number, h: number, w: number, z: number, wheels: number) => {
  for (const s of [-1, 1]) {
    p.prism("dark", [[-len / 2 + h * 0.4, 0], [len / 2 - h * 0.4, 0], [len / 2, h * 0.55], [len / 2 - h * 0.3, h], [-len / 2 + h * 0.3, h], [-len / 2, h * 0.55]], w, s * z);
    for (let i = 0; i < wheels; i++) {
      const g = new CylinderGeometry(h * 0.3, h * 0.3, 0.06, 8);
      g.rotateX(Math.PI / 2);
      p.add("shade", g, -len / 2 + h * 0.6 + (i * (len - h * 1.2)) / (wheels - 1), h * 0.45, s * (z + w / 2 + 0.02));
    }
  }
};

const BUILD: Record<ClassId, (b: Parts, t: Parts) => void> = {
  // Caranguejo: garras na frente, olhos em hastes e dorso em engrenagem.
  rust(b, t) {
    tracks(b, 2.3, 0.6, 0.46, 0.9, 5);
    b.prism("paint", [[-1.05, 0.26], [0.95, 0.26], [1.2, 0.55], [0.8, 0.86], [-0.9, 0.86]], 1.4);
    for (const s of [-1, 1]) {
      b.box("shade", 0.6, 0.2, 0.22, 1.2, 0.5, s * 0.86, -s * 0.35);
      b.prism("accent", [[1.35, 0.32], [1.75, 0.36], [2.05, 0.56], [1.7, 0.52], [1.98, 0.78], [1.5, 0.82], [1.3, 0.6]], 0.34, s * 0.78);
      t.tube("shade", 0.06, 0.05, 0.5, 1.28, s * 0.3).box("shade", 0.08, 0.36, 0.08, 0.42, 1.24, s * 0.3).eye(0.17, 0.44, 1.5, s * 0.3);
    }
    t.drum("paint", 0.62, 0.78, 0.36, 0, 1.02, 0, 9);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; t.box("accent", 0.2, 0.2, 0.2, Math.cos(a) * 0.74, 1.02, Math.sin(a) * 0.74, -a); }
    t.tube("dark", 0.24, 0.6, 0.86, 1.02, 0, 8).tube("glow", 0.26, 0.07, 1.14, 1.02, 0, 8);
  },
  // Esquilo: corpo redondo, olhos enormes e dois dentes.
  go(b, t) {
    tracks(b, 1.8, 0.44, 0.34, 0.66, 4);
    b.ball("paint", 0.82, 0, 0.62, 0, 1.12, 0.62, 0.86);
    b.ball("accent", 0.5, 0.42, 0.5, 0, 1, 0.55, 1).ball("accent", 0.2, -0.98, 0.72, 0);
    t.ball("paint", 0.6, 0, 1.12, 0, 1, 0.86, 1);
    for (const s of [-1, 1]) {
      t.ball("shade", 0.17, -0.12, 1.6, s * 0.4).eye(0.25, 0.42, 1.3, s * 0.27);
      t.tube("dark", 0.07, 0.6, 0.72, 0.92, s * 0.24).tube("glow", 0.08, 0.06, 1.02, 0.92, s * 0.24);
    }
    t.ball("accent", 0.16, 0.6, 1.06, 0, 1, 0.8, 1.3).box("white", 0.07, 0.2, 0.18, 0.66, 0.9, 0);
  },
  // Serpente enrolada; a cabeça é o canhão.
  python(b, t) {
    tracks(b, 2, 0.48, 0.36, 0.72, 5);
    b.prism("shade", [[-0.95, 0.24], [0.85, 0.24], [1.05, 0.42], [0.8, 0.58], [-0.95, 0.58]], 1.1);
    b.ring("paint", 0.62, 0.2, 0, 0.74, 0, 12).ring("accent", 0.46, 0.18, 0, 1.0, 0, 11);
    b.prism("accent", [[-0.7, 0.66], [-1.35, 0.5], [-1.5, 0.62], [-0.8, 0.86]], 0.2);
    t.ball("paint", 0.34, 0.1, 1.24, 0, 1.1, 0.8, 1).tube("paint", 0.19, 0.7, 0.55, 1.24, 0, 8);
    t.prism("accent", [[0.75, 1.08], [1.3, 1.1], [1.42, 1.22], [1.1, 1.42], [0.7, 1.42]], 0.52);
    t.eye(0.12, 0.98, 1.44, 0.2).eye(0.12, 0.98, 1.44, -0.2);
    t.box("glow", 0.42, 0.04, 0.06, 1.58, 1.18, 0).box("glow", 0.16, 0.04, 0.05, 1.82, 1.18, 0.05, -0.6).box("glow", 0.16, 0.04, 0.05, 1.82, 1.18, -0.05, 0.6);
  },
  // Baleia cargueira com contêineres empilhados no lombo.
  docker(b, t) {
    tracks(b, 2.4, 0.56, 0.44, 0.92, 5);
    b.prism("paint", [[-1.3, 0.3], [0.9, 0.26], [1.45, 0.52], [1.35, 0.82], [0.7, 0.94], [-1.2, 0.9]], 1.44);
    b.prism("shade", [[-1.2, 0.7], [-1.75, 1.0], [-1.85, 1.3], [-1.45, 1.16], [-1.1, 0.94]], 0.22);
    b.box("shade", 0.4, 0.08, 0.95, -1.76, 1.26, 0).eye(0.13, 1.28, 0.78, 0.5).eye(0.13, 1.28, 0.78, -0.5);
    b.box("glow", 0.06, 0.05, 0.8, 1.44, 0.5, 0);
    for (const [x, y, z, k] of [[-0.62, 1.1, 0.36, 0], [-0.62, 1.1, -0.36, 1], [-0.08, 1.1, 0.36, 1], [-0.08, 1.1, -0.36, 0], [-0.62, 1.44, 0.36, 1], [-0.62, 1.44, -0.36, 0], [-0.08, 1.44, -0.36, 1]] as const) {
      t.box(k ? "accent" : "white", 0.48, 0.3, 0.64, x, y, z);
      for (const o of [-0.13, 0, 0.13]) t.box("shade", 0.03, 0.26, 0.66, x + o, y, z);
    }
    t.drum("shade", 0.4, 0.5, 0.24, 0.52, 1.04, 0, 8).tube("dark", 0.22, 0.75, 1.05, 1.16, 0, 6).tube("glow", 0.24, 0.06, 1.38, 1.16, 0, 6);
  },
  // Timão de sete raios em pé sobre um casco naval.
  kubernetes(b, t) {
    tracks(b, 2.1, 0.5, 0.36, 0.76, 5);
    b.prism("paint", [[-1.0, 0.24], [0.9, 0.24], [1.25, 0.56], [0.7, 0.66], [-1.0, 0.72]], 1.16);
    b.box("accent", 0.6, 0.06, 1.0, -0.6, 0.74, 0).box("glow", 0.05, 0.05, 0.7, 1.16, 0.5, 0);
    t.drum("paint", 0.56, 0.62, 0.26, 0, 0.84, 0, 7).drum("accent", 0.2, 0.24, 0.3, 0, 1.1, 0, 7);
    t.ring("accent", 0.56, 0.075, 0, 1.22, 0, 14);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      t.box("white", 0.78, 0.07, 0.08, Math.cos(a) * 0.4, 1.22, Math.sin(a) * 0.4, -a);
    }
    for (const z of [-0.35, 0.35]) t.tube("dark", 0.08, 0.95, 0.78, 0.86, z).tube("glow", 0.09, 0.06, 1.24, 0.86, z);
  },
  // Blocos em losango encaixados e um morteiro apontado para cima.
  terraform(b, t) {
    tracks(b, 2, 0.5, 0.38, 0.74, 4);
    b.prism("paint", [[-0.95, 0.24], [0.9, 0.24], [1.05, 0.5], [0.8, 0.68], [-0.95, 0.68]], 1.14);
    const slab = (x: number, y: number, z: number, slot: Slot) =>
      t.prism(slot, [[x, y], [x + 0.44, y + 0.2], [x + 0.44, y + 0.64], [x, y + 0.44]], 0.3, z);
    slab(-0.82, 0.76, 0.36, "accent"); slab(-0.34, 0.76, 0.36, "paint"); slab(-0.34, 1.24, 0.36, "accent");
    slab(-0.82, 0.76, -0.36, "paint"); slab(-0.34, 0.76, -0.36, "accent"); slab(-0.34, 1.24, -0.36, "accent");
    t.drum("shade", 0.42, 0.5, 0.2, 0.2, 0.8, 0, 8);
    const pipe = (slot: Slot, r: number, len: number, d: number) => {
      const g = new CylinderGeometry(r, r, len, 8);
      g.translate(0, d, 0).rotateZ(-0.75);
      t.add(slot, g, 0.3, 0.86, 0);
    };
    pipe("dark", 0.25, 0.95, 0.5); pipe("shade", 0.3, 0.2, 0.8); pipe("glow", 0.31, 0.07, 0.66);
  },
  // Cunha baixa com um λ de pé nas costas.
  lambda(b, t) {
    tracks(b, 1.75, 0.4, 0.32, 0.64, 4);
    b.prism("paint", [[-0.85, 0.2], [0.5, 0.2], [1.2, 0.3], [0.35, 0.58], [-0.8, 0.68]], 1.0);
    b.box("glow", 0.06, 0.12, 0.62, -0.9, 0.46, 0).box("accent", 0.7, 0.05, 0.14, 0.42, 0.55, 0.3).box("accent", 0.7, 0.05, 0.14, 0.42, 0.55, -0.3);
    t.prism("paint", [[-0.5, 0.66], [0.42, 0.66], [0.3, 0.84], [-0.3, 0.96], [-0.55, 0.9]], 0.66);
    // Perna longa e perna curta do λ.
    t.prism("accent", [[-0.86, 1.86], [-0.6, 1.86], [0.1, 0.92], [-0.2, 0.92]], 0.2);
    t.prism("accent", [[-0.46, 1.42], [-0.32, 1.2], [-0.62, 0.92], [-0.9, 0.92]], 0.2);
    for (const z of [-0.18, 0, 0.18]) t.tube("dark", 0.06, 0.7, 0.68, 0.76, z).tube("glow", 0.07, 0.06, 1.02, 0.76, z);
  },
  // Tocha acesa no topo e um cano longo com luneta.
  prometheus(b, t) {
    tracks(b, 2, 0.48, 0.34, 0.7, 5);
    b.prism("paint", [[-0.95, 0.22], [0.9, 0.22], [1.08, 0.42], [0.8, 0.6], [-0.95, 0.6]], 1.08);
    b.box("glow", 0.05, 0.05, 0.7, 1.0, 0.44, 0);
    t.drum("paint", 0.44, 0.54, 0.34, 0, 0.82, 0, 8);
    t.drum("shade", 0.42, 0.22, 0.24, -0.1, 1.12, 0, 8).ring("accent", 0.42, 0.05, -0.1, 1.24, 0, 10);
    t.ball("accent", 0.32, -0.1, 1.46, 0, 0.9, 1.2, 0.9).ball("glow", 0.2, -0.1, 1.7, 0, 0.7, 1.7, 0.7);
    t.tube("dark", 0.08, 1.7, 1.2, 0.84, 0).tube("shade", 0.13, 0.5, 0.66, 0.84, 0).tube("dark", 0.13, 0.22, 2.02, 0.84, 0, 6);
    t.tube("glow", 0.142, 0.05, 1.9, 0.84, 0, 6).tube("shade", 0.08, 0.5, 0.5, 1.08, 0.2).tube("glow", 0.07, 0.04, 0.77, 1.08, 0.2);
  },
  // Um telescópio em tripé: a luneta em gomos, que alarga até a lente, é o canhão.
  otel(b, t) {
    tracks(b, 2, 0.48, 0.36, 0.72, 5);
    b.prism("paint", [[-0.95, 0.22], [0.9, 0.22], [1.06, 0.44], [0.78, 0.62], [-0.95, 0.62]], 1.1);
    b.box("glow", 0.05, 0.06, 0.6, 1.0, 0.44, 0);
    t.drum("shade", 0.5, 0.58, 0.16, 0, 0.72, 0, 10);
    for (const a of [0.7, -0.7, Math.PI]) {
      const leg = new CylinderGeometry(0.07, 0.09, 0.62, 6);
      leg.rotateZ(0.5).translate(0.2, 1.02, 0);
      t.add("dark", leg, 0, 0, 0, a);
    }
    t.ball("paint", 0.26, 0, 1.3, 0);
    // Gomos: [material, raio atrás, raio na frente, comprimento, posição no eixo].
    const tilt = 0.16;
    for (const [slot, r0, r1, len, d] of [
      ["dark", 0.17, 0.17, 0.2, -1.02], ["accent", 0.22, 0.24, 0.5, -0.7], ["shade", 0.29, 0.29, 0.1, -0.42],
      ["paint", 0.27, 0.31, 0.72, 0], ["shade", 0.37, 0.37, 0.1, 0.4], ["accent", 0.35, 0.41, 0.8, 0.84],
      ["dark", 0.48, 0.48, 0.16, 1.3], ["glow", 0.38, 0.38, 0.05, 1.38],
    ] as const) {
      const g = new CylinderGeometry(r1, r0, len, 12);
      g.translate(0, d, 0).rotateZ(-Math.PI / 2 + tilt);
      t.add(slot, g, 0.12, 1.42, 0);
    }
    t.tube("dark", 0.07, 0.5, -0.2, 1.78, 0, 8).tube("glow", 0.06, 0.04, 0.06, 1.78, 0, 8);
  },
};
/** Peças que cada versão acrescenta, na escala do tanque. */
function upgrades(b: Parts, t: Parts, level: number, r: number) {
  const k = r;
  if (level >= 2) for (const s of [-1, 1]) {
    b.prism("shade", [[-1.1 * k, 0.5], [-0.5 * k, 0.5], [-0.75 * k, 1.05], [-1.25 * k, 1.15]], 0.1, s * 0.62 * k, 0.02);
    b.box("glow", 0.5 * k, 0.05, 0.07, -0.95 * k, 1.12, s * 0.62 * k);
  }
  if (level >= 3) for (const s of [-1, 1]) {
    b.prism("accent", [[-0.75 * k, 0.4], [0.7 * k, 0.4], [0.95 * k, 0.6], [0.6 * k, 0.82], [-0.75 * k, 0.82]], 0.14, s * 1.06 * k, 0.03);
    b.box("glow", 1.1 * k, 0.06, 0.04, 0, 0.6, s * 1.16 * k);
  }
  if (level >= 4) for (let i = 0; i < 3; i++) {
    const a = Math.PI + (i - 1) * 0.55;
    t.box("glow", 0.1, 0.42, 0.1, Math.cos(a) * 0.72 * k, 1.75, Math.sin(a) * 0.72 * k).ball("accent", 0.12, Math.cos(a) * 0.72 * k, 2.04, Math.sin(a) * 0.72 * k);
  }
}

export type TankModel = {
  root: Group; body: Group; turret: Group;
  setColor(c: string): void;
  /** 0 = normal, 1 = branco total: usado ao levar dano. */
  flash(k: number): void;
  /** Translúcido: escondido, mas visível para quem pode ver. */
  ghost(on: boolean): void;
  dispose(): void;
};
export const darkMat = new MeshStandardMaterial({ color: "#161b21", roughness: 0.75, metalness: 0.3, flatShading: true });

export const whiteMat = new MeshStandardMaterial({ color: "#b9c4cd", roughness: 0.75, flatShading: true });

export function buildTank(cls: ClassId, color: string, level = 1): TankModel {
  const paint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.35, flatShading: true });
  const shade = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.45, flatShading: true });
  const accent = new MeshStandardMaterial({ color: CLASSES[cls].accent, roughness: 0.4, metalness: 0.2, flatShading: true });
  const glow = new MeshBasicMaterial({ toneMapped: false });
  const own = { paint, shade, accent, glow, dark: darkMat.clone(), white: whiteMat.clone() };
  const b = new Parts(), t = new Parts();
  BUILD[cls](b, t);
  upgrades(b, t, level, CLASSES[cls].radius);
  const body = b.build(own), turret = t.build(own), root = new Group();
  root.add(body, turret);
  let ghost = false;
  const model: TankModel = {
    root, body, turret,
    setColor(c) {
      paint.color.set(c);
      shade.color.set(c).lerp(new Color("#10151b"), 0.62);
      glow.color.set(c).lerp(new Color("#ffffff"), 0.35).multiplyScalar(2.2);
    },
    flash(k) { paint.emissive.setScalar(k); shade.emissive.setScalar(k * 0.8); accent.emissive.setScalar(k * 0.8); },
    ghost(on) {
      if (on === ghost) return;
      ghost = on;
      for (const m of Object.values(own)) { m.transparent = on; m.opacity = on ? 0.38 : 1; m.needsUpdate = true; }
    },
    dispose() {
      root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      for (const m of Object.values(own)) m.dispose();
    },
  };
  model.setColor(color);
  return model;
}

/** Pod do ReplicaSet: cápsula sobre um tripé, com um cano curto. */
export function buildPod(color: string): Group {
  const p = new Parts();
  p.drum("dark", 0.5, 0.6, 0.16, 0, 0.08, 0, 7).drum("paint", 0.4, 0.46, 0.5, 0, 0.42, 0, 7).drum("glow", 0.42, 0.42, 0.06, 0, 0.7, 0, 7);
  p.ball("paint", 0.36, 0, 0.8, 0, 1, 0.7, 1).tube("dark", 0.09, 0.6, 0.5, 0.78, 0).tube("glow", 0.1, 0.05, 0.78, 0.78, 0);
  const paint = new MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3, flatShading: true });
  const glow = new MeshBasicMaterial({ color: new Color(color).lerp(new Color("#fff"), 0.3).multiplyScalar(2), toneMapped: false });
  return p.build({ paint, glow, shade: paint, accent: paint, dark: darkMat, white: whiteMat });
}

/** Cada power-up tem uma silhueta própria, além da cor. */
export function buildPickup(kind: PickupKind, color: string): Group {
  const g = new Group();
  const mat = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.5), toneMapped: false });
  const add = (geo: BufferGeometry, x = 0, y = 0, rz = 0) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, 0);
    m.rotation.z = rz;
    g.add(m);
  };
  if (kind === "hotfix") {
    add(new BoxGeometry(0.95, 0.3, 0.3));
    add(new BoxGeometry(0.3, 0.95, 0.3));
  } else if (kind === "overclock") {
    add(new BoxGeometry(0.26, 0.75, 0.26), 0.14, 0.27, -0.45);
    add(new BoxGeometry(0.26, 0.75, 0.26), -0.14, -0.27, -0.45);
    add(new BoxGeometry(0.62, 0.2, 0.26));
  } else {
    add(new OctahedronGeometry(0.42));
    add(new TorusGeometry(0.68, 0.07, 6, 6));
  }
  return g;
}
