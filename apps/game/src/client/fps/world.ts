/** Cenário em 3D do cluster: cada caixa da simulação vira um bloco com textura em metros. */
import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RingGeometry, SphereGeometry, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WEAPONS, type FpsMap, type Solid } from "../../shared/fps/content";
import { canvas, font, helm, heptagon, seeded } from "../render/world";
import { buildGun, type Gun } from "./models";

const BLUE = "#326ce5", LIGHT = "#8fb4ff", CYAN = "#5fd4ee";
/** Caixa com a textura repetida por tamanho. Logotipos (`whole`) nunca são cortados na borda. */
function block(s: Solid, tile: number, whole: boolean): BufferGeometry {
  const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, g = new BoxGeometry(w, h, d), uv = g.attributes.uv as BufferAttribute;
  g.translate((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2);
  const n = (v: number) => (whole ? Math.max(1, Math.round(v / tile)) : v / tile);
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    uv.setXY(i, uv.getX(i) * n(face < 2 ? d : w), uv.getY(i) * n(face === 2 || face === 3 ? d : h));
  }
  return g;
}
const TILE: Record<Solid["mat"], number> = { wall: 4, deck: 2, step: 2, rack: 2, pod: 1.3, rail: 1, core: 3.5 };
const panel = (g: CanvasRenderingContext2D, n: number, base: string, line: string) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  g.strokeStyle = line; g.lineWidth = n / 64; g.strokeRect(0, 0, n, n);
};
const TEX: Record<Solid["mat"], () => Texture> = {
  wall: () => canvas(256, 256, (g) => {
    panel(g, 256, "#5b78b4", "#38507f");
    g.fillStyle = "#6c8bc9"; g.fillRect(10, 10, 236, 112); g.fillStyle = "#4f6aa3"; g.fillRect(10, 134, 236, 112);
    g.fillStyle = "#b9d0ff"; g.fillRect(10, 119, 236, 7);
    g.fillStyle = "#38507f"; for (let i = 0; i < 5; i++) g.fillRect(26, 156 + i * 14, 70, 6);
    helm(g, 196, 190, 30, "#86a5e2", 5);
  }),
  deck: () => canvas(256, 256, (g) => {
    panel(g, 256, "#a5b6d2", "#7488aa");
    g.fillStyle = "#b7c6de"; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 32 + 11, y * 32 + 13, 10, 5);
  }),
  step: () => canvas(256, 256, (g) => {
    panel(g, 256, "#c2cee0", "#8b9ab3");
    g.fillStyle = CYAN; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 9);
  }),
  rack: () => canvas(256, 256, (g) => {
    const r = seeded(11);
    panel(g, 256, "#2a374d", "#141c2a");
    for (let y = 0; y < 8; y++) {
      g.fillStyle = "#3a4a66"; g.fillRect(8, y * 32 + 4, 240, 24);
      for (let i = 0; i < 6; i++) { g.fillStyle = r() < 0.7 ? "#4ade80" : r() < 0.5 ? "#ffd43b" : "#2b3a52"; g.fillRect(20 + i * 13, y * 32 + 13, 7, 6); }
      g.fillStyle = "#55698c"; g.fillRect(120, y * 32 + 10, 112, 3); g.fillRect(120, y * 32 + 18, 112, 3);
    }
  }),
  pod: () => canvas(256, 256, (g) => {
    panel(g, 256, BLUE, "#1f4bb0");
    g.fillStyle = "#4a80f0"; g.fillRect(14, 14, 228, 228); g.fillStyle = "#2a5fd2"; g.fillRect(26, 26, 204, 204);
    g.strokeStyle = "#dfe9ff"; g.lineWidth = 9; heptagon(g, 128, 128, 74); g.stroke();
    g.fillStyle = "#dfe9ff"; g.font = font(44); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("pod", 128, 128);
  }),
  rail: () => canvas(64, 64, (g) => { panel(g, 64, "#5b6c8c", "#3a4966"); g.fillStyle = CYAN; g.fillRect(0, 0, 64, 9); }),
  core: () => canvas(512, 512, (g) => {
    panel(g, 512, "#1d3f94", "#122a68");
    g.fillStyle = "#2856c4"; g.fillRect(20, 20, 472, 472);
    helm(g, 256, 230, 170, "#ffffff", 22);
    g.fillStyle = "#ffffff"; g.font = font(44); g.textAlign = "center"; g.fillText("control plane", 256, 460);
  }),
};

export class FpsWorld {
  readonly group = new Group();
  private guns: { root: Group; gun: Gun | null; ring: Mesh }[] = [];
  private pads: Mesh[] = [];
  private sky: Mesh;
  private time = 0;

  constructor(readonly map: FpsMap) {
    const { hw, hd } = map, g = this.group;
    const bright = { roughness: 0.75, metalness: 0.15 };
    const floor = canvas(1024, 1024, (c) => {
      c.fillStyle = "#7d8798"; c.fillRect(0, 0, 1024, 1024);
      const r = seeded(5);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = ["#97a1b3", "#9da7b9", "#8f99ab"][Math.floor(r() * 3)]; c.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); }
      c.strokeStyle = "#d3def2"; c.lineWidth = 6; heptagon(c, 512, 512, 330); c.stroke();
    });
    floor.wrapS = floor.wrapT = RepeatWrapping;
    floor.repeat.set((hw * 2) / 16, (hd * 2) / 16);
    const ground = new Mesh(new PlaneGeometry(hw * 2, hd * 2).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: floor, ...bright }));
    ground.receiveShadow = true;
    g.add(ground);

    for (const mat of Object.keys(TEX) as Solid["mat"][]) {
      const list = map.solids.filter((s) => s.mat === mat);
      if (!list.length) continue;
      const map2 = TEX[mat]();
      map2.wrapS = map2.wrapT = RepeatWrapping;
      const m = new Mesh(mergeGeometries(list.map((s) => block(s, TILE[mat], mat === "pod" || mat === "core"))), new MeshStandardMaterial({ map: map2, ...bright, ...(mat === "rack" && { emissiveMap: map2, emissive: "#ffffff", emissiveIntensity: 0.35 }) }));
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    // Filetes de luz nas bordas dos andares: mostram onde o piso acaba.
    const trims = map.solids.filter((s) => s.mat === "deck").flatMap((s) => {
      const y = s.y1 - 0.09, w = s.x1 - s.x0, d = s.z1 - s.z0, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      return [[w, 0.03, cx, s.z0 - 0.012], [w, 0.03, cx, s.z1 + 0.012], [0.03, d, s.x0 - 0.012, cz], [0.03, d, s.x1 + 0.012, cz]].map(([a, b, x, z]) => new BoxGeometry(a, 0.07, b).translate(x, y, z));
    });
    g.add(new Mesh(mergeGeometries(trims), new MeshBasicMaterial({ color: CYAN })));

    // Céu: degradê com lemes distantes.
    const sky = canvas(1024, 512, (c) => {
      const grad = c.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, "#2a59c4"); grad.addColorStop(0.36, "#5d92f0"); grad.addColorStop(0.5, "#c3dbff"); grad.addColorStop(1, "#1a2c55");
      c.fillStyle = grad; c.fillRect(0, 0, 1024, 512);
      const r = seeded(9);
      for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.4})`; c.fillRect(r() * 1024, r() * 190, 2, 2); }
      for (let i = 0; i < 4; i++) helm(c, 128 + i * 256, 150, 56, "rgba(190,212,255,.30)", 8);
    });
    this.sky = new Mesh(new SphereGeometry(110, 32, 16), new MeshBasicMaterial({ map: sky, side: BackSide, fog: false, depthWrite: false, toneMapped: false }));
    g.add(this.sky);

    for (const l of map.labels) {
      const t = canvas(512, 160, (c) => { c.font = font(120); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#eaf1ff"; c.fillText(l.text, 256, 86); });
      const m = new Mesh(new PlaneGeometry(6.4, 2), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      m.position.set(l.x, l.y, l.z);
      m.rotation.y = l.turn;
      g.add(m);
    }
    for (const p of map.pads) {
      const base = new Mesh(new CylinderGeometry(0.95, 1.05, 0.08, 14), new MeshStandardMaterial({ color: "#1c2740", roughness: 0.5, metalness: 0.5 }));
      base.position.set(p.x, 0.04, p.z);
      const beam = new Mesh(new CylinderGeometry(0.8, 0.8, 2.6, 14, 1, true), new MeshBasicMaterial({ color: "#7dff8a", transparent: true, opacity: 0.16, blending: AdditiveBlending, side: DoubleSide, depthWrite: false }));
      beam.position.set(p.x, 1.38, p.z);
      const disc = new Mesh(new RingGeometry(0.42, 0.8, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#7dff8a" }));
      disc.position.set(p.x, 0.1, p.z);
      this.pads.push(disc);
      g.add(base, beam, disc);
    }
    for (const p of map.pickups) {
      const root = new Group(), color = p.kind === "health" ? "#7dff8a" : WEAPONS[p.kind].accent;
      let gun: Gun | null = null;
      if (p.kind === "health") {
        const m = new MeshBasicMaterial({ color });
        const box = new MeshStandardMaterial({ color: "#eef4f8", roughness: 0.5 });
        root.add(new Mesh(new BoxGeometry(0.62, 0.62, 0.62), box), new Mesh(new BoxGeometry(0.4, 0.14, 0.66), m), new Mesh(new BoxGeometry(0.14, 0.4, 0.66), m), new Mesh(new BoxGeometry(0.66, 0.14, 0.4), m), new Mesh(new BoxGeometry(0.66, 0.4, 0.14), m));
      } else { gun = buildGun(p.kind); gun.root.scale.setScalar(1.5); gun.root.position.x = p.kind === "lambda" ? -0.5 : -0.25; root.add(gun.root); }
      const ring = new Mesh(new RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, side: DoubleSide }));
      ring.position.set(p.x, p.y + 0.03, p.z);
      root.position.set(p.x, p.y + 1, p.z);
      g.add(root, ring);
      this.guns.push({ root, gun, ring });
    }
  }
  update(dt: number, pickups: string, eye: { x: number; y: number; z: number }) {
    this.time += dt;
    this.sky.position.set(eye.x, 0, eye.z);
    this.guns.forEach((p, i) => {
      const on = pickups[i] !== "0" && pickups[i] !== "2";
      p.ring.visible = pickups[i] !== "2";
      p.root.visible = on;
      p.ring.scale.setScalar(on ? 1 : 0.55);
      p.root.rotation.y = this.time * 1.4 + i;
      p.root.position.y = this.map.pickups[i].y + 1 + Math.sin(this.time * 2.2 + i) * 0.1;
    });
    for (const p of this.pads) p.scale.setScalar(0.85 + ((this.time * 1.2) % 1) * 0.35);
  }
}
