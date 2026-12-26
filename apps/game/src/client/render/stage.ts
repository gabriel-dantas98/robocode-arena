/** Palco da garagem e do pódio. */
import {
  Box3, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, RingGeometry, Scene, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace,
} from "three";
import type { ClassId } from "../../shared/content";
import { buildRobot } from "../fps/models";
import { buildTank, type TankModel } from "./models";
import { font } from "./world";

export type StageTank = { cls: ClassId; color: string; level?: number; robot?: boolean; name?: string };
const SPOTS = [{ x: 0, z: 0, h: 1.3, color: "#f2b705" }, { x: -3.7, z: 0.5, h: 0.8, color: "#b9c6d3" }, { x: 3.7, z: 0.5, h: 0.45, color: "#c9753d" }];

/** Texto em uma textura do tamanho dele; devolve também a proporção. */
function write(text: string, color: string, outline?: string) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, face = font(96);
  g.font = face;
  c.width = Math.ceil(g.measureText(text).width) + 32; c.height = 128;
  g.font = face; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  if (outline) { g.strokeStyle = outline; g.lineWidth = 18; g.strokeText(text, c.width / 2, 68); }
  g.fillStyle = color; g.fillText(text, c.width / 2, 68);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return { map, ratio: c.width / c.height };
}

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(34, 16 / 9, 0.5, 80);
  private models: TankModel[] = [];
  private plinths: Mesh[] = [];
  private texts: (Sprite | Mesh<PlaneGeometry, MeshBasicMaterial>)[] = [];
  private key = "";
  private podium = false;
  private time = 0;

  constructor() {
    this.scene.background = new Color("#0a1016");
    this.scene.fog = new Fog("#0a1016", 14, 34);
    this.scene.add(new HemisphereLight("#a9c8f0", "#141b22", 1.3));
    const key = new DirectionalLight("#ffffff", 2.4);
    key.position.set(5, 8, 6);
    const rim = new DirectionalLight("#2fe0c8", 2.2);
    rim.position.set(-7, 4, -6);
    const spot = new SpotLight("#ffd9b8", 220, 24, 0.5, 0.7);
    spot.position.set(0, 11, 2);
    spot.castShadow = true;
    spot.shadow.bias = -0.0005;
    this.scene.add(key, rim, spot, spot.target);
    const floor = new Mesh(new CylinderGeometry(26, 26, 0.1, 48), new MeshStandardMaterial({ color: "#141c24", roughness: 0.55, metalness: 0.4 }));
    floor.position.y = -0.05;
    floor.receiveShadow = true;
    this.scene.add(floor);
    for (const r of [3.1, 6.6, 11]) {
      const ring = new Mesh(new RingGeometry(r, r + 0.05, 72), new MeshBasicMaterial({ color: "#2b3a48" }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.01;
      this.scene.add(ring);
    }
  }
  show(tanks: StageTank[], podium: boolean) {
    const key = JSON.stringify([tanks, podium]);
    if (key === this.key) return;
    this.key = key;
    this.podium = podium;
    for (const m of this.models) { this.scene.remove(m.root); m.dispose(); }
    for (const p of this.plinths) { this.scene.remove(p); p.geometry.dispose(); (p.material as MeshStandardMaterial).dispose(); }
    for (const t of this.texts) { this.scene.remove(t); t.material.map?.dispose(); t.material.dispose(); if (t instanceof Mesh) t.geometry.dispose(); }
    this.plinths = []; this.texts = [];
    this.models = tanks.slice(0, podium ? 3 : 1).map((t, i) => {
      const m = t.robot ? buildRobot(t.color, t.level) : buildTank(t.cls, t.color, t.level ?? 1), s = SPOTS[i], h = podium ? s.h : 0.22;
      const p = new Mesh(new CylinderGeometry(podium ? 1.6 : 1.9, podium ? 1.7 : 2.05, h, 8), new MeshStandardMaterial(podium ? { color: s.color, roughness: 0.55, metalness: 0.15, emissive: s.color, emissiveIntensity: 0.12, flatShading: true } : { color: "#25313d", roughness: 0.5, metalness: 0.5, flatShading: true }));
      // Uma face plana para a frente, onde vai o número.
      if (podium) p.rotation.y = Math.PI / 8;
      p.position.set(podium ? s.x : 0, h / 2, podium ? s.z : 0);
      p.castShadow = p.receiveShadow = true;
      this.plinths.push(p);
      m.root.position.set(p.position.x, h, p.position.z);
      if (t.robot) m.root.scale.setScalar(1.5);
      this.scene.add(p, m.root);
      if (podium) {
        const n = write(`${i + 1}`, "#10161c"), tall = h * 0.8, number = new Mesh(new PlaneGeometry(tall * n.ratio, tall), new MeshBasicMaterial({ map: n.map, transparent: true }));
        number.position.set(s.x, h / 2, s.z + 1.65 * Math.cos(Math.PI / 8) + 0.02);
        number.rotation.x = -Math.atan((0.1 * Math.cos(Math.PI / 8)) / h);
        this.texts.push(number);
        if (t.name) {
          const { map, ratio } = write(t.name, "#dbe4ea", "#0a1016"), size = Math.min(0.72, 3.5 / ratio), tag = new Sprite(new SpriteMaterial({ map, depthTest: false, toneMapped: false, fog: false }));
          tag.scale.set(size * ratio, size, 1);
          tag.position.set(s.x, new Box3().setFromObject(m.root).max.y + 0.45, s.z);
          this.texts.push(tag);
        }
        this.scene.add(...this.texts);
      }
      return m;
    });
  }
  update(dt: number) {
    this.time += dt;
    this.models.forEach((m, i) => {
      m.root.rotation.y = this.podium ? -Math.PI / 2 + 0.35 * Math.sin(this.time * 0.6 + i) : this.time * 0.45;
      m.turret.rotation.y = Math.sin(this.time * 0.8 + i * 2) * 0.35;
    });
    // O painel ocupa a esquerda; o tanque fica no espaço livre.
    const narrow = this.camera.aspect < 1;
    // No pódio, o terceiro lugar encosta na borda direita sem ser cortado.
    const far = narrow ? 21 : Math.min(27, 23 * Math.max(1, 16 / 9 / this.camera.aspect)), half = Math.tan((this.camera.fov * Math.PI) / 360) * far * this.camera.aspect;
    const shift = narrow ? 0 : this.podium ? Math.max(-6.4, 6.1 - half) : -1.75;
    if (this.podium) { this.camera.position.set(shift, 4.6, far); this.camera.lookAt(shift, narrow ? -1 : 1.5, 0); }
    else { this.camera.position.set(shift, 3.3, 8.2); this.camera.lookAt(shift, narrow ? -0.8 : 0.75, 0); }
  }
}
