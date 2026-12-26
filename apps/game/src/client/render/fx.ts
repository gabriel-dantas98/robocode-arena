/** Efeitos com memória fixa: partículas, ondas, clarões e marcas de esteira. */
import {
  AdditiveBlending, BoxGeometry, CircleGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, PointLight, Quaternion, RingGeometry, Vector3, type Scene,
} from "three";

const MAX = 700, MARKS = 520;
const m4 = new Matrix4(), quat = new Quaternion(), pos = new Vector3(), scl = new Vector3(), col = new Color();
const UP = new Vector3(0, 1, 0), HIDDEN = new Matrix4().makeScale(0, 0, 0);

export type Burst = {
  x: number; y?: number; z: number; n: number; color: string; glow?: number;
  speed: number; up?: number; size: number; life: number; gravity?: number;
  /** Direção e abertura; sem direção, espalha em círculo. */
  dir?: number; spread?: number;
};

export class Fx {
  private mesh: InstancedMesh;
  private p = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0, g: 0, rot: 0 }));
  private cursor = 0;
  private rings: { mesh: Mesh<RingGeometry, MeshBasicMaterial>; life: number; max: number; size: number }[] = [];
  private lights: { light: PointLight; life: number; max: number; power: number }[] = [];
  private marks: InstancedMesh;
  private markAt = 0;
  private scorch: InstancedMesh;
  private scorchAt = 0;
  density = 1;

  constructor(scene: Scene) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ toneMapped: false }), MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.setColorAt(i, col.set("#fff")); }
    scene.add(this.mesh);
    for (let i = 0; i < 18; i++) {
      const mesh = new Mesh(
        new RingGeometry(0.82, 1, 40),
        new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, life: 0, max: 1, size: 1 });
    }
    // Quantidade fixa de luzes: mudar o número recompila os shaders.
    for (let i = 0; i < 4; i++) {
      const light = new PointLight("#fff", 0, 16, 1.6);
      scene.add(light);
      this.lights.push({ light, life: 0, max: 1, power: 0 });
    }
    const flat = (geo: PlaneGeometry | CircleGeometry, n: number, opacity: number) => {
      geo.rotateX(-Math.PI / 2);
      const m = new InstancedMesh(geo, new MeshBasicMaterial({ color: "#030507", transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n);
      m.frustumCulled = false;
      for (let i = 0; i < n; i++) m.setMatrixAt(i, HIDDEN);
      scene.add(m);
      return m;
    };
    this.marks = flat(new PlaneGeometry(0.34, 0.3), MARKS, 0.42);
    this.scorch = flat(new CircleGeometry(1, 12), 40, 0.4);
  }

  burst(b: Burst) {
    const n = Math.ceil(b.n * this.density);
    col.set(b.color).multiplyScalar(b.glow ?? 1);
    for (let i = 0; i < n; i++) {
      const k = this.cursor = (this.cursor + 1) % MAX;
      const a = b.dir === undefined ? Math.random() * Math.PI * 2 : b.dir + (Math.random() - 0.5) * (b.spread ?? 0.6);
      const v = b.speed * (0.35 + Math.random() * 0.65);
      const life = b.life * (0.6 + Math.random() * 0.4);
      Object.assign(this.p[k], {
        x: b.x, y: b.y ?? 0.8, z: b.z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (b.up ?? 3) * (0.3 + Math.random() * 0.9),
        life, max: life, size: b.size * (0.6 + Math.random() * 0.8), g: b.gravity ?? 14, rot: Math.random() * 6,
      });
      this.mesh.setColorAt(k, col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  ring(x: number, z: number, size: number, color: string, life = 0.4, y = 0.25) {
    const r = this.rings.reduce((a, b) => (b.life < a.life ? b : a));
    r.life = r.max = life;
    r.size = size;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color).multiplyScalar(1.6);
    r.mesh.visible = true;
  }
  flash(x: number, z: number, color: string, power: number, life = 0.12, y = 2.2) {
    const l = this.lights.reduce((a, b) => (b.life * b.power < a.life * a.power ? b : a));
    l.life = l.max = life;
    l.power = power;
    l.light.color.set(color);
    l.light.position.set(x, y, z);
  }
  track(x: number, z: number, body: number) {
    quat.setFromAxisAngle(UP, -body);
    this.marks.setMatrixAt(this.markAt, m4.compose(pos.set(x, 0.015, z), quat, scl.set(1, 1, 1)));
    this.markAt = (this.markAt + 1) % MARKS;
    this.marks.instanceMatrix.needsUpdate = true;
  }
  burn(x: number, z: number, size: number) {
    quat.setFromAxisAngle(UP, Math.random() * 6);
    this.scorch.setMatrixAt(this.scorchAt, m4.compose(pos.set(x, 0.02, z), quat, scl.setScalar(size)));
    this.scorchAt = (this.scorchAt + 1) % 40;
    this.scorch.instanceMatrix.needsUpdate = true;
  }
  clear() {
    for (let i = 0; i < MARKS; i++) this.marks.setMatrixAt(i, HIDDEN);
    for (let i = 0; i < 40; i++) this.scorch.setMatrixAt(i, HIDDEN);
    this.marks.instanceMatrix.needsUpdate = this.scorch.instanceMatrix.needsUpdate = true;
    for (const p of this.p) p.life = 0;
  }
  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      const p = this.p[i];
      if (p.life <= 0) { this.mesh.setMatrixAt(i, HIDDEN); continue; }
      p.life -= dt;
      p.vy -= p.g * dt;
      const drag = Math.exp(-dt * 2.4);
      p.vx *= drag; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.06) { p.y = 0.06; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.7; p.vz *= 0.7; }
      const s = p.size * Math.max(0, p.life / p.max);
      quat.setFromAxisAngle(UP, p.rot + p.life * 5);
      this.mesh.setMatrixAt(i, m4.compose(pos.set(p.x, p.y, p.z), quat, scl.setScalar(s)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const k = Math.max(0, r.life / r.max);
      r.mesh.scale.setScalar(Math.max(0.01, r.size * (1 - k * k)));
      r.mesh.material.opacity = k;
      r.mesh.visible = r.life > 0;
    }
    for (const l of this.lights) {
      l.life = Math.max(0, l.life - dt);
      l.light.intensity = l.power * (l.life / l.max);
    }
  }
}
