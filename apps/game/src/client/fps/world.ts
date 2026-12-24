/** Cenário em 3D do cluster: cada caixa da simulação vira um bloco com textura em metros. */
import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RingGeometry, SphereGeometry, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WEAPONS, type FpsMap, type Solid } from "../../shared/fps/content";
import { canvas, font, seeded } from "../render/world";
import { FPS_THEMES } from "./themes";
import { buildGun, type Gun } from "./models";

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
const TILE: Record<Solid["mat"], number> = { wall: 4, deck: 2, step: 2, rack: 2, pod: 1.3, rail: 1, core: 3.5, roof: 4 };
export class FpsWorld {
  readonly group = new Group();
  private guns: { root: Group; gun: Gun | null; ring: Mesh }[] = [];
  private pads: Mesh[] = [];
  private sky: Mesh;
  private time = 0;

  constructor(readonly map: FpsMap) {
    const { hw, hd } = map, g = this.group;
    const bright = { roughness: 0.75, metalness: 0.15 };
    const theme = FPS_THEMES[map.id], floor = canvas(1024, 1024, (c) => theme.floor(c, seeded(5)));
    floor.wrapS = floor.wrapT = RepeatWrapping;
    floor.repeat.set((hw * 2) / 16, (hd * 2) / 16);
    const ground = new Mesh(new PlaneGeometry(hw * 2, hd * 2).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: floor, ...bright }));
    ground.receiveShadow = true;
    g.add(ground);

    for (const mat of Object.keys(TILE) as Solid["mat"][]) {
      const list = map.solids.filter((s) => s.mat === mat);
      if (!list.length) continue;
      const map2 = theme.tex[mat]();
      map2.wrapS = map2.wrapT = RepeatWrapping;
      const m = new Mesh(mergeGeometries(list.map((s) => block(s, TILE[mat], mat === "pod" || mat === "core"))), new MeshStandardMaterial({ map: map2, ...bright, ...((mat === "rack" || mat === "roof") && { emissiveMap: map2, emissive: "#ffffff", emissiveIntensity: mat === "roof" ? 0.5 : 0.35 }) }));
      // O teto deixa a luz passar: sem isso, o mapa fechado ficaria escuro.
      m.castShadow = m.receiveShadow = mat !== "roof";
      g.add(m);
    }
    // Filetes de luz nas bordas dos andares: mostram onde o piso acaba.
    const trims = map.solids.filter((s) => s.mat === "deck").flatMap((s) => {
      const y = s.y1 - 0.09, w = s.x1 - s.x0, d = s.z1 - s.z0, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      return [[w, 0.03, cx, s.z0 - 0.012], [w, 0.03, cx, s.z1 + 0.012], [0.03, d, s.x0 - 0.012, cz], [0.03, d, s.x1 + 0.012, cz]].map(([a, b, x, z]) => new BoxGeometry(a, 0.07, b).translate(x, y, z));
    });
    g.add(new Mesh(mergeGeometries(trims), new MeshBasicMaterial({ color: theme.trim })));

    const sky = canvas(1024, 512, (c) => {
      const grad = c.createLinearGradient(0, 0, 0, 512);
      [0, 0.36, 0.5, 1].forEach((at, i) => grad.addColorStop(at, theme.sky[i]));
      c.fillStyle = grad; c.fillRect(0, 0, 1024, 512);
      theme.far(c, seeded(9));
    });
    this.sky = new Mesh(new SphereGeometry(110, 32, 16), new MeshBasicMaterial({ map: sky, side: BackSide, fog: false, depthWrite: false, toneMapped: false }));
    g.add(this.sky);

    for (const l of map.labels) {
      const t = canvas(512, 160, (c) => { c.font = font(Math.min(120, 850 / l.text.length)); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = theme.label; c.fillText(l.text, 256, 86); });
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
      } else { gun = buildGun(p.kind); gun.root.scale.setScalar(1.5); gun.root.position.x = p.kind === "lambda" ? -0.5 : -0.35; root.add(gun.root); }
      const ring = new Mesh(new RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, side: DoubleSide }));
      ring.position.set(p.x, p.y + 0.03, p.z);
      root.position.set(p.x, p.y + 1, p.z);
      g.add(root, ring);
      this.guns.push({ root, gun, ring });
    }
  }
  dispose() {
    for (const p of this.guns) p.gun?.dispose();
    this.group.traverse((o) => {
      if (!(o instanceof Mesh) || o.userData.shared) return;
      o.geometry.dispose();
      const m = o.material as MeshStandardMaterial;
      m.map?.dispose(); m.dispose();
    });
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
