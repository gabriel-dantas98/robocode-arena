/** Palco da garagem e do pódio. */
import {
  Color, CylinderGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, RingGeometry, Scene, SpotLight,
} from "three";
import type { ClassId } from "../../shared/content";
import { buildRobot } from "../fps/models";
import { buildTank, type TankModel } from "./models";

export type StageTank = { cls: ClassId; color: string; level?: number; robot?: boolean };
const SPOTS = [{ x: 0, z: 0, h: 1.3 }, { x: -3.7, z: 0.5, h: 0.8 }, { x: 3.7, z: 0.5, h: 0.45 }];

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(34, 16 / 9, 0.5, 80);
  private models: TankModel[] = [];
  private plinths: Mesh[] = [];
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
    for (const p of this.plinths) { this.scene.remove(p); p.geometry.dispose(); }
    this.plinths = [];
    this.models = tanks.slice(0, podium ? 3 : 1).map((t, i) => {
      const m = t.robot ? buildRobot(t.color, t.level) : buildTank(t.cls, t.color, t.level ?? 1), s = SPOTS[i], h = podium ? s.h : 0.22;
      const p = new Mesh(new CylinderGeometry(podium ? 1.6 : 1.9, podium ? 1.7 : 2.05, h, 8), new MeshStandardMaterial({ color: "#25313d", roughness: 0.5, metalness: 0.5, flatShading: true }));
      p.position.set(podium ? s.x : 0, h / 2, podium ? s.z : 0);
      p.castShadow = p.receiveShadow = true;
      this.plinths.push(p);
      m.root.position.set(p.position.x, h, p.position.z);
      if (t.robot) m.root.scale.setScalar(1.5);
      this.scene.add(p, m.root);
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
    const shift = narrow ? 0 : this.podium ? -6 : -1.75;
    if (this.podium) { this.camera.position.set(shift, 4.6, 21); this.camera.lookAt(shift, narrow ? -1 : 1.5, 0); }
    else { this.camera.position.set(shift, 3.3, 8.2); this.camera.lookAt(shift, narrow ? -0.8 : 0.75, 0); }
  }
}
