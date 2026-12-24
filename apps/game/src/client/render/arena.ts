/** Cena da partida: mapa, tanques, projéteis, câmera e efeitos por evento. */
import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, Color, DirectionalLight, DynamicDrawUsage, EdgesGeometry, Fog, Group,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Plane, CircleGeometry, Quaternion, Raycaster, RingGeometry, Scene, Vector2, Vector3,
} from "three";
import { CLASSES, MAPS, PICKUPS, RULES, TEAMS, type ClassId, type MapId, type ModeId } from "../../shared/content";
import { FLAG, type NetTank } from "../../shared/protocol";
import { concealed, inCloud, type BulletKind, type SimEvent } from "../../shared/sim";
import type { ViewBullet, ViewPod, ViewZone } from "../predict";
import type { Quality } from "./engine";
import { Fx } from "./fx";
import { buildPod, buildTank, type TankModel } from "./models";
import { debrisOf, World3D } from "./world";

export type ViewTank = NetTank & { name: string; color: string; team: number; /** Escondido de quem está assistindo. */ hidden?: boolean };
export type ViewState = {
  mode: ModeId; me: number; tanks: ViewTank[]; bullets: ViewBullet[]; zones: ViewZone[]; pods: ViewPod[]; crates: string; pickups: string;
};

const MAX_BULLETS = 220;
const m4 = new Matrix4(), quat = new Quaternion(), v3 = new Vector3(), scl = new Vector3(), col = new Color();
const UP = new Vector3(0, 1, 0), HIDDEN = new Matrix4().makeScale(0, 0, 0);
const GROUND = new Plane(UP, -0.8);

type ZoneEntry = { root: Group; fill: Mesh<BufferGeometry, MeshBasicMaterial>; block: Mesh; big: boolean };
/** Comprimento e largura do projétil por tipo. */
const SHAPE: Record<BulletKind, [number, number]> = { shot: [1, 1.1], poison: [0.7, 2], container: [0.6, 3], layer: [0.45, 1.3], alert: [0.7, 1.7], pod: [0.8, 0.9], span: [2, 1.2], trace: [3, 5] };
const TINT: Partial<Record<BulletKind, string>> = { poison: "#9dff3c", alert: "#ff4a2e", trace: "#ffb01f" };

/** Marca quem o jogador não pode ver. Aliados e o próprio nunca somem. */
export function hide(map: MapId, tanks: ViewTank[], me: number): void {
  const self = tanks.find((t) => t.id === me);
  if (!self) return;
  const friend = (t: ViewTank) => t.id === me || (t.team >= 0 && t.team === self.team);
  const eyes = tanks.filter((t) => friend(t) && t.flags & FLAG.alive);
  for (const t of tanks) t.hidden = !friend(t) && concealed(MAPS[map], t, { hide: !!(t.flags & FLAG.hide), reveal: !!(t.flags & FLAG.reveal) }, eyes);
}

type Entry = {
  model: TankModel; cls: ClassId; level: number; color: string; marker: Mesh<BufferGeometry, MeshBasicMaterial> | null;
  shell: Mesh<BufferGeometry, MeshBasicMaterial>; flash: number; recoil: number; tx: number; tz: number; lean: number; pop: number; air: number; grow: number;
};

export class ArenaView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 16 / 9, 1, 160);
  readonly fx = new Fx(this.scene);
  shakeScale = 1;
  flashScale = 1;
  private map = MAPS.datacenter;
  private world!: World3D;
  private zones = new Map<number, ZoneEntry>();
  private pods = new Map<number, Group>();
  private tanks = new Map<number, Entry>();
  private bullets: InstancedMesh;
  private sun = new DirectionalLight("#dfeaff", 2.6);
  private focus = new Vector3();
  private trauma = 0;
  private time = 0;
  private ray = new Raycaster();
  private smoke = 0;
  /** Tanques que acabaram de subir de versão. */
  private grown = new Set<number>();

  constructor() {
    this.scene.background = new Color("#070b10");
    this.scene.fog = new Fog("#070b10", 42, 88);
    this.scene.add(new HemisphereLight("#b9d4ff", "#1c2430", 1.5));
    this.sun.position.set(-16, 34, 14);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.camera.left = -34; s.camera.right = 34; s.camera.top = 26; s.camera.bottom = -26; s.camera.far = 90;
    s.bias = -0.0006; s.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.setMap("datacenter");
    this.bullets = new InstancedMesh(new CapsuleGeometry(0.13, 1, 3, 8).rotateZ(Math.PI / 2), new MeshBasicMaterial({ toneMapped: false }), MAX_BULLETS);
    this.bullets.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bullets.frustumCulled = false;
    for (let i = 0; i < MAX_BULLETS; i++) this.bullets.setColorAt(i, col.set("#fff"));
    this.scene.add(this.bullets);
  }
  get mapId() { return this.map.id; }
  setMap(id: MapId) {
    if (this.world?.id === id) return;
    if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    this.map = MAPS[id];
    this.world = new World3D(id);
    this.scene.add(this.world.group);
    (this.scene.background as Color).set(this.world.sky);
    this.scene.fog!.color.set(this.world.sky);
  }
  setQuality(q: Quality) {
    this.fx.density = q === "low" ? 0.4 : q === "medium" ? 0.8 : 1;
    this.sun.shadow.mapSize.setScalar(q === "high" ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  // ───────────── por quadro ─────────────

  private entry(t: ViewTank, mode: ModeId, me: number): Entry {
    let e = this.tanks.get(t.id);
    const color = mode === "teams" ? TEAMS[t.team]?.color ?? t.color : t.color;
    if (e && (e.cls !== t.cls || e.level !== t.level || e.color !== color)) { this.drop(t.id); e = undefined; }
    if (e) return e;
    const model = buildTank(t.cls, color, t.level), r = CLASSES[t.cls].radius;
    let marker: Entry["marker"] = null;
    if (mode === "teams" || t.id === me) {
      // Círculo para Main e losango para Fork: o time não depende só da cor.
      const seg = mode === "teams" && t.team === 1 ? 4 : 36;
      marker = new Mesh(
        new RingGeometry(r * 1.32, r * (t.id === me ? 1.5 : 1.42), seg),
        new MeshBasicMaterial({ color: t.id === me ? "#ffffff" : color, transparent: true, opacity: t.id === me ? 0.85 : 0.55, depthWrite: false }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.y = 0.05;
      model.root.add(marker);
    }
    const shell = new Mesh(new IcosahedronGeometry(r * 1.42, 1), new MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, wireframe: true, toneMapped: false }));
    shell.position.y = 0.6;
    model.root.add(shell);
    this.scene.add(model.root);
    e = { model, cls: t.cls, level: t.level, color, marker, shell, flash: 0, recoil: 0, tx: t.x, tz: t.z, lean: 0, pop: 1, air: 0, grow: this.grown.has(t.id) ? 1 : 0 };
    this.grown.delete(t.id);
    this.tanks.set(t.id, e);
    return e;
  }
  private drop(id: number) {
    const e = this.tanks.get(id);
    if (!e) return;
    this.scene.remove(e.model.root);
    e.model.dispose();
    e.shell.geometry.dispose(); e.shell.material.dispose();
    e.marker?.geometry.dispose(); e.marker?.material.dispose();
    this.tanks.delete(id);
  }
  clear() {
    for (const id of [...this.tanks.keys()]) this.drop(id);
    for (const [id, z] of this.zones) this.dropZone(id, z);
    for (const [id, p] of this.pods) { this.scene.remove(p); this.pods.delete(id); }
    this.grown.clear();
    this.fx.clear();
    this.trauma = 0;
  }

  update(v: ViewState, dt: number) {
    this.time += dt;
    const seen = new Set<number>();
    this.smoke += dt;
    const puff = this.smoke > 0.09;
    if (puff) this.smoke = 0;
    for (const t of v.tanks) {
      seen.add(t.id);
      const e = this.entry(t, v.mode, v.me), { model } = e;
      const alive = !!(t.flags & FLAG.alive);
      model.root.visible = alive && !t.hidden;
      if (!alive || t.hidden) { e.pop = alive ? 1 : 0; e.tx = t.x; e.tz = t.z; continue; }
      e.pop = Math.min(1, e.pop + dt * 5);
      e.grow = Math.max(0, e.grow - dt * 1.6);
      model.root.scale.setScalar((0.4 + 0.6 * (1 - (1 - e.pop) ** 3)) * (1 + (t.level - 1) * 0.05) * (1 + Math.sin(e.grow * Math.PI) * 0.45));
      // Salto do Python: sobe e desce ao longo do tempo de voo.
      e.air = t.flags & FLAG.leap ? Math.min(1, e.air + dt / RULES.leapTime) : 0;
      model.root.position.set(t.x, Math.sin(e.air * Math.PI) * 5, t.z);
      model.ghost(!!(t.flags & FLAG.hide) || inCloud(this.map, t));
      model.body.rotation.y = -t.body;
      model.turret.rotation.y = -t.turret;
      const fwd = t.vx * Math.cos(t.body) + t.vz * Math.sin(t.body);
      e.lean += (Math.max(-1, Math.min(1, fwd / 14)) * 0.07 - e.lean) * Math.min(1, dt * 7);
      model.body.rotation.order = "YXZ";
      model.body.rotation.z = e.lean;
      e.recoil = Math.max(0, e.recoil - dt * 6);
      const k = e.recoil * e.recoil * 0.28;
      model.turret.position.set(-Math.cos(t.turret) * k, 0, -Math.sin(t.turret) * k);
      e.flash = Math.max(0, e.flash - dt * 7);
      model.flash(e.flash * 0.9);

      const c = CLASSES[t.cls];
      const s = e.shell.material;
      e.shell.visible = true;
      if (t.flags & FLAG.own) { s.color.set(c.accent).multiplyScalar(2.2); s.opacity = 0.6 + Math.sin(this.time * 18) * 0.3; }
      else if (t.shield > 0) { s.color.set("#4cb5ff").multiplyScalar(1.8); s.opacity = 0.25 + Math.min(1, t.shield / 60) * 0.45; }
      else if (t.flags & FLAG.prot) { s.color.set("#ffffff"); s.opacity = 0.3 + Math.sin(this.time * 14) * 0.2; }
      else e.shell.visible = false;
      e.shell.rotation.y += dt * 1.5;

      if (Math.hypot(t.x - e.tx, t.z - e.tz) > 0.42) {
        const jump = Math.hypot(t.x - e.tx, t.z - e.tz) > 4;
        e.tx = t.x; e.tz = t.z;
        const w = c.radius * 0.74;
        if (!jump) for (const q of [-1, 1]) this.fx.track(t.x - Math.sin(t.body) * w * q, t.z + Math.cos(t.body) * w * q, t.body);
      }
      if (puff && t.hp < c.hp * 0.3 && !(t.flags & FLAG.hide)) this.fx.burst({ x: t.x, y: 1, z: t.z, n: 1, color: "#59636e", speed: 0.6, up: 2.6, size: 0.34, life: 0.9, gravity: -1 });
      if (puff && t.flags & FLAG.poison) this.fx.burst({ x: t.x, y: 1, z: t.z, n: 2, color: "#9dff3c", glow: 1.3, speed: 1.4, up: 2.5, size: 0.2, life: 0.5, gravity: 2 });
      if (puff && t.flags & FLAG.cold) this.fx.burst({ x: t.x, y: 1.2, z: t.z, n: 1, color: c.accent, glow: 2.4, speed: 1.2, up: 1.5, size: 0.14, life: 0.45, gravity: -2 });
      if (puff && t.level >= 4) this.fx.burst({ x: t.x, y: 1.6, z: t.z, n: 1, color: c.accent, glow: 2.2, speed: 1, up: 3.4, size: 0.13, life: 0.7, gravity: 0 });
      if (puff && t.flags & FLAG.over) this.fx.burst({ x: t.x, y: 0.9, z: t.z, n: 1, color: "#ffd93d", glow: 2, speed: 2, up: 3, size: 0.12, life: 0.4 });
      if (t.flags & FLAG.dash) this.fx.burst({ x: t.x, y: 0.4, z: t.z, n: 2, color: e.color, glow: 1.8, speed: 1.5, up: 1, size: 0.3, life: 0.28, gravity: 0 });
    }
    for (const id of [...this.tanks.keys()]) if (!seen.has(id)) this.drop(id);

    let n = 0;
    for (const b of v.bullets) {
      if (n >= MAX_BULLETS) break;
      const speed = Math.hypot(b.vx, b.vz), owner = this.tanks.get(b.owner), [len, wide] = SHAPE[b.kind];
      quat.setFromAxisAngle(UP, -Math.atan2(b.vz, b.vx));
      this.bullets.setMatrixAt(n, m4.compose(v3.set(b.x, 0.9, b.z), quat, scl.set((0.35 + speed * 0.018) * len, wide, wide)));
      this.bullets.setColorAt(n++, col.set(TINT[b.kind] ?? owner?.color ?? "#ffffff").lerp(WHITE, 0.05).multiplyScalar(2.3));
    }
    for (let i = n; i < this.bullets.count; i++) this.bullets.setMatrixAt(i, HIDDEN);
    this.bullets.instanceMatrix.needsUpdate = true;
    this.bullets.instanceColor!.needsUpdate = true;

    this.drawZones(v);
    this.drawPods(v);
    this.world.update(this.time, v.crates, v.pickups);
    this.fx.update(dt);
  }

  /** Área marcada: o anel fecha e o bloco cai até a hora de explodir. */
  private drawZones(v: ViewState) {
    const seen = new Set<number>();
    for (const z of v.zones) {
      seen.add(z.id);
      let e = this.zones.get(z.id);
      if (!e) {
        const c = this.tanks.get(z.owner)?.color ?? "#a67cff", root = new Group(), big = z.r > 4;
        const flat = (geo: BufferGeometry, opacity: number) => {
          const m = new Mesh(geo, new MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, toneMapped: false }));
          m.rotation.x = -Math.PI / 2;
          root.add(m);
          return m;
        };
        flat(new RingGeometry(z.r - 0.14, z.r, 48), 0.95);
        const fill = flat(new CircleGeometry(z.r, 48), 0.28);
        const s = big ? 1.1 : 0.7, geo = new BoxGeometry(s, s, s);
        const block = new Mesh(geo, new MeshBasicMaterial({ color: new Color(c).multiplyScalar(1.3), toneMapped: false }));
        block.add(new LineSegments(new EdgesGeometry(geo), new LineBasicMaterial({ color: "#ffffff" })));
        if (big) for (let i = 1; i < 5; i++) { const k = block.clone(); const a = (i / 4) * Math.PI * 2; k.position.set(Math.cos(a) * z.r * 0.6, i * 0.8, Math.sin(a) * z.r * 0.6); block.add(k); }
        root.add(block);
        root.position.set(z.x, 0.07, z.z);
        this.scene.add(root);
        this.zones.set(z.id, (e = { root, fill, block, big }));
      }
      e.fill.scale.setScalar(Math.max(0.02, 1 - z.f));
      e.block.position.y = 0.6 + z.f * (e.big ? 16 : 9);
      e.block.rotation.set(z.f * 4, z.f * 5, 0);
    }
    for (const [id, z] of this.zones) if (!seen.has(id)) this.dropZone(id, z);
  }
  private dropZone(id: number, z: ZoneEntry) {
    this.scene.remove(z.root);
    z.root.traverse((o) => { if (o instanceof Mesh || o instanceof LineSegments) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); } });
    this.zones.delete(id);
  }
  private drawPods(v: ViewState) {
    const seen = new Set<number>();
    for (const p of v.pods) {
      seen.add(p.id);
      let g = this.pods.get(p.id);
      if (!g) {
        g = buildPod(this.tanks.get(p.owner)?.color ?? "#6f9bff");
        this.pods.set(p.id, g);
        this.scene.add(g);
      }
      g.position.set(p.x, Math.sin(this.time * 3 + p.id) * 0.05, p.z);
      g.rotation.y = -p.a;
    }
    for (const [id, g] of this.pods) if (!seen.has(id)) {
      this.scene.remove(g);
      g.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      this.pods.delete(id);
    }
  }

  /** Câmera de jogo: segue o ponto, com antecipação na direção da mira. */
  follow(x: number, z: number, ax: number, az: number, dt: number) {
    const { hw, hd } = this.map;
    const lx = Math.max(-5, Math.min(5, ax * 0.22)), lz = Math.max(-4, Math.min(4, az * 0.22));
    v3.set(Math.max(-hw + 16, Math.min(hw - 16, x + lx)), 0, Math.max(-hd + 9, Math.min(hd - 8, z + lz)));
    if (this.focus.distanceTo(v3) > 26) this.focus.copy(v3);
    else this.focus.lerp(v3, 1 - Math.exp(-dt * 7));
    // Em telas estreitas a câmera sobe, para manter a visão lateral.
    const k = Math.max(1, 1.5 / this.camera.aspect);
    this.place(this.focus.x, this.focus.z, 0, 28 * k, 12 * k, dt);
  }
  /** Câmera do menu: órbita lenta e baixa. */
  orbit(x: number, z: number, dt: number) {
    v3.set(x, 0, z);
    this.focus.lerp(v3, 1 - Math.exp(-dt * 0.9));
    const a = this.time * 0.05;
    this.place(this.focus.x, this.focus.z, Math.sin(a) * 17, 13, Math.cos(a) * 17, dt);
  }
  private place(x: number, z: number, ox: number, oy: number, oz: number, dt: number) {
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma ** 2 * 1.1 * this.shakeScale, t = this.time * 34;
    this.camera.position.set(x + ox + Math.sin(t) * s, oy + Math.sin(t * 1.3) * s * 0.5, z + oz + Math.cos(t * 1.13) * s);
    this.camera.lookAt(x + Math.sin(t * 0.9) * s * 0.4, 0, z);
    this.camera.updateMatrixWorld();
    this.sun.position.set(x - 16, 34, z + 14);
    this.sun.target.position.set(x, 0, z);
  }
  shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }

  ground(nx: number, ny: number): { x: number; z: number } {
    this.ray.setFromCamera(new Vector2(nx, ny), this.camera);
    const p = this.ray.ray.intersectPlane(GROUND, new Vector3());
    return p ? { x: p.x, z: p.z } : { x: 0, z: 0 };
  }
  /** Ponto do mundo em pixels de tela. */
  screen(x: number, y: number, z: number): { x: number; y: number; ok: boolean } {
    v3.set(x, y, z).project(this.camera);
    return { x: (v3.x * 0.5 + 0.5) * innerWidth, y: (-v3.y * 0.5 + 0.5) * innerHeight, ok: v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 };
  }

  // ───────────── eventos ─────────────

  event(e: SimEvent, me: number) {
    const fx = this.fx, color = (id: number) => this.tanks.get(id)?.color ?? "#ffffff";
    const light = (x: number, z: number, c: string, p: number, l?: number) => fx.flash(x, z, c, p * 0.45 * this.flashScale, l);
    switch (e.k) {
      case "shot": {
        const t = this.tanks.get(e.id);
        const r = t ? CLASSES[t.cls].radius + 0.9 : 1.6;
        const x = e.x + Math.cos(e.a) * r, z = e.z + Math.sin(e.a) * r;
        if (t) t.recoil = 1;
        fx.burst({ x, y: 0.9, z, n: 6, color: color(e.id), glow: 2.6, speed: 9, up: 1.2, size: 0.2, life: 0.18, dir: e.a, spread: 0.7, gravity: 0 });
        const kick = t ? CLASSES[t.cls].attack.damage * CLASSES[t.cls].attack.pellets : 20;
        light(x, z, color(e.id), 20 + kick);
        if (e.id === me) this.shake(0.06 + kick * 0.005);
        break;
      }
      case "bounce": fx.burst({ x: e.x, z: e.z, n: 6, color: "#cfe6ff", glow: 2, speed: 7, up: 2, size: 0.1, life: 0.25 }); break;
      case "puff": fx.burst({ x: e.x, z: e.z, n: 8, color: "#ffd9a0", glow: 1.6, speed: 6, up: 2.5, size: 0.14, life: 0.3 }); break;
      case "hit": {
        const t = this.tanks.get(e.id);
        if (t) t.flash = 1;
        fx.burst({ x: e.x, z: e.z, n: 10, color: "#fff1c9", glow: 2.4, speed: 9, up: 3, size: 0.15, life: 0.32, dir: e.a + Math.PI, spread: 1.6 });
        if (e.id === me) this.shake(0.2 + e.d * 0.008);
        break;
      }
      case "kill": {
        const c = color(e.id);
        fx.burst({ x: e.x, z: e.z, n: 34, color: "#ffb45c", glow: 3, speed: 13, up: 8, size: 0.34, life: 0.65 });
        fx.burst({ x: e.x, z: e.z, n: 26, color: c, glow: 1.1, speed: 10, up: 10, size: 0.42, life: 1.3, gravity: 20 });
        fx.burst({ x: e.x, z: e.z, n: 12, color: "#39424c", speed: 3, up: 4, size: 0.8, life: 1.2, gravity: -1 });
        fx.ring(e.x, e.z, 6, "#ffcf8a", 0.45);
        fx.ring(e.x, e.z, 3.4, c, 0.6);
        light(e.x, e.z, "#ffb45c", 320, 0.32);
        fx.burn(e.x, e.z, 1.7);
        const d = Math.hypot(e.x - this.focus.x, e.z - this.focus.z);
        this.shake(e.id === me ? 0.9 : Math.max(0, 0.55 - d * 0.02));
        break;
      }
      case "dash": fx.ring(e.x, e.z, 2.2, color(e.id), 0.3); break;
      case "super": {
        const c = this.tanks.get(e.id)?.cls, tint = c ? CLASSES[c].accent : color(e.id);
        fx.ring(e.x, e.z, c === "docker" ? RULES.composeRange : 4, tint, 0.55);
        fx.ring(e.x, e.z, 2.4, color(e.id), 0.4);
        fx.burst({ x: e.x, z: e.z, n: 26, color: tint, glow: 2.4, speed: 8, up: 8, size: 0.2, life: 0.6, gravity: 6 });
        light(e.x, e.z, tint, 160, 0.3);
        if (e.id === me) this.shake(0.35);
        break;
      }
      case "blast": {
        const c = color(e.by), big = e.r > 3.2;
        fx.ring(e.x, e.z, e.r * 1.25, c, 0.4);
        fx.burst({ x: e.x, z: e.z, n: big ? 46 : 20, color: "#ffc46b", glow: 2.8, speed: e.r * 3, up: big ? 10 : 6, size: big ? 0.4 : 0.26, life: 0.55 });
        fx.burst({ x: e.x, z: e.z, n: big ? 24 : 10, color: c, glow: 1.5, speed: e.r * 2.4, up: 7, size: 0.32, life: 0.8, gravity: 18 });
        light(e.x, e.z, c, big ? 380 : 140, 0.26);
        fx.burn(e.x, e.z, e.r * 0.7);
        this.shake(Math.max(0, (big ? 0.8 : 0.3) - Math.hypot(e.x - this.focus.x, e.z - this.focus.z) * 0.022));
        break;
      }
      case "own": fx.ring(e.x, e.z, 1.6, "#ffb347", 0.25); fx.burst({ x: e.x, z: e.z, n: 10, color: "#ffb347", glow: 2.6, speed: 9, up: 3, size: 0.14, life: 0.3 }); break;
      case "pod": fx.ring(e.x, e.z, 1.6, "#6f9bff", 0.35); fx.burst({ x: e.x, z: e.z, n: 14, color: "#6f9bff", glow: 1.8, speed: 5, up: e.up ? 6 : 4, size: 0.2, life: 0.5 }); break;
      case "level": {
        const t = this.tanks.get(e.id);
        this.grown.add(e.id);
        if (!t || !t.model.root.visible) break;
        const { x, z } = t.model.root.position, c = CLASSES[t.cls].accent;
        for (const [r, l] of [[3, 0.4], [4.6, 0.6], [6.2, 0.8]]) fx.ring(x, z, r, c, l);
        fx.burst({ x, z, n: 44, color: c, glow: 2.6, speed: 4, up: 15, size: 0.24, life: 1, gravity: 9 });
        light(x, z, c, 240, 0.5);
        break;
      }
      case "pickup": {
        const p = this.map.pickups[e.i], c = PICKUPS[e.kind].color;
        fx.ring(p.x, p.z, 2.8, c, 0.45);
        fx.burst({ x: p.x, z: p.z, n: 16, color: c, glow: 2, speed: 4, up: 7, size: 0.16, life: 0.6, gravity: 5 });
        break;
      }
      case "crate": {
        const c = this.map.crates[e.i];
        fx.burst({ x: c.x, z: c.z, n: 26, color: debrisOf(this.map.id), speed: 8, up: 8, size: 0.4, life: 0.9, gravity: 20 });
        this.shake(Math.max(0, 0.3 - Math.hypot(c.x - this.focus.x, c.z - this.focus.z) * 0.02));
        break;
      }
      case "spawn": fx.ring(e.x, e.z, 3, color(e.id), 0.6); light(e.x, e.z, color(e.id), 60, 0.3); break;
    }
  }
}
const WHITE = new Color("#ffffff");
