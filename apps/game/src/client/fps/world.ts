/** Cenário em 3D do cluster: cada caixa da simulação vira um bloco com textura em metros. */
import { Color, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, NormalBlending, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, CircleGeometry, RepeatWrapping, RingGeometry, SphereGeometry, InstancedMesh, Matrix4, Sprite, SpriteMaterial, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WEAPONS, type Fire, type FpsMap, type Solid } from "../../shared/fps/content";
import { ENDING, nodeAt, PENDING, startPods, UP, VAGO } from "../../shared/fps/pods";
import { rising, topOf } from "../../shared/fps/live";
import { castWorld } from "../../shared/fps/sim";
import { Portals } from "./portals";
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
const LEVELS = ["#5fc552", "#f2cc0c", "#f2495c"].map((c) => new Color(c));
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
  private movers: { mesh: Mesh<BufferGeometry, MeshStandardMaterial>; mark: Mesh | null }[] = [];
  readonly portals: Portals | null = null;
  private blaze: ((time: number, dt: number) => void) | null = null;
  /** Incidente em curso. */ fire: Fire | null = null;
  private live = "";
  private time = 0;
  private tick = 0;
  /** Para onde leva cada portal agora. */ links: number[] | undefined;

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
    if (map.fires) this.warRoom(map);
    if (map.movers) {
      // Cada peça tem a altura toda e desliza para dentro do chão.
      const mats = new Map<Solid["mat"], MeshStandardMaterial>(), mark = new MeshBasicMaterial({ color: "#ffb000", transparent: true, opacity: 0.75 });
      for (const v of map.movers) {
        let m = mats.get(v.mat);
        if (!m) { const t = theme.tex[v.mat](); t.wrapS = t.wrapT = RepeatWrapping; mats.set(v.mat, (m = new MeshStandardMaterial({ map: t, ...bright }))); }
        const mesh = new Mesh(block(v, v.kind === "gate" ? 5 : TILE.step, false).translate(0, -v.y1, 0), v.kind === "bar" ? m.clone() : m);
        mesh.castShadow = mesh.receiveShadow = true;
        const line = v.kind === "gate" ? new Mesh(new BoxGeometry(v.x1 - v.x0, 0.04, v.z1 - v.z0).translate((v.x0 + v.x1) / 2, 0.03, (v.z0 + v.z1) / 2), mark) : null;
        g.add(mesh); if (line) g.add(line);
        this.movers.push({ mesh, mark: line });
      }
      this.setTick(0);
    }
    if (map.portals) { this.portals = new Portals(map); g.add(this.portals.group); }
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
  /** Vira-lata caramelo sentado, olhando para +x, de coleira com pager e chapéu. */
  private dog(root: Group, paint: (c: string) => MeshStandardMaterial, light: (c: string) => MeshBasicMaterial) {
    const fur = paint("#d98a3a"), pale = paint("#f3d3a2"), ear = paint("#7a431c"), black = paint("#1a1512"), white = paint("#ffffff"), red = paint("#c8372d"), hat = paint("#5b3a24"), band = paint("#e8b04a"), wood = paint("#8a4b2a"), led = light("#ff4d3a");
    const add = (geo: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number, turn = 0, tilt = 0) => { const p = new Mesh(geo, m); p.position.set(x, y, z); p.rotation.set(turn, 0, tilt); p.castShadow = true; root.add(p); };
    const ball = (w: number, h: number, d: number, n = 1) => new IcosahedronGeometry(1, n).scale(w / 2, h / 2, d / 2);
    // Cadeira.
    add(new BoxGeometry(0.1, 1.05, 0.72), wood, -0.46, 0.5, 0);
    // Corpo, peito claro, rabo.
    add(ball(0.74, 1.05, 0.78), fur, -0.02, 0.45, 0); add(ball(0.3, 0.72, 0.5), pale, 0.25, 0.45, 0); add(new CylinderGeometry(0.04, 0.09, 0.5, 6), fur, -0.3, 0.2, 0.5, 0.9);
    for (const z of [-1, 1]) {
      // Pernas esticadas e patas da frente no colo.
      add(new BoxGeometry(0.56, 0.18, 0.2), fur, 0.38, 0.1, z * 0.24); add(ball(0.2, 0.3, 0.26), pale, 0.68, 0.16, z * 0.24);
      add(new CylinderGeometry(0.075, 0.075, 0.5, 6), fur, 0.3, 0.45, z * 0.34, 0, 0.9); add(ball(0.18, 0.16, 0.18), pale, 0.5, 0.29, z * 0.32);
      // Olhos arregalados, pupila pequena; orelhas caídas.
      add(ball(0.2, 0.32, 0.3, 2), white, 0.27, 1.36, z * 0.17); add(ball(0.08, 0.12, 0.12), black, 0.365, 1.36, z * 0.15);
      add(new BoxGeometry(0.24, 0.5, 0.1), ear, -0.06, 1.2, z * 0.42, z * -0.22);
    }
    // Cabeça, focinho, nariz e o sorriso de quem não vai abrir o incidente.
    add(ball(0.72, 0.72, 0.8), fur, 0, 1.27, 0); add(ball(0.56, 0.32, 0.42), pale, 0.42, 1.12, 0); add(ball(0.18, 0.16, 0.22), black, 0.7, 1.2, 0);
    add(new BoxGeometry(0.03, 0.03, 0.26), black, 0.635, 1.05, 0); for (const z of [-1, 1]) add(new BoxGeometry(0.1, 0.03, 0.03), black, 0.6, 1.07, z * 0.145, 0, -0.5);
    // Coleira com o pager tocando.
    add(new CylinderGeometry(0.3, 0.32, 0.1, 10), red, 0.02, 0.91, 0); add(new BoxGeometry(0.08, 0.16, 0.22), black, 0.35, 0.8, 0); add(new BoxGeometry(0.02, 0.07, 0.14), led, 0.4, 0.82, 0);
    add(new CylinderGeometry(0.36, 0.36, 0.05, 12), hat, -0.03, 1.62, 0); add(new CylinderGeometry(0.2, 0.24, 0.26, 12), hat, -0.03, 1.76, 0); add(new CylinderGeometry(0.245, 0.25, 0.06, 12), band, -0.03, 1.67, 0);
  }
  /** O plantão: a mesa com café, o vira-lata caramelo que jura que está tudo bem, o colega dele e o fogo dos incidentes. */
  private warRoom(map: FpsMap) {
    const g = this.group, paint = (color: string) => new MeshStandardMaterial({ color, roughness: 0.8, flatShading: true }), light = (color: string) => new MeshBasicMaterial({ color });
    const box = (parent: Group, m: MeshStandardMaterial | MeshBasicMaterial, w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; parent.add(b); };
    const body = paint("#8d99a8"), dark = paint("#23282f"), screen = light("#10161c"), face = light("#ffd76a"), white = paint("#f4f1ea"), coffee = light("#3a2012");
    for (const side of [-1, 1]) {
      const r = new Group();
      if (side < 0) this.dog(r, paint, light);
      else {
        // O colega, um robô de chapéu coco.
        box(r, body, 0.62, 0.72, 0.7, 0, 0.36, 0); box(r, body, 0.6, 0.56, 0.66, 0.02, 1.04, 0); box(r, screen, 0.04, 0.4, 0.52, 0.33, 1.05, 0);
        box(r, face, 0.03, 0.12, 0.07, 0.36, 1.12, -0.13); box(r, face, 0.03, 0.12, 0.07, 0.36, 1.12, 0.13); box(r, face, 0.03, 0.04, 0.24, 0.36, 0.95, 0); box(r, face, 0.03, 0.05, 0.05, 0.36, 0.98, -0.14); box(r, face, 0.03, 0.05, 0.05, 0.36, 0.98, 0.14);
        box(r, dark, 0.72, 0.06, 0.78, 0.02, 1.35, 0); box(r, dark, 0.44, 0.26, 0.48, 0.02, 1.5, 0);
        box(r, body, 0.6, 0.16, 0.16, 0.5, 0.5, 0.36);
      }
      r.position.set(side * 2.95, 1.5, 0); r.rotation.y = side < 0 ? 0 : Math.PI;
      const mug = new Group(), cup = new Mesh(new CylinderGeometry(0.13, 0.11, 0.26, 12), white), top = new Mesh(new CylinderGeometry(0.11, 0.11, 0.02, 12), coffee);
      cup.position.y = 0.13; top.position.y = 0.26; mug.add(cup, top); box(mug, white, 0.05, 0.14, 0.12, 0, 0.13, 0.17);
      mug.position.set(side * 1.25, 1.9, side * 0.45);
      g.add(r, mug);
      if (side > 0) continue;
      const text = canvas(512, 256, (c) => {
        c.fillStyle = "#ffffff"; c.beginPath(); c.roundRect(12, 12, 488, 176, 40); c.fill(); c.beginPath(); c.moveTo(220, 180); c.lineTo(256, 246); c.lineTo(300, 180); c.fill();
        c.fillStyle = "#1c2128"; c.font = font(62); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("This is fine.", 256, 102);
      });
      // Abaixo do limiar do brilho: branco puro estoura e apaga o texto.
      const say = new Sprite(new SpriteMaterial({ map: text, color: "#b9bcc2", transparent: true, depthWrite: false }));
      say.scale.set(2.5, 1.25, 1); say.position.set(-2.95, 4.25, 0);
      g.add(say);
    }
    // Labaredas: as do alto das paredes nunca apagam; as do chão aparecem no incidente.
    const r = seeded(33), { top } = map.fires!, cone = new CylinderGeometry(0, 0.5, 1, 5, 1).translate(0, 0.5, 0), spots: { x: number; y: number; z: number; ground: boolean; h: number; s: number }[] = [];
    for (let x = -map.hw; x < map.hw; x += 1.7) for (const z of [-map.hd - 0.5, map.hd + 0.5]) spots.push({ x: x + r(), y: 7, z, ground: false, h: 0.9 + r() * 1.5, s: r() * 9 });
    for (let z = -map.hd; z < map.hd; z += 1.7) for (const x of [-map.hw - 0.5, map.hw + 0.5]) spots.push({ x, y: 7, z: z + r(), ground: false, h: 0.9 + r() * 1.5, s: r() * 9 });
    const low = [...map.solids.filter((s) => s.y0 < top), ...map.movers!];
    for (let x = -map.hw + 0.8; x < map.hw; x += 1.9) for (let z = -map.hd + 0.8; z < map.hd; z += 1.9) {
      const px = x + (r() - 0.5) * 1.1, pz = z + (r() - 0.5) * 1.1;
      if (!low.some((s) => px > s.x0 - 0.3 && px < s.x1 + 0.3 && pz > s.z0 - 0.3 && pz < s.z1 + 0.3)) spots.push({ x: px, y: 0, z: pz, ground: true, h: 0.7 + r() * 0.7, s: r() * 9 });
    }
    const outer = new InstancedMesh(cone, new MeshBasicMaterial({ color: "#ff5a1a", transparent: true, opacity: 0.62, depthWrite: false }), spots.length), inner = new InstancedMesh(cone, light("#ffd257"), spots.length), m = new Matrix4();
    outer.frustumCulled = inner.frustumCulled = false;
    // A mancha de brasa que cresce, e o alvo que pisca enquanto o pager toca.
    const ember = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ff3b2e", transparent: true, opacity: 0, depthWrite: false }));
    ember.position.y = 0.03;
    g.add(outer, inner, ember);
    let heat = 0, last: Fire | null = null;
    this.blaze = (time, dt) => {
      const f = this.fire;
      if (f) last = f;
      heat += ((f?.hot ? 1 : 0) - heat) * (1 - Math.exp(-dt * 6));
      ember.visible = !!last && (!!f || heat > 0.02);
      if (last) { ember.position.x = last.x; ember.position.z = last.z; ember.scale.setScalar(f && !f.hot ? 5 : Math.max(0.1, last.r)); }
      ember.material.opacity = f && !f.hot ? 0.35 + 0.3 * Math.sin(time * 9) : heat * 0.55;
      spots.forEach((s, i) => {
        const on = !s.ground ? 1 : last?.hot ? heat * Math.max(0, Math.min(1, (last.r - Math.hypot(s.x - last.x, s.z - last.z)) / 1.5)) : 0, h = on < 0.02 ? 0 : s.h * on * (0.75 + 0.35 * Math.sin(time * 7 + s.s) + 0.15 * Math.sin(time * 17 + s.s * 3));
        outer.setMatrixAt(i, m.makeScale(h * 0.62, h, h * 0.62).setPosition(s.x, s.y, s.z));
        inner.setMatrixAt(i, m.makeScale(h * 0.4, h * 0.62, h * 0.4).setPosition(s.x + 0.05, s.y, s.z + 0.05));
      });
      outer.instanceMatrix.needsUpdate = inner.instanceMatrix.needsUpdate = true;
    };
    this.blaze(0, 1);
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
  /** Põe cada peça móvel na altura deste tick, com fração. */
  setTick(tick: number) {
    this.tick = tick;
    this.map.movers?.forEach((v, i) => {
      const { mesh, mark } = this.movers[i], top = topOf(this.map, v, tick);
      mesh.position.y = top; mesh.visible = top > 0.02;
      // Verde, amarelo e vermelho, como os limites de um painel.
      if (v.kind === "bar") { const k = (top - 0.5) / 1.8; mesh.material.color.copy(LEVELS[0]).lerp(LEVELS[1], Math.min(1, k * 2)); if (k > 0.5) mesh.material.color.lerp(LEVELS[2], k * 2 - 1); }
      if (mark) mark.visible = rising(this.map, v, tick) && Math.sin(this.time * 10) > -0.4;
    });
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
    this.portals?.dispose();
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
    this.blaze?.(this.time, dt);
    if (this.links) this.portals?.update(dt, this.time, this.tick, this.links);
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
