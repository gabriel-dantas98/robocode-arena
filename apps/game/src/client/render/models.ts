/** Modelos gerados por código. Tudo aponta para +x; a frente do tanque é +x. */
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, Shape, TorusGeometry, type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ClassId, PickupKind } from "../../shared/content";

type Slot = "paint" | "shade" | "dark" | "glow";
class Parts {
  private geo: Record<Slot, BufferGeometry[]> = { paint: [], shade: [], dark: [], glow: [] };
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
  // Cunha baixa, aletas traseiras e canhão duplo.
  segfault(b, t) {
    tracks(b, 1.75, 0.42, 0.34, 0.66, 4);
    b.prism("paint", [[-0.85, 0.2], [0.5, 0.2], [1.12, 0.32], [0.35, 0.62], [-0.8, 0.72]], 1.0);
    b.prism("shade", [[-0.95, 0.5], [-0.55, 0.62], [-0.8, 1.12], [-1.12, 1.12]], 0.1, 0.42, 0.02);
    b.prism("shade", [[-0.95, 0.5], [-0.55, 0.62], [-0.8, 1.12], [-1.12, 1.12]], 0.1, -0.42, 0.02);
    b.box("glow", 0.06, 0.12, 0.62, -0.9, 0.46, 0);
    b.box("glow", 0.5, 0.03, 0.06, 0.55, 0.57, 0.3).box("glow", 0.5, 0.03, 0.06, 0.55, 0.57, -0.3);
    t.prism("paint", [[-0.5, 0.68], [0.42, 0.68], [0.3, 0.86], [-0.3, 1.0], [-0.55, 0.92]], 0.66);
    for (const z of [-0.16, 0.16]) t.tube("dark", 0.075, 0.8, 0.72, 0.8, z).tube("glow", 0.085, 0.06, 1.1, 0.8, z);
    t.box("glow", 0.18, 0.05, 0.3, -0.1, 0.96, 0);
  },
  // Casco em camadas empilhadas e canhão muito longo.
  stackoverflow(b, t) {
    tracks(b, 2.1, 0.5, 0.36, 0.74, 5);
    b.prism("paint", [[-1.0, 0.22], [0.95, 0.22], [1.12, 0.42], [0.85, 0.6], [-1.0, 0.6]], 1.14);
    for (let i = 0; i < 3; i++) b.box(i % 2 ? "shade" : "paint", 0.62 - i * 0.08, 0.1, 1.0 - i * 0.16, -0.62 - i * 0.03, 0.7 + i * 0.13, 0);
    b.box("glow", 0.05, 0.05, 0.8, 1.05, 0.46, 0);
    b.box("glow", 1.0, 0.03, 0.05, 0.15, 0.62, 0.44).box("glow", 1.0, 0.03, 0.05, 0.15, 0.62, -0.44);
    t.drum("paint", 0.42, 0.52, 0.34, 0.12, 0.84, 0, 6);
    t.drum("shade", 0.26, 0.34, 0.12, 0.08, 1.06, 0, 6);
    t.tube("dark", 0.085, 1.6, 1.2, 0.86, 0).tube("shade", 0.13, 0.5, 0.72, 0.86, 0).tube("dark", 0.13, 0.2, 1.95, 0.86, 0, 6);
    t.tube("glow", 0.142, 0.05, 1.84, 0.86, 0, 6).drum("glow", 0.1, 0.1, 0.04, 0.08, 1.14, 0, 6);
    t.box("dark", 0.02, 0.6, 0.02, -0.25, 1.25, 0.22);
  },
  // Monólito largo com placas remendadas, propositalmente assimétrico.
  techdebt(b, t) {
    tracks(b, 2.6, 0.68, 0.5, 0.92, 6);
    b.prism("paint", [[-1.2, 0.28], [1.1, 0.28], [1.38, 0.6], [1.0, 0.92], [-1.2, 0.92]], 1.4);
    b.box("shade", 0.7, 0.1, 0.5, 0.5, 0.96, 0.4, 0.08).box("shade", 0.55, 0.12, 0.6, -0.8, 0.97, -0.35, -0.12);
    b.box("shade", 1.1, 0.34, 0.08, 0.1, 0.62, 1.2).box("shade", 0.7, 0.4, 0.08, -0.4, 0.6, -1.2).box("shade", 0.5, 0.3, 0.08, 0.6, 0.6, -1.2);
    b.box("dark", 0.22, 0.4, 0.22, -1.1, 1.1, 0.5).box("dark", 0.22, 0.26, 0.22, -1.1, 1.05, 0.2);
    b.box("glow", 0.06, 0.12, 0.34, 1.3, 0.66, 0.42).box("glow", 0.06, 0.12, 0.34, 1.3, 0.66, -0.42);
    t.prism("paint", [[-0.8, 0.96], [0.55, 0.96], [0.72, 1.16], [0.5, 1.46], [-0.8, 1.4]], 1.12);
    t.box("shade", 0.5, 0.08, 0.6, -0.3, 1.47, 0.12, 0.1).drum("dark", 0.17, 0.2, 0.16, 0.12, 1.52, -0.28);
    t.tube("dark", 0.21, 0.85, 0.98, 1.2, 0, 8).tube("shade", 0.28, 0.3, 1.36, 1.2, 0, 8).tube("glow", 0.29, 0.06, 1.24, 1.2, 0, 8);
  },
};

export type TankModel = {
  root: Group; body: Group; turret: Group;
  setColor(c: string): void;
  /** 0 = normal, 1 = branco total: usado ao levar dano. */
  flash(k: number): void;
  dispose(): void;
};
const darkMat = new MeshStandardMaterial({ color: "#161b21", roughness: 0.75, metalness: 0.3, flatShading: true });

export function buildTank(cls: ClassId, color: string): TankModel {
  const paint = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.35, flatShading: true });
  const shade = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.45, flatShading: true });
  const glow = new MeshBasicMaterial({ toneMapped: false });
  const mats = { paint, shade, dark: darkMat, glow };
  const b = new Parts(), t = new Parts();
  BUILD[cls](b, t);
  const body = b.build(mats), turret = t.build(mats), root = new Group();
  root.add(body, turret);
  const model: TankModel = {
    root, body, turret,
    setColor(c) {
      paint.color.set(c);
      shade.color.set(c).lerp(new Color("#10151b"), 0.62);
      glow.color.set(c).lerp(new Color("#ffffff"), 0.35).multiplyScalar(2.2);
    },
    flash(k) { paint.emissive.setScalar(k); shade.emissive.setScalar(k * 0.8); },
    dispose() {
      root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      paint.dispose(); shade.dispose(); glow.dispose();
    },
  };
  model.setColor(color);
  return model;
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
