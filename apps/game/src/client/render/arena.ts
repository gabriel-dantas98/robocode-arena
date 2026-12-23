/** Cena da partida: mapa, tanques, projéteis, câmera e efeitos por evento. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, DirectionalLight, DynamicDrawUsage, Fog, Group,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, RingGeometry, Scene, SRGBColorSpace,
  Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CLASSES, MAPS, PICKUPS, TEAMS, type ClassId, type ModeId } from "../../shared/content";
import { FLAG, type NetTank } from "../../shared/protocol";
import type { SimEvent } from "../../shared/sim";
import type { ViewBullet } from "../predict";
import type { Quality } from "./engine";
import { Fx } from "./fx";
import { buildPickup, buildTank, type TankModel } from "./models";

export type ViewTank = NetTank & { name: string; color: string; team: number };
export type ViewState = {
  mode: ModeId; me: number; tanks: ViewTank[]; bullets: ViewBullet[]; crates: string; pickups: string;
};

const MAX_BULLETS = 220;
const m4 = new Matrix4(), quat = new Quaternion(), v3 = new Vector3(), scl = new Vector3(), col = new Color();
const UP = new Vector3(0, 1, 0), HIDDEN = new Matrix4().makeScale(0, 0, 0);
const GROUND = new Plane(UP, -0.8);

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** Sequência fixa para o cenário ficar igual em toda carga. */
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

type Entry = {
  model: TankModel; cls: ClassId; color: string; marker: Mesh<BufferGeometry, MeshBasicMaterial> | null;
  shell: Mesh<BufferGeometry, MeshBasicMaterial>; flash: number; recoil: number; tx: number; tz: number; lean: number; pop: number;
};

export class ArenaView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 16 / 9, 1, 160);
  readonly fx = new Fx(this.scene);
  shakeScale = 1;
  flashScale = 1;
  private map = MAPS.datacenter;
  private tanks = new Map<number, Entry>();
  private bullets: InstancedMesh;
  private crates: Mesh[] = [];
  private pickups: Group[] = [];
  private pads: MeshBasicMaterial[] = [];
  private sun = new DirectionalLight("#dfeaff", 2.6);
  private focus = new Vector3();
  private trauma = 0;
  private time = 0;
  private ray = new Raycaster();
  private smoke = 0;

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
    this.buildFloor();
    this.buildWalls();
    this.buildProps();
    this.bullets = new InstancedMesh(new CapsuleGeometry(0.13, 1, 3, 8).rotateZ(Math.PI / 2), new MeshBasicMaterial({ toneMapped: false }), MAX_BULLETS);
    this.bullets.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bullets.frustumCulled = false;
    for (let i = 0; i < MAX_BULLETS; i++) this.bullets.setColorAt(i, col.set("#fff"));
    this.scene.add(this.bullets);
  }
  setQuality(q: Quality) {
    this.fx.density = q === "low" ? 0.4 : q === "medium" ? 0.8 : 1;
    this.sun.shadow.mapSize.setScalar(q === "high" ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  // ───────────── cenário ─────────────

  private buildFloor() {
    const { hw, hd } = this.map, px = 24, rnd = seeded(77);
    const tex = canvas(hw * 2 * px, hd * 2 * px, (g) => {
      const W = hw * 2 * px, H = hd * 2 * px, tile = 2 * px;
      g.fillStyle = "#1b232c";
      g.fillRect(0, 0, W, H);
      for (let z = 0; z < hd; z++) {
        for (let x = 0; x < hw; x++) {
          const l = 14 + rnd() * 3.5;
          g.fillStyle = `hsl(210 22% ${l}%)`;
          g.fillRect(x * tile + 1, z * tile + 1, tile - 2, tile - 2);
          if (rnd() < 0.13) { // placa perfurada
            g.fillStyle = "#0d1319";
            for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) g.fillRect(x * tile + 7 + i * 7.5, z * tile + 7 + j * 7.5, 4, 4);
          }
        }
      }
      const X = (v: number) => (v + hw) * px, Z = (v: number) => (v + hd) * px;
      const line = (pts: number[][], color: string, w: number) => {
        g.strokeStyle = color; g.lineWidth = w; g.beginPath();
        pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
        g.stroke();
      };
      // Cabos: teal do lado Main, laranja do lado Fork.
      for (const [s, c] of [[-1, "47,224,200"], [1, "255,122,69"]] as const) {
        for (const o of [0, 0.35, 0.7]) {
          line([[s * 38.5, -26 + o], [s * (21 - o), -26 + o], [s * (21 - o), -8.6], [s * (17 - o), -8.6]], `rgba(${c},.38)`, 3);
          line([[s * 38.5, 26 - o], [s * (21 - o), 26 - o], [s * (21 - o), 8.6], [s * (17 - o), 8.6]], `rgba(${c},.38)`, 3);
        }
        g.fillStyle = `rgba(${c},.16)`;
        g.font = "800 150px Oxanium, sans-serif";
        g.textAlign = "center"; g.textBaseline = "middle";
        g.save();
        g.translate(X(s * 36), Z(0));
        g.rotate((s * -Math.PI) / 2);
        g.fillText(s < 0 ? "MAIN" : "FORK", 0, 0);
        g.restore();
      }
      g.strokeStyle = "rgba(210,225,240,.22)"; g.lineWidth = 5;
      g.beginPath(); g.arc(X(0), Z(0), 3.1 * px, 0, 7); g.stroke();
      g.setLineDash([26, 18]);
      g.beginPath(); g.arc(X(0), Z(0), 8.6 * px, 0, 7); g.stroke();
      g.setLineDash([]);
      for (const b of this.map.walls) { // faixa de segurança em volta dos racks
        g.strokeStyle = "rgba(255,196,84,.2)"; g.lineWidth = 6; g.setLineDash([14, 10]);
        g.strokeRect(X(b.x - b.hw - 0.45), Z(b.z - b.hd - 0.45), (b.hw * 2 + 0.9) * px, (b.hd * 2 + 0.9) * px);
      }
    });
    const floor = new Mesh(new PlaneGeometry(hw * 2, hd * 2), new MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const out = new Mesh(new PlaneGeometry(260, 220), new MeshStandardMaterial({ color: "#0b1016", roughness: 1 }));
    out.rotation.x = -Math.PI / 2;
    out.position.y = -0.4;
    this.scene.add(out);
  }

  private buildWalls() {
    const rnd = seeded(5), leds: [number, number, number, string][] = [];
    const U = 128;
    const front = (g: CanvasRenderingContext2D, light: boolean) => {
      g.fillStyle = light ? "#000" : "#222c37";
      g.fillRect(0, 0, U * 2, U * 2);
      for (let k = 0; k < 8; k++) {
        const y = k * 32;
        if (!light) {
          g.fillStyle = "#151c24"; g.fillRect(8, y + 3, U * 2 - 16, 26);
          g.fillStyle = "#2c3946"; g.fillRect(8, y + 3, U * 2 - 16, 2);
          g.fillStyle = "#0c1117";
          for (let i = 0; i < 9; i++) g.fillRect(18 + i * 13, y + 11, 8, 12);
        }
      }
      if (!leds.length) for (let k = 0; k < 8; k++) for (let i = 0; i < 7; i++)
        if (rnd() < 0.62) leds.push([150 + i * 13, k * 32 + 13, rnd(), rnd() < 0.72 ? "#35f0d2" : rnd() < 0.6 ? "#ffb03a" : "#ff5a4a"]);
      if (light) for (const [x, y, a, c] of leds) { g.globalAlpha = 0.45 + a * 0.55; g.fillStyle = c; g.fillRect(x, y, 6, 6); g.globalAlpha = 1; }
    };
    const map = canvas(U * 2, U * 2, (g) => front(g, false)), lit = canvas(U * 2, U * 2, (g) => front(g, true));
    for (const t of [map, lit]) t.wrapS = t.wrapT = RepeatWrapping;
    const side = new MeshStandardMaterial({ map, emissiveMap: lit, emissive: "#ffffff", emissiveIntensity: 2.4, roughness: 0.6, metalness: 0.5 });
    const cap = new MeshStandardMaterial({ color: "#2f3c49", roughness: 0.5, metalness: 0.55 });
    const sides: BufferGeometry[] = [], tops: BufferGeometry[] = [], edges: Record<string, BufferGeometry[]> = { a: [], b: [], n: [] };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);
    for (const b of this.map.walls) {
      const w = b.hw * 2, d = b.hd * 2;
      const g = new BoxGeometry(w, b.h, d);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4), len = face < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(len / 2)), uv.getY(i) * (b.h / 2));
      }
      sides.push(g.translate(b.x, b.h / 2, b.z));
      tops.push(box(w - 0.24, 0.14, d - 0.24, b.x, b.h + 0.02, b.z));
      if (w > 3 || d > 3) { // dutos sobre os racks longos
        const n = Math.floor(Math.max(w, d) / 2);
        for (let i = 0; i < n; i++) {
          const o = (i + 0.5) * (Math.max(w, d) / n) - Math.max(w, d) / 2;
          tops.push(box(0.8, 0.16, 0.8, b.x + (w > d ? o : 0), b.h + 0.14, b.z + (w > d ? 0 : o)));
        }
      }
      const e = 0.09, y = b.h + 0.05, k = edges[b.x < -9 ? "a" : b.x > 9 ? "b" : "n"];
      k.push(box(w, e, e, b.x, y, b.z - b.hd), box(w, e, e, b.x, y, b.z + b.hd), box(e, e, d, b.x - b.hw, y, b.z), box(e, e, d, b.x + b.hw, y, b.z));
    }
    // Mureta externa
    const { hw, hd } = this.map;
    for (const s of [-1, 1]) {
      tops.push(box(hw * 2 + 2, 1.1, 1, 0, 0.55, s * (hd + 0.5)), box(1, 1.1, hd * 2, s * (hw + 0.5), 0.55, 0));
      edges.n.push(box(hw * 2, 0.1, 0.1, 0, 1.12, s * hd));
      edges[s < 0 ? "a" : "b"].push(box(0.1, 0.1, hd * 2, s * hw, 1.12, 0));
    }
    const add = (list: BufferGeometry[], mat: MeshStandardMaterial | MeshBasicMaterial, shadow: boolean) => {
      const m = new Mesh(mergeGeometries(list), mat);
      m.castShadow = m.receiveShadow = shadow;
      this.scene.add(m);
    };
    add(sides, side, true);
    add(tops, cap, true);
    const neon = (c: string, k: number) => new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), toneMapped: false });
    add(edges.a, neon(TEAMS[0].color, 1.5), false);
    add(edges.b, neon(TEAMS[1].color, 1.7), false);
    add(edges.n, neon("#a9c4e0", 0.9), false);

    // Fileiras de racks ao redor, só para dar escala.
    const far = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), side, 130);
    let i = 0;
    for (let z = -46; z <= 46 && i < 130; z += 7) for (let x = -70; x <= 70 && i < 130; x += 9) {
      if (Math.abs(x) < hw + 5 && Math.abs(z) < hd + 5) continue;
      far.setMatrixAt(i++, m4.compose(v3.set(x, -0.4, z), quat.identity(), scl.set(6, 2.5 + rnd() * 5, 2)));
    }
    far.count = i;
    this.scene.add(far);
  }

  private buildProps() {
    const tex = canvas(128, 128, (g) => {
      g.fillStyle = "#8a5a2c"; g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#a06a36"; g.fillRect(8, 8, 112, 112);
      g.fillStyle = "#e9c48a"; g.fillRect(56, 0, 16, 128);
      g.fillStyle = "#2a1a0c"; g.fillRect(16, 84, 30, 22);
      g.fillStyle = "#f4e3c4"; g.fillRect(82, 18, 28, 20);
    });
    const mat = new MeshStandardMaterial({ map: tex, roughness: 0.85 });
    for (const c of this.map.crates) {
      const m = new Mesh(new BoxGeometry(c.hw * 2 - 0.06, c.h, c.hd * 2 - 0.06), mat);
      m.position.set(c.x, c.h / 2, c.z);
      m.castShadow = m.receiveShadow = true;
      this.crates.push(m);
      this.scene.add(m);
    }
    for (const p of this.map.pickups) {
      const g = buildPickup(p.kind, PICKUPS[p.kind].color);
      g.position.set(p.x, 1.3, p.z);
      this.pickups.push(g);
      const pad = new MeshBasicMaterial({ color: PICKUPS[p.kind].color, transparent: true, opacity: 0.5, depthWrite: false });
      const ring = new Mesh(new RingGeometry(1, 1.16, 32), pad);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.04, p.z);
      this.pads.push(pad);
      this.scene.add(g, ring);
    }
  }

  // ───────────── por quadro ─────────────

  private entry(t: ViewTank, mode: ModeId, me: number): Entry {
    let e = this.tanks.get(t.id);
    const color = mode === "teams" ? TEAMS[t.team]?.color ?? t.color : t.color;
    if (e && (e.cls !== t.cls || e.color !== color)) { this.drop(t.id); e = undefined; }
    if (e) return e;
    const model = buildTank(t.cls, color), r = CLASSES[t.cls].radius;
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
    e = { model, cls: t.cls, color, marker, shell, flash: 0, recoil: 0, tx: t.x, tz: t.z, lean: 0, pop: 0 };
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
      model.root.visible = alive;
      if (!alive) { e.pop = 0; e.tx = t.x; e.tz = t.z; continue; }
      e.pop = Math.min(1, e.pop + dt * 5);
      model.root.scale.setScalar(0.4 + 0.6 * (1 - (1 - e.pop) ** 3));
      model.root.position.set(t.x, 0, t.z);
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
      if (t.flags & FLAG.armor) { s.color.set("#ffb347").multiplyScalar(1.8); s.opacity = 0.75; }
      else if (t.shield > 0) { s.color.set("#4cb5ff").multiplyScalar(1.8); s.opacity = 0.25 + (t.shield / 50) * 0.45; }
      else if (t.flags & FLAG.prot) { s.color.set("#ffffff"); s.opacity = 0.3 + Math.sin(this.time * 14) * 0.2; }
      else e.shell.visible = false;
      e.shell.rotation.y += dt * 1.5;

      if (Math.hypot(t.x - e.tx, t.z - e.tz) > 0.42) {
        const jump = Math.hypot(t.x - e.tx, t.z - e.tz) > 4;
        e.tx = t.x; e.tz = t.z;
        const w = c.radius * 0.74;
        if (!jump) for (const q of [-1, 1]) this.fx.track(t.x - Math.sin(t.body) * w * q, t.z + Math.cos(t.body) * w * q, t.body);
      }
      if (puff && t.hp < c.hp * 0.35) this.fx.burst({ x: t.x, y: 1, z: t.z, n: 1, color: "#59636e", speed: 0.6, up: 2.6, size: 0.34, life: 0.9, gravity: -1 });
      if (puff && t.flags & FLAG.over) this.fx.burst({ x: t.x, y: 0.9, z: t.z, n: 1, color: "#ffd93d", glow: 2, speed: 2, up: 3, size: 0.12, life: 0.4 });
      if (t.flags & FLAG.dash) this.fx.burst({ x: t.x, y: 0.4, z: t.z, n: 2, color: e.color, glow: 1.8, speed: 1.5, up: 1, size: 0.3, life: 0.28, gravity: 0 });
    }
    for (const id of [...this.tanks.keys()]) if (!seen.has(id)) this.drop(id);

    let n = 0;
    for (const b of v.bullets) {
      if (n >= MAX_BULLETS) break;
      const speed = Math.hypot(b.vx, b.vz), owner = this.tanks.get(b.owner);
      const heavy = owner?.cls === "techdebt" ? 1.7 : owner?.cls === "segfault" ? 0.9 : 1.15;
      quat.setFromAxisAngle(UP, -Math.atan2(b.vz, b.vx));
      this.bullets.setMatrixAt(n, m4.compose(v3.set(b.x, 0.9, b.z), quat, scl.set(0.35 + speed * 0.018, heavy, heavy)));
      this.bullets.setColorAt(n++, col.set(owner?.color ?? "#ffffff").lerp(WHITE, 0.05).multiplyScalar(2.3));
    }
    for (let i = n; i < this.bullets.count; i++) this.bullets.setMatrixAt(i, HIDDEN);
    this.bullets.instanceMatrix.needsUpdate = true;
    this.bullets.instanceColor!.needsUpdate = true;

    this.crates.forEach((m, i) => { m.visible = v.crates[i] !== "0"; });
    this.pickups.forEach((g, i) => {
      const on = v.pickups[i] !== "0";
      g.visible = on;
      g.rotation.y = this.time * 1.8;
      g.position.y = 1.35 + Math.sin(this.time * 2.4 + i) * 0.16;
      this.pads[i].opacity = on ? 0.6 : 0.14;
    });
    this.fx.update(dt);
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
    const light = (x: number, z: number, c: string, p: number, l?: number) => fx.flash(x, z, c, p * this.flashScale, l);
    switch (e.k) {
      case "shot": {
        const t = this.tanks.get(e.id);
        const r = t ? CLASSES[t.cls].radius + 0.9 : 1.6;
        const x = e.x + Math.cos(e.a) * r, z = e.z + Math.sin(e.a) * r;
        if (t) t.recoil = 1;
        fx.burst({ x, y: 0.9, z, n: 5 * e.n, color: color(e.id), glow: 2.6, speed: 9, up: 1.2, size: 0.2, life: 0.18, dir: e.a, spread: 0.7, gravity: 0 });
        light(x, z, color(e.id), t?.cls === "segfault" ? 26 : 60);
        if (e.id === me) this.shake(t?.cls === "segfault" ? 0.1 : t?.cls === "techdebt" ? 0.26 : 0.3);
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
      case "tp":
        for (const [x, z] of [[e.x, e.z], [e.x2, e.z2]]) {
          fx.ring(x, z, 2.8, color(e.id), 0.42);
          fx.burst({ x, z, n: 20, color: color(e.id), glow: 2.4, speed: 5, up: 7, size: 0.18, life: 0.5, gravity: 4 });
          light(x, z, color(e.id), 90, 0.2);
        }
        break;
      case "ability": {
        const t = this.tanks.get(e.id);
        if (t) fx.ring(t.model.root.position.x, t.model.root.position.z, 3, t.color, 0.45);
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
        fx.burst({ x: c.x, z: c.z, n: 26, color: "#a06a36", speed: 8, up: 8, size: 0.4, life: 0.9, gravity: 20 });
        this.shake(Math.max(0, 0.3 - Math.hypot(c.x - this.focus.x, c.z - this.focus.z) * 0.02));
        break;
      }
      case "spawn": fx.ring(e.x, e.z, 3, color(e.id), 0.6); light(e.x, e.z, color(e.id), 60, 0.3); break;
    }
  }
}
const WHITE = new Color("#ffffff");
