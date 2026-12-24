/** Cenário da página inicial: o mapa do FPS com os robôs e os tanques posando. A câmera voa até o grupo do modo em foco. */
import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, Vector3 } from "three";
import { COLORS, type ClassId } from "../../shared/content";
import { CLUSTER, LADDER, WEAPONS, type WeaponId } from "../../shared/fps/content";
import { buildRobot, type Robot } from "../fps/models";
import { FpsWorld } from "../fps/world";
import { Fx } from "./fx";
import { buildTank, type TankModel } from "./models";
import type { Quality } from "./engine";

export type Squad = "all" | "robots" | "guns" | "tanks";
/** Câmera (posição e alvo) de cada grupo; `tall` é para telas em pé. */
const SHOTS: Record<Squad, { at: [number, number, number]; to: [number, number, number] }> = {
  all: { at: [-11.6, 2.1, 17.4], to: [-2, 1.55, 15.9] },
  robots: { at: [-9.1, 1.35, 17.2], to: [-3, 1.15, 16.0] },
  guns: { at: [-8.3, 1.75, 17.9], to: [-3, 1.0, 16.0] },
  tanks: { at: [-4.6, 2.9, 21.2], to: [3.6, 0.7, 17.4] },
};
type Bot = { m: Robot; x: number; z: number; yaw: number; weapon: WeaponId; kick: number; next: number };

export class Home {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 16 / 9, 0.1, 220);
  squad: Squad = "all";
  private world = new FpsWorld(CLUSTER);
  private fx = new Fx(this.scene);
  private sun = new DirectionalLight("#fff4e0", 2.9);
  private bots: Bot[] = [];
  private tanks: { m: TankModel; yaw: number }[] = [];
  private key = "";
  private time = 0;
  private at = new Vector3(...SHOTS.all.at);
  private to = new Vector3(...SHOTS.all.to);

  constructor() {
    this.scene.background = new Color("#1a2c55");
    this.scene.fog = new Fog("#a9c8ff", 45, 190);
    this.scene.add(new HemisphereLight("#eaf2ff", "#8394b8", 2.3));
    this.sun.position.set(-16, 22, 26);
    this.sun.target.position.set(-1, 0, 17);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.camera.left = s.camera.bottom = -14; s.camera.right = s.camera.top = 14; s.camera.far = 70;
    s.bias = -0.0006; s.normalBias = 0.03;
    s.mapSize.setScalar(2048);
    this.scene.add(this.sun, this.sun.target, this.world.group);
  }
  setQuality(q: Quality) { this.fx.density = q === "low" ? 0.4 : 1; }

  /** O robô e o tanque da frente são de quem está jogando. */
  dress(me: { color: string; cls: ClassId }) {
    const key = me.color + me.cls;
    if (key === this.key) return;
    this.key = key;
    for (const o of [...this.bots, ...this.tanks]) { this.scene.remove(o.m.root); o.m.dispose(); }
    // Um de cada personagem, sem repetir o do jogador.
    const mine = Math.max(0, COLORS.indexOf(me.color)), others = [5, 2, 7, 0, 3].filter((c) => c % 4 !== mine % 4).slice(0, 3);
    const bot = (color: string, level: number, x: number, z: number, weapon: WeaponId, i: number): Bot => {
      const m = buildRobot(color, level), yaw = Math.atan2(SHOTS.robots.at[2] - z, SHOTS.robots.at[0] - x) + [0.12, 0.5, -0.42, 0.3][i];
      m.root.position.set(x, 0, z);
      this.scene.add(m.root);
      return { m, x, z, yaw, weapon, kick: 0, next: 1.5 + i * 1.7 };
    };
    this.bots = [
      bot(me.color, 1, -4.9, 16.35, "go", 0), bot(COLORS[others[0]], 2, -4.0, 15.0, "rust", 1),
      bot(COLORS[others[1]], 3, -3.7, 17.5, "lambda", 2), bot(COLORS[others[2]], 4, -1.9, 16.8, "rust", 3),
    ];
    const rest = (["rust", "kubernetes", "docker", "otel"] as ClassId[]).filter((c) => c !== me.cls);
    this.tanks = ([[me.cls, me.color, 2.2, 18.3, 2.75], [rest[0], COLORS[1], 5.2, 15.6, 2.5], [rest[1], COLORS[5], 6.2, 19.6, 2.95]] as [ClassId, string, number, number, number][]).map(([cls, color, x, z, yaw], i) => {
      const m = buildTank(cls, color, i + 1);
      m.root.position.set(x, 0, z);
      this.scene.add(m.root);
      return { m, yaw };
    });
  }
  update(dt: number, still = false) {
    this.time += dt;
    const t = this.time, shot = SHOTS[this.squad], tall = this.camera.aspect < 1, k = still ? 1 : 1 - Math.exp(-dt * 3.2);
    this.world.update(dt, "1".repeat(CLUSTER.pickups.length), this.camera.position);
    this.fx.update(dt);
    for (const [n, b] of this.bots.entries()) {
      // No Gun Game, cada um passa por todas as armas.
      const held = this.squad === "guns" ? LADDER[Math.floor((t + n * 0.45) / 1.8 + n) % LADDER.length] : b.weapon;
      b.next -= dt;
      b.kick *= Math.exp(-dt * 12);
      if (b.next < 0 && !still) {
        // De vez em quando, um tiro para o alto.
        b.next = 5 + Math.random() * 6;
        b.kick = 1;
        this.fx.burst({ x: b.x + Math.cos(b.yaw) * 1.3, y: 1.7, z: b.z + Math.sin(b.yaw) * 1.3, n: 10, color: WEAPONS[held].accent, glow: 2, speed: 3, up: 3, size: 0.06, life: 0.4 });
      }
      b.m.root.rotation.y = -(b.yaw + Math.sin(t * 0.5 + b.x) * 0.08);
      b.m.root.position.y = Math.abs(Math.sin(t * 1.6 + b.z)) * 0.02;
      b.m.pose({ pitch: 0.12 + Math.sin(t * 0.8 + b.z * 2) * 0.07 + b.kick * 0.15, phase: 0, stride: 0, air: 0, weapon: held, kick: b.kick, dt });
    }
    this.tanks.forEach((o, i) => {
      // Os faróis dos tanques ofuscariam os robôs vistos de frente.
      o.m.root.visible = this.squad === "all" || this.squad === "tanks" || this.at.x > -7.5;
      o.m.root.rotation.y = -o.yaw; o.m.turret.rotation.y = Math.sin(t * 0.45 + i * 2) * 0.3;
    });
    const at = new Vector3(...shot.at), to = new Vector3(...shot.to), look = to.clone().sub(at);
    if (tall) at.addScaledVector(look, -0.55);
    // O menu ocupa a esquerda: o alvo vai para a direita do quadro. Em pé, sobe.
    else to.addScaledVector(new Vector3(-look.z, 0, look.x).normalize(), -look.length() * 0.2 * Math.min(1.25, this.camera.aspect / 1.6));
    if (tall) to.y -= look.length() * 0.17;
    this.at.lerp(at, k); this.to.lerp(to, k);
    this.camera.position.copy(this.at);
    if (!still) { this.camera.position.y += Math.sin(t * 0.5) * 0.05; this.camera.position.z += Math.sin(t * 0.33) * 0.08; }
    this.camera.lookAt(this.to);
  }
}
