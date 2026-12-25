/** Cenário em 3D do cluster: cada caixa da simulação vira um bloco com textura em metros. */
import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, NormalBlending, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RingGeometry, SphereGeometry, InstancedMesh, Matrix4, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WEAPONS, type FpsMap, type Solid } from "../../shared/fps/content";
import { ENDING, nodeAt, PENDING, startPods, UP, VAGO } from "../../shared/fps/pods";
import { castWorld } from "../../shared/fps/sim";
import { canvas, font, seeded } from "../render/world";
import { FPS_THEMES } from "./themes";
import { buildGun, type Gun } from "./models";

/** Caixa com a textura repetida por tamanho. Logotipos (`whole`) nunca são cortados na borda. `cut` divide as faces a cada tantos metros. */
function block(s: Solid, tile: number, whole: boolean, cut = Infinity): BufferGeometry {
  const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, seg = (v: number) => Math.max(1, Math.ceil(v / cut));
  const g = new BoxGeometry(w, h, d, seg(w), seg(h), seg(d)), uv = g.attributes.uv as BufferAttribute, face = g.attributes.normal;
  g.translate((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2);
  const n = (v: number) => (whole ? Math.max(1, Math.round(v / tile)) : v / tile);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n(face.getX(i) ? d : w), uv.getY(i) * n(face.getY(i) ? d : h));
  return g;
}
/** Alcance da sombra de canto, em metros, e as direções testadas em volta da normal. */
const NEAR = 1.6, FAN = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k / 6) * Math.PI * 2) * 0.8, Math.sin((k / 6) * Math.PI * 2) * 0.8]);
/** Sombra suave nos cantos, calculada uma vez e guardada na cor dos vértices: dá volume sem custo por quadro. */
function corners(g: BufferGeometry, map: FpsMap): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, color = new Float32Array(p.count * 3);
  g.computeBoundingBox();
  const b = g.boundingBox!, solids = map.solids.filter((s) => s.x0 < b.max.x + NEAR && s.x1 > b.min.x - NEAR && s.y0 < b.max.y + NEAR && s.y1 > b.min.y - NEAR && s.z0 < b.max.z + NEAR && s.z1 > b.min.z - NEAR), near = { ...map, solids };
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), o = { x: p.getX(i) + nx * 0.03, y: p.getY(i) + ny * 0.03, z: p.getZ(i) + nz * 0.03 };
    let open = 0;
    for (const [a, c] of FAN) {
      // Dois eixos quaisquer perpendiculares à normal bastam: as faces são sempre retas.
      const dx = nx * 0.6 + (nx ? 0 : a), dy = ny * 0.6 + (nx ? a : ny ? 0 : c), dz = nz * 0.6 + (nz ? 0 : c);
      open += Math.max(0, castWorld(near, { ...o, dx, dy, dz }, NEAR)) / NEAR;
    }
    color.fill(0.5 + 0.5 * (open / FAN.length), i * 3, i * 3 + 3);
  }
  g.setAttribute("color", new BufferAttribute(color, 3));
  return g;
}
const TILE: Record<Solid["mat"], number> = { wall: 4, deck: 2, step: 2, rack: 2, pod: 1.3, rail: 1, core: 3.5, roof: 4 };
/** Até onde vão as nuvens, em metros. */
const SKY = 90;
export class FpsWorld {
  readonly group = new Group();
  private guns: { root: Group; gun: Gun | null; ring: Mesh }[] = [];
  private pads: Mesh[] = [];
  private sky: Mesh;
  private pods: { mesh: Mesh; ghost: Group; state: string; size: number; to: number }[] = [];
  private calm: MeshStandardMaterial | null = null;
  private alert: MeshStandardMaterial | null = null;
  private holo = new MeshBasicMaterial({ color: "#ffc21a", transparent: true, opacity: 0.3, depthWrite: false });
  private signs: { node: number; ok: Mesh; bad: Mesh }[] = [];
  private eye: MeshStandardMaterial | null = null;
  /** O olho está aberto. */ open = false;
  /** Vento: põe cada nuvem no lugar dela neste instante. */
  private drift: ((time: number) => void) | null = null;
  private live = "";
  private time = 0;

  constructor(readonly map: FpsMap) {
    const { hw, hd } = map, g = this.group;
    const bright = { roughness: 0.75, metalness: 0.15 };
    const theme = FPS_THEMES[map.id], floor = canvas(1024, 1024, (c) => theme.floor(c, seeded(5)));
    floor.wrapS = floor.wrapT = RepeatWrapping;
    floor.repeat.set((hw * 2) / 16, (hd * 2) / 16);
    if (map.abyss) this.clouds(floor, map);
    else {
    const ground = new Mesh(corners(new PlaneGeometry(hw * 2, hd * 2, hw * 2, hd * 2).rotateX(-Math.PI / 2), map), new MeshStandardMaterial({ vertexColors: true, map: floor, ...bright }));
    ground.receiveShadow = true;
    g.add(ground);
    }

    for (const mat of Object.keys(TILE) as Solid["mat"][]) {
      const list = map.solids.filter((s) => s.mat === mat);
      if (!list.length) continue;
      const map2 = theme.tex[mat]();
      map2.wrapS = map2.wrapT = RepeatWrapping;
      const m = new Mesh(mergeGeometries(list.map((s) => corners(block(s, TILE[mat], mat === "pod" || mat === "core", 1), map))), new MeshStandardMaterial({ vertexColors: true, map: map2, ...bright, ...((mat === "rack" || mat === "roof") && { emissiveMap: map2, emissive: "#ffffff", emissiveIntensity: mat === "roof" ? 0.5 : 0.35 }) }));
      // O teto deixa a luz passar: sem isso, o mapa fechado ficaria escuro.
      if (mat === "core" && map.sight) { this.eye = m.material as MeshStandardMaterial; this.eye.emissiveMap = map2; this.eye.emissive.set("#ffffff"); }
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

    const sign = (l: FpsMap["labels"][number], text: string, color: string) => {
      const t = canvas(512, 160, (c) => { c.font = font(Math.min(120, 850 / text.length)); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = color; c.fillText(text, 256, 86); });
      const m = new Mesh(new PlaneGeometry(6.4, 2), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      m.position.set(l.x, l.y, l.z);
      m.rotation.y = l.turn;
      g.add(m);
      return m;
    };
    for (const l of map.labels) {
      const ok = sign(l, l.text, theme.label);
      if (map.sites) { const bad = sign(l, "NotReady", "#ff5a4a"); bad.visible = false; this.signs.push({ node: nodeAt(l.x, l.z), ok, bad }); }
    }
    if (map.sites) {
      const tex = theme.tex.pod();
      tex.wrapS = tex.wrapT = RepeatWrapping;
      this.calm = new MeshStandardMaterial({ map: tex, ...bright });
      const red = canvas(256, 256, (c) => {
        c.fillStyle = "#8f1d12"; c.fillRect(0, 0, 256, 256); c.fillStyle = "#ff5a3c"; c.fillRect(12, 12, 232, 232); c.fillStyle = "#d63a22"; c.fillRect(24, 24, 208, 208);
        c.fillStyle = "#fff1e8"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = font(68); c.fillText("OOM", 128, 108); c.font = font(38); c.fillText("Killed", 128, 164);
      });
      red.wrapS = red.wrapT = RepeatWrapping;
      this.alert = new MeshStandardMaterial({ map: red, ...bright, emissiveMap: red, emissive: "#ffffff" });
      for (const s of map.sites) {
        const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0;
        const mesh = new Mesh(block(s, TILE.pod, true).translate(-x, -s.y0, -z), this.calm), ghost = new Group();
        mesh.castShadow = mesh.receiveShadow = true;
        // Aviso: o contorno no chão e o volume que o pod vai ocupar.
        const line = new MeshBasicMaterial({ color: "#ffb000" });
        for (const [a, b, dx, dz] of [[w, 0.12, 0, d / 2], [w, 0.12, 0, -d / 2], [0.12, d, w / 2, 0], [0.12, d, -w / 2, 0]]) ghost.add(new Mesh(new BoxGeometry(a, 0.05, b).translate(dx, 0.04, dz), line));
        ghost.add(new Mesh(new BoxGeometry(w, h, d).translate(0, h / 2, 0), this.holo));
        mesh.position.set(x, s.y0, z); ghost.position.copy(mesh.position);
        g.add(mesh, ghost);
        this.pods.push({ mesh, ghost, state: VAGO, size: 0, to: 0 });
      }
      this.setPods(startPods(map) + "-");
      for (const p of this.pods) p.size = p.to;
    }
    for (const p of map.pads) {
      const base = new Mesh(new CylinderGeometry(0.95, 1.05, 0.08, 14), new MeshStandardMaterial({ color: "#1c2740", roughness: 0.5, metalness: 0.5 }));
      base.position.set(p.x, (p.y ?? 0) + 0.04, p.z);
      const beam = new Mesh(new CylinderGeometry(0.8, 0.8, 2.6, 14, 1, true), new MeshBasicMaterial({ color: "#7dff8a", transparent: true, opacity: map.abyss ? 0.32 : 0.16, blending: map.abyss ? NormalBlending : AdditiveBlending, side: DoubleSide, depthWrite: false }));
      beam.position.set(p.x, (p.y ?? 0) + 1.38, p.z);
      const disc = new Mesh(new RingGeometry(0.42, 0.8, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#7dff8a" }));
      disc.position.set(p.x, (p.y ?? 0) + 0.1, p.z);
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
  /** Mapa sem chão: um mar de nuvens embaixo e a rocha que sustenta cada ilha. */
  private clouds(tex: Texture, map: FpsMap) {
    const r = seeded(17), top = map.abyss! + 0.5, rocks: BufferGeometry[] = [];
    tex.repeat.set(9, 9);
    this.group.add(new Mesh(new PlaneGeometry(260, 260).rotateX(-Math.PI / 2).translate(0, top, 0), new MeshBasicMaterial({ map: tex })));
    // Cada nuvem anda com o vento e volta pelo outro lado.
    const mesh = new InstancedMesh(new IcosahedronGeometry(1, 1).scale(1.7, 0.62, 1.3), new MeshStandardMaterial({ color: "#d3e4f4", roughness: 1, flatShading: true, emissive: "#8fbce2", emissiveIntensity: 0.3 }), 320);
    const all = Array.from({ length: mesh.count }, () => ({ x: (r() * 2 - 1) * SKY, z: (r() * 2 - 1) * SKY, size: 1.2 + r() * 1.6, v: 1.4 + r() * 1.8 })), m = new Matrix4();
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.drift = (time) => {
      tex.offset.set(-time * 0.012, time * 0.003);
      all.forEach((c, i) => {
        const x = ((((c.x + c.v * time + SKY) % (2 * SKY)) + 2 * SKY) % (2 * SKY)) - SKY, far = Math.hypot(x, c.z);
        // Some e aparece longe, sem saltar; perto das ilhas, fica abaixo do piso.
        const size = (c.size + Math.max(0, far - 42) * 0.07) * Math.max(0.01, Math.min(1, (SKY - Math.abs(x)) / 12)), near = Math.min(1, Math.max(0, (52 - far) / 10));
        mesh.setMatrixAt(i, m.makeScale(size, size, size).setPosition(x, top + (Math.min(0, 3 - size * 0.62 - top) - 0.35 * size) * near, c.z));
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    this.drift(0);
    for (const s of map.solids) {
      const w = s.x1 - s.x0, d = s.z1 - s.z0;
      if (s.mat !== "deck" || w * d < 25 || s.y0 === 3.6 || (s.y0 >= 4 && s.y0 < 5)) continue;
      rocks.push(new CylinderGeometry(Math.SQRT1_2, 0.42, s.y0 - 0.5, 4, 1).rotateY(Math.PI / 4).scale(w * 0.97, 1, d * 0.97).translate((s.x0 + s.x1) / 2, (s.y0 + 0.5) / 2, (s.z0 + s.z1) / 2));
    }
    this.group.add(new Mesh(mergeGeometries(rocks), new MeshStandardMaterial({ color: "#3f566c", roughness: 1, flatShading: true })));
  }
  /** Aplica o estado dos pods; devolve o que caiu e o que subiu. */
  setPods(d: string): { x: number; y: number; z: number; up: boolean }[] {
    if (d === this.live) return [];
    const first = !this.live, out: { x: number; y: number; z: number; up: boolean }[] = [];
    this.live = d;
    this.pods.forEach((p, i) => {
      const now = d[i], to = now === UP || now === ENDING ? 1 : 0;
      if (to !== p.to && !first) out.push({ ...p.mesh.position, up: !!to });
      p.state = now; p.to = to;
      p.ghost.visible = now === PENDING;
      p.mesh.material = now === ENDING ? this.alert! : this.calm!;
    });
    for (const s of this.signs) { s.bad.visible = d.at(-1) === String(s.node); s.ok.visible = !s.bad.visible; }
    return out;
  }
  dispose() {
    for (const p of this.guns) p.gun?.dispose();
    this.group.traverse((o) => {
      if (!(o instanceof Mesh) || o.userData.shared) return;
      o.geometry.dispose();
      const m = o.material as MeshStandardMaterial;
      m.map?.dispose(); m.dispose();
    });
    for (const m of [this.calm, this.alert, this.holo]) { (m as MeshStandardMaterial | null)?.map?.dispose(); m?.dispose(); }
  }
  update(dt: number, pickups: string, eye: { x: number; y: number; z: number }) {
    this.time += dt;
    this.sky.position.set(eye.x, 0, eye.z);
    if (this.drift) { this.drift(this.time); this.sky.rotation.y = this.time * 0.004; }
    if (this.alert) this.alert.emissiveIntensity = 0.4 + 0.4 * Math.sin(this.time * 9);
    if (this.eye) this.eye.emissiveIntensity = this.open ? 1.6 + 0.6 * Math.sin(this.time * 10) : 0.25;
    this.holo.opacity = 0.34 + 0.12 * Math.sin(this.time * 6);
    for (const p of this.pods) {
      p.size += Math.sign(p.to - p.size) * Math.min(Math.abs(p.to - p.size), dt * 6);
      p.mesh.visible = p.size > 0.01;
      p.mesh.scale.y = Math.max(0.01, p.size);
    }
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
