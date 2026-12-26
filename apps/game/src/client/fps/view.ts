/** Cena em primeira pessoa: câmera, arma na mão, robôs, traçados e efeitos. */
import { AdditiveBlending, BoxGeometry, Color, DirectionalLight, DynamicDrawUsage, Fog, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Quaternion, Scene, TorusGeometry, Vector3, type BufferGeometry } from "three";
import { DT } from "../../shared/content";
import { type Fire, CLUSTER, FPS, NADE, WEAPON_IDS, WEAPONS, type FpsMap, type FpsMapId, type WeaponId } from "../../shared/fps/content";
import { FPS_MAPS } from "../../shared/fps/maps";
import { liveMap, startPods } from "../../shared/fps/pods";
import { FF, type NetPlayer } from "../../shared/fps/protocol";
import { mapAt } from "../../shared/fps/live";
import { castBody, castWorld, fly, legsOf, raysOf, type Flight, type FpsBody, type FpsEvent } from "../../shared/fps/sim";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WebGLRenderer } from "three";
import type { Quality } from "../render/engine";
import { Fx } from "../render/fx";
import { buildArm, buildGun, buildRobot, SUPPORT, type Gun, type Robot } from "./models";
import { FPS_THEMES } from "./themes";
import { FpsWorld } from "./world";

const TRACERS = 90, X = new Vector3(1, 0, 0), HIDDEN = new Matrix4().makeScale(0, 0, 0);
const m4 = new Matrix4(), q = new Quaternion(), a = new Vector3(), b = new Vector3(), d = new Vector3(), col = new Color();
type Entry = { robot: Robot; color: string; level: number; phase: number; kick: number; flash: number; x: number; z: number; pop: number };
/** Tudo fica perto da câmera e pequeno, para a arma não atravessar paredes. */
const HAND = 0.3;
/** A arma do Go é larga na traseira; menor, não tampa a visão. */
const GRIP: Record<WeaponId, number> = { go: 0.8, rust: 0.92, lambda: 0.95, docker: 0.62, otel: 0.9, python: 0.95, kubernetes: 0.74, prometheus: 0.78, terraform: 0.8 };
/** Distância da boca de cada arma. */
const MUZZLE: Record<WeaponId, number> = { go: 0.84, rust: 0.84, lambda: 1.3, docker: 0.78, otel: 1.04, python: 0.95, kubernetes: 1.12, prometheus: 0.95, terraform: 0 };
/** Largura e duração do traçado; quem não está aqui não deixa rastro. */
const TRAIL: Partial<Record<WeaponId, [number, number]>> = { go: [0.028, 0.08], rust: [0.028, 0.08], lambda: [0.09, 0.4], docker: [0.16, 0.13], otel: [0.04, 0.16], python: [0.05, 0.12], kubernetes: [0.03, 0.06] };

const SHADES = 12, d4 = new Matrix4();
const NADE_GEO = { shell: new IcosahedronGeometry(0.17, 0), core: new TorusGeometry(0.17, 0.045, 6, 12), dark: new MeshStandardMaterial({ color: "#232a35", roughness: 0.5, metalness: 0.4, flatShading: true }) };
export class FpsView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(74, 16 / 9, 0.04, 260);
  readonly fx = new Fx(this.scene);
  shakeScale = 1;
  flashScale = 1;
  /** Campo de visão vertical fora da mira. */
  fov = 74;
  private world = new FpsWorld(CLUSTER);
  private sun = new DirectionalLight();
  private hemi = new HemisphereLight();
  private robots = new Map<number, Entry>();
  private guns: Record<WeaponId, Gun>;
  private hand = new Group();
  readonly arm = buildArm();
  private muzzle: Mesh<BoxGeometry, MeshBasicMaterial>;
  private mesh: InstancedMesh;
  private tracers = Array.from({ length: TRACERS }, () => ({ life: 0, max: 1, from: new Vector3(), to: new Vector3(), w: 0.02 }));
  private at = 0;
  private kick = 0; private climb = 0; private bob = 0; private sway = { x: 0, y: 0 }; private lastLook = { yaw: 0, pitch: 0 };
  private drop = 1; private shown: WeaponId = "go"; private trauma = 0; private flash = 0; private land = 0; private vy = 0;

  constructor() {
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.camera.left = -36; s.camera.right = 36; s.camera.top = 32; s.camera.bottom = -32; s.camera.far = 90;
    s.bias = -0.0006; s.normalBias = 0.04;
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.hemi, this.sun, this.sun.target, this.world.group, this.camera);
    this.guns = Object.fromEntries(WEAPON_IDS.map((id) => [id, buildGun(id)])) as Record<WeaponId, Gun>;
    this.hand.scale.setScalar(HAND);
    for (const g of [...Object.values(this.guns), this.arm]) {
      g.root.rotation.y = Math.PI / 2;
      g.root.traverse((o) => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; });
      this.hand.add(g.root);
    }
    this.muzzle = new Mesh(new BoxGeometry(0.16, 0.16, 0.16), new MeshBasicMaterial({ color: "#fff2c4", transparent: true, blending: AdditiveBlending, toneMapped: false, depthWrite: false }));
    this.muzzle.frustumCulled = false;
    this.hand.add(this.muzzle);
    this.camera.add(this.hand);
    this.light();
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), TRACERS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < TRACERS; i++) { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.setColorAt(i, col.set("#fff")); }
    this.scene.add(this.mesh);
    this.shade.frustumCulled = this.shade.visible = false;
    this.shade.renderOrder = 5;
    this.scene.add(this.shade);
  }
  private shade = new InstancedMesh(mergeGeometries([[0.62, 0.72, 0.5, 1.0], [0.5, 0.42, 0.5, 1.56], [0.3, 0.62, 0.56, 0.32]].map(([w, h, t, y]) => new BoxGeometry(w, h, t).translate(0, y, 0))), new MeshBasicMaterial({ color: "#28f5ff", transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false, toneMapped: false }), SHADES);
  private nades = new Map<string, { root: Group; light: Mesh<BufferGeometry, MeshBasicMaterial>; o: Flight; t: number; acc: number }>();
  private now: FpsMap = liveMap(CLUSTER, startPods(CLUSTER));
  private pods = "";
  /** O mapa como está agora, com os pods do momento. */
  get map() { return this.now; }
  /** Mapa que se mexe: barras, partições e rotas deste tick. */
  setTick(tick: number) {
    this.now = mapAt(this.now, Math.round(tick));
    this.world.links = this.now.links;
    this.world.setTick(tick);
  }
  /** A vista através do portal, antes do quadro principal. */
  before(gl: WebGLRenderer) {
    if (!this.world.portals) return;
    const hand = this.hand.visible;
    this.hand.visible = false;
    this.world.portals.render(gl, this.scene, this.camera, this.now);
    this.hand.visible = hand;
  }
  setPods(d: string) {
    if (d === this.pods) return [];
    this.pods = d;
    this.now = liveMap(this.now, d);
    return this.world.setPods(d);
  }
  setMap(id: FpsMapId) {
    this.pods = "";
    this.now = mapAt(liveMap(FPS_MAPS[id], startPods(FPS_MAPS[id])), 0);
    if (id === this.world.map.id) return;
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = new FpsWorld(FPS_MAPS[id]);
    this.scene.add(this.world.group);
    this.light();
  }
  private light() {
    const t = FPS_THEMES[this.map.id], [sun, power, x, y, z] = t.sun;
    this.scene.background = new Color(t.ground);
    this.scene.fog = new Fog(...t.fog);
    this.hemi.color.set(t.hemi[0]); this.hemi.groundColor.set(t.hemi[1]); this.hemi.intensity = t.hemi[2];
    this.sun.color.set(sun); this.sun.intensity = power; this.sun.position.set(x, y, z);
  }
  setQuality(quality: Quality) {
    this.fx.density = quality === "low" ? 0.4 : quality === "medium" ? 0.8 : 1;
    this.sun.shadow.mapSize.setScalar(quality === "high" ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
  clear() {
    for (const k of [...this.nades.keys()]) this.discard(k);
    for (const e of this.robots.values()) { this.scene.remove(e.robot.root); e.robot.dispose(); }
    this.robots.clear();
    this.fx.clear();
    for (const t of this.tracers) t.life = 0;
    this.trauma = this.kick = this.climb = 0;
  }

  /** Desenha os outros jogadores. */
  players(list: (NetPlayer & { color: string })[], me: number, dt: number) {
    const seen = new Set<number>();
    for (const p of list) {
      if (p.id === me || !(p.flags & FF.alive)) continue;
      seen.add(p.id);
      let e = this.robots.get(p.id);
      if (e && (e.color !== p.color || e.level !== p.level)) { this.scene.remove(e.robot.root); e.robot.dispose(); this.robots.delete(p.id); e = undefined; }
      if (!e) {
        e = { robot: buildRobot(p.color, p.level), color: p.color, level: p.level, phase: 0, kick: 0, flash: 0, x: p.x, z: p.z, pop: 0 };
        this.robots.set(p.id, e);
        this.scene.add(e.robot.root);
      }
      const v = dt > 0 ? Math.hypot(p.x - e.x, p.z - e.z) / dt : 0;
      // Anda para trás quando se afasta da direção da mira.
      const back = (p.x - e.x) * Math.cos(p.yaw) + (p.z - e.z) * Math.sin(p.yaw) < 0 ? -1 : 1;
      e.x = p.x; e.z = p.z;
      e.phase += Math.min(v, 14) * dt * 1.5 * back;
      e.kick *= Math.exp(-dt * 14);
      e.flash = Math.max(0, e.flash - dt * 6);
      e.pop = Math.min(1, e.pop + dt * 5);
      e.robot.root.position.set(p.x, p.y, p.z);
      e.robot.root.rotation.y = -p.yaw;
      e.robot.root.scale.setScalar(0.4 + 0.6 * e.pop);
      e.robot.pose({ pitch: p.pitch, phase: e.phase, stride: Math.min(1, v / FPS.speed), air: p.flags & FF.ground ? 0 : 1, weapon: WEAPON_IDS[p.weapon], kick: e.kick, dt });
      e.robot.flash(e.flash * this.flashScale);
      e.robot.ghost(!!(p.flags & FF.prot));
      if (p.flags & FF.charge && Math.random() < dt * 30) this.fx.burst({ x: p.x + Math.cos(p.yaw) * 1.4, y: p.y + 1.15, z: p.z + Math.sin(p.yaw) * 1.4, n: 1, color: WEAPONS[WEAPON_IDS[p.weapon]].accent, glow: 2, speed: 0.6, up: 1, size: 0.09, life: 0.25, gravity: 0 });
    }
    for (const [id, e] of this.robots) if (!seen.has(id)) { this.scene.remove(e.robot.root); e.robot.dispose(); this.robots.delete(id); }
  }

  set fire(f: Fire | null) { this.world.fire = f; }
  /** O olho do mapa abriu ou fechou: silhuetas de todos, por cima das paredes. */
  sight(open: boolean) {
    this.world.open = open;
    let n = 0;
    if (open) for (const e of this.robots.values()) { this.shade.setMatrixAt(n++, d4.copy(e.robot.root.matrixWorld)); if (n >= SHADES) break; }
    this.shade.count = n;
    this.shade.visible = n > 0;
    this.shade.instanceMatrix.needsUpdate = true;
  }

  /** Câmera e arma na mão. */
  eye(p: { x: number; y: number; z: number }, look: { yaw: number; pitch: number }, body: FpsBody | null, o: { zoom: number; dead: boolean; move: number }, dt: number) {
    const cam = this.camera, alive = !!body?.alive && !o.dead;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    this.climb *= Math.exp(-dt * 9);
    this.kick *= Math.exp(-dt * 11);
    this.land *= Math.exp(-dt * 9);
    if (body) { if (body.ground && this.vy < -4) this.land = Math.min(0.16, -this.vy * 0.012); this.vy = body.vy; }
    const t = this.trauma ** 2 * this.shakeScale * 0.05, r = () => (Math.random() - 0.5) * 2 * t;
    this.bob += o.move * dt * 1.25;
    const step = body?.ground ? Math.min(1, o.move / FPS.speed) : 0;
    cam.position.set(p.x, p.y + (alive ? FPS.eye : 0.5) - this.land + Math.sin(this.bob * 2) * 0.022 * step * this.shakeScale, p.z);
    cam.rotation.set(look.pitch + this.climb * this.shakeScale + r(), -look.yaw - Math.PI / 2 + r(), alive ? r() : 0.5);
    const fov = this.fov + ((alive && body ? Math.min(this.fov, WEAPONS[WEAPON_IDS[body.weapon]].zoom) : this.fov) - this.fov) * o.zoom;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }

    this.hand.visible = alive;
    if (body && alive) {
      const id = WEAPON_IDS[body.weapon];
      if (id !== this.shown) { this.shown = id; this.drop = 1; }
      this.drop *= Math.exp(-dt * 12);
      const wrap = Math.atan2(Math.sin(look.yaw - this.lastLook.yaw), Math.cos(look.yaw - this.lastLook.yaw)), k = 1 - Math.exp(-dt * 12);
      this.hand.visible = !(id === "lambda" && o.zoom > 0.7);
      this.sway.x += (Math.max(-0.09, Math.min(0.09, -wrap * 0.8)) - this.sway.x) * k;
      this.sway.y += (Math.max(-0.09, Math.min(0.09, (look.pitch - this.lastLook.pitch) * -0.8)) - this.sway.y) * k;
      for (const w of WEAPON_IDS) this.guns[w].root.visible = w === id;
      const z = o.zoom, away = id === "lambda" ? z * 0.6 : 0, charge = body.charge;
      const shiver = charge > 0 ? charge * 0.006 : 0;
      this.hand.position.set(
        (0.36 * (1 - z * 0.8) + this.sway.x + Math.cos(this.bob) * 0.014 * step + (Math.random() - 0.5) * shiver) * HAND,
        (-0.35 + z * 0.1 - away + this.sway.y - this.drop * 0.5 - Math.abs(Math.sin(this.bob)) * 0.014 * step - this.land + (Math.random() - 0.5) * shiver) * HAND,
        (-0.74 + this.kick * 0.13) * HAND);
      this.hand.rotation.set(this.kick * 0.12 - this.drop * 0.7, this.sway.x * 1.2, 0);
      if (WEAPONS[id].arc) {
        // A marreta desce da direita para o centro e volta.
        const k = Math.min(1, this.kick);
        this.hand.rotation.set(-k * 1.15 - this.drop * 0.7, this.sway.x * 1.2, k * 0.55);
        this.hand.position.y += k * 0.12 * HAND; this.hand.position.z -= k * 0.25 * HAND;
      }
      const g = this.guns[id];
      // Os canos da minigun já giram enquanto ela carrega.
      g.move(Math.max(this.kick, id === "kubernetes" ? charge * 0.25 : 0), dt);
      this.hand.scale.setScalar(HAND * GRIP[id]);
      this.arm.support.position.set(...SUPPORT[id]);
      g.glow.color.set(WEAPONS[id].accent).multiplyScalar(1.6 + charge * 4 + (id === "lambda" && body.warmT > 0 ? 1.2 : 0));
      this.flash = Math.max(0, this.flash - dt / 0.05);
      this.muzzle.visible = this.flash > 0 && !WEAPONS[id].arc;
      this.muzzle.position.set(0, 0.06, -MUZZLE[id]);
      this.muzzle.rotation.z = Math.random() * 3;
      this.muzzle.scale.setScalar((0.6 + Math.random() * 0.8) * (id === "rust" || id === "docker" ? 1.2 : 0.8));
      this.muzzle.material.opacity = this.flash * this.flashScale;
    }
    this.lastLook = { ...look };
  }

  update(dt: number, pickups: string, tick: (x: number, z: number) => void = () => {}) {
    this.flyNades(dt, tick);
    this.world.update(dt, pickups, this.camera.position);
    this.fx.update(dt);
    this.tracers.forEach((t, i) => {
      if (t.life <= 0) { this.mesh.setMatrixAt(i, HIDDEN); return; }
      t.life -= dt;
      const k = Math.max(0, t.life / t.max);
      d.subVectors(t.to, t.from);
      const len = d.length();
      q.setFromUnitVectors(X, d.normalize());
      a.addVectors(t.from, t.to).multiplyScalar(0.5);
      this.mesh.setMatrixAt(i, m4.compose(a, q, b.set(len, t.w * k, t.w * k)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Granada no ar: o voo é refeito aqui, com a mesma conta do servidor, que só manda onde ela explodiu. */
  nade(e: Extract<FpsEvent, { k: "nade" }>) {
    const root = new Group(), light = new Mesh(NADE_GEO.core, new MeshBasicMaterial({ color: NADE.accent, toneMapped: false }));
    root.add(new Mesh(NADE_GEO.shell, NADE_GEO.dark), light);
    root.position.set(e.x, e.y, e.z);
    this.scene.add(root);
    this.nades.set(`${e.id}:${e.n}`, { root, light, o: { x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz }, t: NADE.fuse, acc: 0 });
    if (this.robots.get(e.id)) this.robots.get(e.id)!.kick = 1;
  }
  private discard(key: string) {
    const g = this.nades.get(key);
    if (!g) return;
    this.scene.remove(g.root);
    g.light.material.dispose();
    this.nades.delete(key);
  }
  boom(e: Extract<FpsEvent, { k: "boom" }>) {
    this.discard(`${e.id}:${e.n}`);
    const { radius } = NADE.blast, at = { x: e.x, y: e.y + 0.2, z: e.z };
    this.fx.burst({ ...at, n: 30, color: NADE.accent, glow: 1.6, speed: 9, up: 5, size: 0.2, life: 0.6 });
    this.fx.burst({ ...at, n: 16, color: "#fff0d8", glow: 2.4, speed: 5, up: 4, size: 0.16, life: 0.35 });
    // Processos filhos: a explosão se divide em outras menores.
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; this.fx.burst({ x: e.x + Math.cos(a) * radius * 0.5, y: e.y + 0.3, z: e.z + Math.sin(a) * radius * 0.5, n: 6, color: k % 2 ? NADE.accent : "#ffb3d6", glow: 1.8, speed: 3, up: 4, size: 0.13, life: 0.5 }); }
    this.fx.ring(e.x, e.z, radius, NADE.accent, 0.4, e.y + 0.05);
    this.fx.flash(e.x, e.z, NADE.accent, 34 * this.flashScale, 0.25, e.y + 0.6);
    const d = Math.hypot(e.x - this.camera.position.x, e.y - this.camera.position.y, e.z - this.camera.position.z);
    this.trauma = Math.min(1, this.trauma + Math.max(0, 0.7 - d / 16));
  }
  private flyNades(dt: number, tick: (x: number, z: number) => void) {
    for (const [key, g] of this.nades) {
      const beep = Math.floor(g.t / 0.25);
      g.acc = Math.min(0.1, g.acc + dt);
      // Fim do pavio: espera parada pela explosão do servidor.
      for (; g.acc >= DT; g.acc -= DT) { g.t -= DT; if (g.t > 0 && fly(this.map, g.o) > 3) tick(g.o.x, g.o.z); }
      if (g.t < -1.5) { this.discard(key); continue; }
      if (g.t < 0.75 && g.t > 0 && Math.floor(g.t / 0.25) !== beep) tick(g.o.x, g.o.z);
      const last = g.root.position.clone();
      g.root.position.set(g.o.x, g.o.y, g.o.z);
      const gone = last.distanceTo(g.root.position);
      if (gone > 0.06 && gone < 3) this.trace(last, g.root.position, NADE.accent, 0.05, 0.22);
      g.root.rotation.x += dt * Math.hypot(g.o.vx, g.o.vz); g.root.rotation.z += dt * 3;
      g.light.scale.setScalar(1 + 0.18 * Math.sin(g.t * (g.t < 0.6 ? 60 : 22)));
    }
  }

  /** Traça um tiro contra o que está na tela e devolve onde houve explosão. O dano vem depois, do servidor. */
  shot(e: Extract<FpsEvent, { k: "shot" }>, me: number, foes: NetPlayer[]): { x: number; z: number } | null {
    let boom: { x: number; z: number } | null = null;
    const id = WEAPON_IDS[e.w], w = WEAPONS[id], own = e.id === me;
    if (own) { this.kick = Math.min(1.6, this.kick + w.kick); this.climb += (w.arc ? -1.5 : 1) * w.kick * 0.012; this.flash = 1; this.trauma = Math.min(1, this.trauma + w.kick * 0.18); }
    else { const r = this.robots.get(e.id); if (r) r.kick = w.kick; }
    const c = Math.cos(e.yaw), s = Math.sin(e.yaw), side = own ? 0.17 : 0.2, ahead = own ? 0.6 : 1;
    const from = { x: e.x + c * ahead - s * side, y: e.y + (own ? 1.42 : 1.18) + Math.sin(e.pitch) * ahead, z: e.z + s * ahead + c * side };
    if (w.arc) {
      // Rastro do golpe: um arco de cima à direita até embaixo à esquerda.
      const point = (k: number) => { const a = e.yaw + (0.75 - k * 1.3), r = 1.7; return { x: e.x + Math.cos(a) * r, y: e.y + (own ? 1.75 : 1.6) - k * 0.95 + Math.sin(e.pitch) * r, z: e.z + Math.sin(a) * r }; };
      for (let k = 0; k < 7; k++) this.trace(point(k / 7), point((k + 1) / 7), "#4d1fa6", 0.05 + k * 0.022, 0.14 + k * 0.02);
      const r = raysOf(e)[0], d = castWorld(this.map, r, w.range);
      if (d < w.range - 0.1) this.fx.burst({ x: r.x + r.dx * (d - 0.1), y: r.y + r.dy * (d - 0.1), z: r.z + r.dz * (d - 0.1), n: 14, color: w.accent, glow: 1.6, speed: 4, up: 3, size: 0.12, life: 0.4 });
      return null;
    }
    this.fx.flash(from.x, from.z, w.accent, (own ? 5 : 9) * w.kick * this.flashScale, 0.07, from.y);
    for (const [n, ray] of raysOf(e).entries()) for (const [hop, leg] of legsOf(this.map, ray, w.range).entries()) {
      const color = w.trails?.[n] ?? w.accent, r = leg.r, reach = w.range - leg.off, start = hop ? { x: r.x, y: r.y, z: r.z } : from, enters = !hop && leg.len < reach - 0.01 && legsOf(this.map, ray, w.range).length > 1;
      let dist = leg.len, flesh = false;
      for (const f of foes) if (f.id !== e.id && f.flags & FF.alive) { const k = castBody(r, f); if (k < dist) { dist = k; flesh = true; } }
      const x = r.x + r.dx * dist, y = r.y + r.dy * dist, z = r.z + r.dz * dist;
      const trail = TRAIL[id];
      if (trail) this.trace(start, { x, y, z }, color, ...trail);
      else {
        // Chamas: labaredas que crescem com a distância.
        this.trace(start, { x, y, z }, "#c23a08", 0.12, 0.1);
        for (let k = 0; k < 5; k++) {
          const f = (k + Math.random()) / 5;
          this.fx.burst({ x: start.x + (x - start.x) * f, y: start.y + (y - start.y) * f, z: start.z + (z - start.z) * f, n: 1, color: ["#fff0a8", "#ffb02e", "#ff5a1f"][Math.min(2, Math.floor(f * 2 + Math.random()))], glow: 1.8, dir: Math.atan2(r.dz, r.dx), spread: 0.5, speed: 3.5, up: 1.4 + Math.sin(e.pitch) * 3, size: 0.12 + f * 0.34, life: 0.32, gravity: -5 });
        }
        if (flesh) break;
        continue;
      }
      if (flesh && !w.blast) break;
      if (enters && !flesh) continue;
      if (w.blast && dist < reach - 0.1) {
        // O contêiner se abre no impacto.
        const at = { x: x - r.dx * 0.15, y: y - r.dy * 0.15, z: z - r.dz * 0.15 };
        this.fx.burst({ ...at, n: 22, color: w.accent, speed: 6, up: 4.5, size: 0.2, life: 0.7 });
        this.fx.burst({ ...at, n: 12, color: "#eaf4ff", glow: 2.2, speed: 4, up: 3, size: 0.13, life: 0.35 });
        this.fx.ring(at.x, at.z, w.blast.radius, w.accent, 0.35, at.y);
        this.fx.flash(at.x, at.z, w.accent, 24 * this.flashScale, 0.2, at.y + 0.3);
        boom = at;
        break;
      }
      if (dist < reach - 0.1 && !flesh) this.fx.burst({ x: x - r.dx * 0.06, y: y - r.dy * 0.06, z: z - r.dz * 0.06, n: id === "lambda" ? 12 : 3, color, glow: 1.8, speed: 2.6, up: 1.6, size: 0.07, life: 0.28 });
    }
    return boom;
  }
  private trace(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, color: string, w: number, life: number) {
    const i = this.at = (this.at + 1) % TRACERS, t = this.tracers[i];
    t.from.set(from.x, from.y, from.z); t.to.set(to.x, to.y, to.z);
    t.life = t.max = life; t.w = w;
    this.mesh.setColorAt(i, col.set(color).multiplyScalar(1.7));
    this.mesh.instanceColor!.needsUpdate = true;
  }
  hit(e: Extract<FpsEvent, { k: "hit" }>, color: string, me: number) {
    const r = this.robots.get(e.id);
    if (r) r.flash = 1;
    if (e.id === me) { this.trauma = Math.min(1, this.trauma + 0.25 + e.d / 120); return; }
    this.fx.burst({ x: e.x, y: e.y, z: e.z, n: e.head ? 12 : 6, color, glow: 1.5, speed: 3.4, up: 2.2, size: 0.09, life: 0.35 });
  }
  /** O robô se desmonta em peças. */
  wreck(x: number, y: number, z: number, color: string) {
    this.fx.burst({ x, y: y + 0.9, z, n: 34, color, speed: 6.5, up: 6, size: 0.24, life: 1.1 });
    this.fx.burst({ x, y: y + 0.9, z, n: 14, color: "#ffd9a0", glow: 2.4, speed: 5, up: 4, size: 0.12, life: 0.5 });
    this.fx.flash(x, z, color, 26 * this.flashScale, 0.25, y + 1.2);
  }
  puff(x: number, y: number, z: number, color: string, ring = 1.6) {
    this.fx.ring(x, z, ring, color, 0.35, y + 0.1);
    this.fx.burst({ x, y: y + 0.3, z, n: 8, color, glow: 1.4, speed: 3, up: 1.4, size: 0.1, life: 0.35 });
  }
  /** Ponto do mundo em pixels; `ok` diz se está à frente da câmera. */
  screen(x: number, y: number, z: number) {
    a.set(x, y, z).project(this.camera);
    return { x: ((a.x + 1) / 2) * innerWidth, y: ((1 - a.y) / 2) * innerHeight, ok: a.z < 1 && Math.abs(a.x) < 1.1 && Math.abs(a.y) < 1.1 };
  }
}
