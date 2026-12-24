/** Cenário de cada mapa: chão, paredes, caixas, power-ups e nuvens, tudo desenhado por código. */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, RingGeometry, SRGBColorSpace, Texture, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAPS, PICKUPS, TEAMS, type Box, type MapDef, type MapId } from "../../shared/content";
import { buildPickup } from "./models";

type G2 = CanvasRenderingContext2D;
const PX = 24;
export const canvas = (w: number, h: number, draw: (g: G2) => void) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** Sequência fixa para o cenário ficar igual em toda carga. */
export const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
export const font = (px: number, w = 800) => `${w} ${px}px Oxanium, sans-serif`;

/** Pincel em metros sobre a textura do chão. */
class Floor {
  constructor(readonly g: G2, readonly m: MapDef) {}
  X = (v: number) => (v + this.m.hw) * PX;
  Z = (v: number) => (v + this.m.hd) * PX;
  rect(x0: number, z0: number, x1: number, z1: number, fill: string) {
    this.g.fillStyle = fill;
    this.g.fillRect(this.X(x0), this.Z(z0), (x1 - x0) * PX, (z1 - z0) * PX);
  }
  frame(x0: number, z0: number, x1: number, z1: number, stroke: string, w = 3, dash: number[] = []) {
    this.g.strokeStyle = stroke; this.g.lineWidth = w; this.g.setLineDash(dash);
    this.g.strokeRect(this.X(x0), this.Z(z0), (x1 - x0) * PX, (z1 - z0) * PX);
    this.g.setLineDash([]);
  }
  line(pts: number[][], stroke: string, w: number) {
    this.g.strokeStyle = stroke; this.g.lineWidth = w; this.g.lineJoin = "round"; this.g.beginPath();
    pts.forEach(([x, z], i) => (i ? this.g.lineTo(this.X(x), this.Z(z)) : this.g.moveTo(this.X(x), this.Z(z))));
    this.g.stroke();
  }
  text(s: string, x: number, z: number, px: number, fill: string, align: CanvasTextAlign = "left", turn = 0) {
    this.g.save();
    this.g.translate(this.X(x), this.Z(z));
    this.g.rotate(turn);
    this.g.font = font(px); this.g.fillStyle = fill; this.g.textAlign = align; this.g.textBaseline = "middle";
    this.g.fillText(s, 0, 0);
    this.g.restore();
  }
  tiles(size: number, color: (rnd: () => number) => string, seed: number) {
    const rnd = seeded(seed), { hw, hd } = this.m;
    for (let z = -hd; z < hd; z += size) for (let x = -hw; x < hw; x += size) this.rect(x + 0.04, z + 0.04, x + size - 0.04, z + size - 0.04, color(rnd));
  }
}
export const heptagon = (g: G2, x: number, y: number, r: number) => {
  g.beginPath();
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i / 7) * Math.PI * 2; g[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath();
};
export const helm = (g: G2, x: number, y: number, r: number, stroke: string, w: number) => {
  g.strokeStyle = stroke; g.lineWidth = w;
  g.beginPath(); g.arc(x, y, r * 0.56, 0, 7); g.stroke();
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
    g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.16, y + Math.sin(a) * r * 0.16); g.lineTo(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86); g.stroke();
  }
};

type Theme = {
  sky: string; ground: string; cap: string; rim: string;
  floor(f: Floor): void;
  side(g: G2, light: boolean): void;
  crate(g: G2): void;
  /** Cor dos detritos da caixa. */
  debris: string;
};
const cardboard = (g: G2) => {
  g.fillStyle = "#8a5a2c"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#a06a36"; g.fillRect(8, 8, 112, 112);
  g.fillStyle = "#e9c48a"; g.fillRect(56, 0, 16, 128);
  g.fillStyle = "#2a1a0c"; g.fillRect(16, 84, 30, 22);
  g.fillStyle = "#f4e3c4"; g.fillRect(82, 18, 28, 20);
};
const teamCorners = (f: Floor, alpha = 0.16) => {
  for (const [s, t] of [[-1, 0], [1, 1]] as const) f.text(TEAMS[t].name.toUpperCase(), s * 37, 0, 110, `${TEAMS[t].color}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`, "center", (s * -Math.PI) / 2);
};

const THEMES: Record<MapId, Theme> = {
  datacenter: {
    sky: "#070b10", ground: "#0b1016", cap: "#2f3c49", rim: "#a9c4e0", debris: "#a06a36", crate: cardboard,
    floor(f) {
      const { g } = f, rnd = seeded(77);
      f.tiles(2, (r) => `hsl(210 22% ${14 + r() * 3.5}%)`, 77);
      for (let z = -28; z < 28; z += 2) for (let x = -40; x < 40; x += 2) if (rnd() < 0.13) { // placa perfurada
        g.fillStyle = "#0d1319";
        for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) g.fillRect(f.X(x) + 7 + i * 7.5, f.Z(z) + 7 + j * 7.5, 4, 4);
      }
      // Cabos: teal do lado Main, laranja do lado Fork.
      for (const [s, c] of [[-1, "47,224,200"], [1, "255,122,69"]] as const) for (const o of [0, 0.35, 0.7]) for (const k of [-1, 1])
        f.line([[s * 38.5, k * (26 - o)], [s * (21 - o), k * (26 - o)], [s * (21 - o), k * 8.6], [s * (17 - o), k * 8.6]], `rgba(${c},.38)`, 3);
      teamCorners(f);
      g.strokeStyle = "rgba(210,225,240,.22)"; g.lineWidth = 5;
      g.beginPath(); g.arc(f.X(0), f.Z(0), 3.1 * PX, 0, 7); g.stroke();
      for (const b of f.m.walls) f.frame(b.x - b.hw - 0.45, b.z - b.hd - 0.45, b.x + b.hw + 0.45, b.z + b.hd + 0.45, "rgba(255,196,84,.2)", 6, [14, 10]);
    },
    side(g, light) {
      const rnd = seeded(5);
      g.fillStyle = light ? "#000" : "#222c37"; g.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 8; k++) {
        const y = k * 32;
        if (!light) {
          g.fillStyle = "#151c24"; g.fillRect(8, y + 3, 240, 26);
          g.fillStyle = "#2c3946"; g.fillRect(8, y + 3, 240, 2);
          g.fillStyle = "#0c1117"; for (let i = 0; i < 9; i++) g.fillRect(18 + i * 13, y + 11, 8, 12);
          continue;
        }
        for (let i = 0; i < 7; i++) if (rnd() < 0.62) {
          g.globalAlpha = 0.45 + rnd() * 0.55;
          g.fillStyle = rnd() < 0.72 ? "#35f0d2" : rnd() < 0.6 ? "#ffb03a" : "#ff5a4a";
          g.fillRect(150 + i * 13, y + 13, 6, 6);
          g.globalAlpha = 1;
        }
      }
    },
  },

  grafana: {
    sky: "#0b0c10", ground: "#101217", cap: "#2a2d35", rim: "#ff9830", debris: "#f2495c",
    crate(g) {
      g.fillStyle = "#5e1620"; g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#c4162a"; g.fillRect(8, 8, 112, 112);
      g.fillStyle = "#fff"; g.font = font(84); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("!", 64, 58);
      g.font = font(17); g.fillText("FIRING", 64, 106);
    },
    floor(f) {
      const { g } = f;
      f.rect(-40, -28, 40, 28, "#111217");
      const panel = (x0: number, z0: number, x1: number, z1: number, name: string) => {
        f.rect(x0, z0, x1, z1, "#1b1d24");
        f.frame(x0, z0, x1, z1, "#33363f", 3);
        f.text(name, x0 + 0.6, z0 + 0.9, 24, "#c9ccd6");
      };
      const grid = (x0: number, z0: number, x1: number, z1: number, labels: string[]) => {
        for (let i = 0; i <= 5; i++) {
          const z = z1 - ((z1 - z0) * i) / 5;
          f.line([[x0, z], [x1, z]], "#2b2e37", 2);
          f.text(labels[i] ?? "", x0 - 0.3, z, 17, "#7d818d", "right");
        }
      };
      const wave = (x0: number, x1: number, base: number, amp: number, seed: number, c: string) => {
        const r = seeded(seed), a = r() * 9, pts: number[][] = [];
        for (let i = 0; i <= 90; i++) pts.push([x0 + ((x1 - x0) * i) / 90, base + Math.sin(i * 0.13 + a) * amp + Math.sin(i * 0.47 + a) * amp * 0.35 + (r() - 0.5) * amp * 0.5]);
        f.line(pts, c, 5);
      };
      // Barra superior do painel.
      f.rect(-39.5, -27.6, 39.5, -25.6, "#181b1f");
      f.text("Produção / Sexta-feira, 17h58", -38.8, -26.6, 27, "#dfe2ea");
      f.text("Últimos 5 minutos    Atualiza a cada 5 s", 38.8, -26.6, 22, "#a3a8b5", "right");
      panel(-39.5, 8, -10.5, 22.2, "Erros por serviço");
      grid(-36.5, 10.6, -11.2, 20.2, ["0", "20", "40", "60", "80", "100"]);
      panel(10.5, 7.6, 39.5, 22.2, "Latência p99 (ms)");
      grid(12.6, 9.8, 38.6, 20.6, ["0", "200", "400", "600", "800", "1s"]);
      wave(12.6, 38.6, 18.2, 0.7, 3, "#73bf6988"); wave(12.6, 38.6, 19.6, 0.4, 5, "#b877d988");
      panel(-39.5, -22.2, -10.5, -7.6, "Requisições por segundo");
      grid(-37.6, -20.6, -11.2, -9.6, ["0", "1k", "2k", "3k", "4k", "5k"]);
      wave(-37.6, -11.2, -18, 0.7, 11, "#ff983088"); wave(-37.6, -11.2, -12.4, 0.5, 13, "#73bf6988");
      panel(10.5, -22.2, 39.5, -8, "Custo da cloud (R$)");
      grid(13.4, -20.4, 38.6, -10.4, ["0", "ok", "hm", "ué", "eita", "RIP"]);
      panel(-9.5, -7, 9.5, 7, "");
      // Medidor no centro.
      for (const [a, b, c] of [[0, 0.6, "#73bf69"], [0.6, 0.82, "#fade2a"], [0.82, 1, "#f2495c"]] as const) {
        g.strokeStyle = `${c}aa`; g.lineWidth = 26;
        g.beginPath(); g.arc(f.X(0), f.Z(0), 4.4 * PX, Math.PI * (0.8 + a * 1.4), Math.PI * (0.8 + b * 1.4)); g.stroke();
      }
      f.text("CPU", 0, 3.9, 30, "#c9ccd6", "center");
      panel(-39.5, -6.6, -10.5, 6.8, "Uptime"); panel(10.5, -6.6, 39.5, 6.6, "Incidentes");
      f.text("99,9%", -30.5, 1, 92, "#73bf6955", "center"); f.text("42", 30.5, 1, 110, "#f2495c55", "center");
      panel(-9.5, 8, 9.5, 22.2, "Logs"); panel(-9.5, -22.2, 9.5, -8, "Alertas");
      const logs = ["ERROR timeout", "WARN  retry 3/3", "INFO  tudo certo", "ERROR era DNS", "INFO  era DNS", "FATAL sempre DNS"];
      logs.forEach((l, i) => f.text(l, -8.6, 11 + i * 1.7, 22, l[0] === "I" ? "#73bf6977" : l[0] === "W" ? "#fade2a77" : "#f2495c88"));
      logs.forEach((_, i) => f.text(i % 2 ? "Resolvido" : "Disparando", -8.6, -19.4 + i * 1.8, 22, i % 2 ? "#73bf6977" : "#f2495c88"));
      teamCorners(f, 0.13);
    },
    side(g, light) {
      g.fillStyle = light ? "#000" : "#1b1e25"; g.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 8; k++) { g.fillStyle = light ? `rgba(255,255,255,${0.1 + k * 0.03})` : "#2b2f39"; g.fillRect(0, 232 - k * 30, 256, light ? 3 : 14); }
    },
  },

  cluster: {
    sky: "#060d1f", ground: "#0a1430", cap: "#23428c", rim: "#7ea6ff", debris: "#4f86ff",
    crate(g) {
      g.fillStyle = "#17347f"; g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#2f62d9"; g.fillRect(7, 7, 114, 114);
      g.fillStyle = "#e8efff"; heptagon(g, 64, 54, 38); g.fill();
      helm(g, 64, 54, 32, "#2f62d9", 5);
      g.fillStyle = "#e8efff"; g.font = font(20); g.textAlign = "center"; g.fillText("pod", 64, 114);
    },
    floor(f) {
      const { g } = f;
      f.rect(-40, -28, 40, 28, "#0d1a3c");
      // Malha de heptágonos ao fundo.
      g.strokeStyle = "rgba(110,150,255,.13)"; g.lineWidth = 2;
      for (let z = 0; z < 13; z++) for (let x = 0; x < 19; x++) { heptagon(g, f.X(-40 + x * 4.5 + (z % 2) * 2.25), f.Z(-27 + z * 4.5), 2 * PX); g.stroke(); }
      const names = ["node-1", "node-2", "node-3", "node-4"];
      [[-22, -15], [22, -15], [-22, 15], [22, 15]].forEach(([x, z], i) => {
        // Rede ligando cada node ao control plane.
        for (const o of [-0.4, 0, 0.4]) f.line([[Math.sign(x) * 13, z + o], [o, z + o], [o, 0]], "rgba(120,165,255,.34)", 4);
        f.rect(x - 9, z - 7.6, x + 9, z + 7.6, "#15295f");
        f.frame(x - 9, z - 7.6, x + 9, z + 7.6, "#3e66c6", 4, [16, 10]);
        f.text(names[i], x - 7.4, z - 5.4, 30, "#a9c3ff");
        f.text(i === 2 ? "NotReady" : "Ready", x + 7.4, z - 5.4, 24, i === 2 ? "#ffb347" : "#7dffb0", "right");
        f.text("kubelet    kube-proxy", x, z + 5.6, 19, "#6e8fd8", "center");
      });
      g.fillStyle = "#1c3a8c"; heptagon(g, f.X(0), f.Z(0), 6.6 * PX); g.fill();
      g.strokeStyle = "#7ea6ff"; g.lineWidth = 5; g.stroke();
      helm(g, f.X(0), f.Z(0), 5.4 * PX, "rgba(200,216,255,.35)", 12);
      f.text("control plane", 0, -8.6, 26, "#c9d8ff", "center"); f.text("etcd    scheduler    api-server", 0, 8.9, 19, "#8fb0ff", "center");
      teamCorners(f);
    },
    side(g, light) {
      g.fillStyle = light ? "#000" : "#1b3272"; g.fillRect(0, 0, 256, 256);
      if (!light) { g.fillStyle = "#234394"; g.fillRect(10, 10, 236, 236); g.fillStyle = "#15275a"; g.fillRect(124, 0, 8, 256); }
      for (const x of [64, 192]) {
        if (light) { g.globalAlpha = 0.5; helm(g, x, 128, 40, "#8fb4ff", 6); g.globalAlpha = 1; } else { g.fillStyle = "#16296080"; heptagon(g, x, 128, 48); g.fill(); }
      }
    },
  },

  landscape: {
    sky: "#101a24", ground: "#16222e", cap: "#e9eff4", rim: "#c7d6e2", debris: "#d9b36c",
    crate(g) {
      g.fillStyle = "#b98f45"; g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#e0bd7a"; g.fillRect(7, 7, 114, 114);
      g.strokeStyle = "#8a6526"; g.lineWidth = 5; g.setLineDash([12, 8]); g.strokeRect(18, 18, 92, 92); g.setLineDash([]);
      g.fillStyle = "#5d4214"; g.font = font(19); g.textAlign = "center"; g.fillText("sandbox", 64, 70);
    },
    floor(f) {
      f.rect(-40, -28, 40, 28, "#243442");
      f.tiles(4, (r) => `hsl(207 28% ${20 + r() * 1.6}%)`, 9);
      const zones: [number, number, string, string][] = [
        [-1, -1, "#f5a623", "App Definition"], [1, -1, "#4f9dff", "Orquestração"], [1, 1, "#ff6b5e", "Observabilidade"], [-1, 1, "#43c98a", "Runtime"],
      ];
      for (const [sx, sz, c, name] of zones) {
        const x0 = sx < 0 ? -35 : 9.4, x1 = sx < 0 ? -9.4 : 35, z0 = sz < 0 ? -22 : 4.2, z1 = sz < 0 ? -4.2 : 22;
        f.rect(x0, z0, x1, z1, `${c}2b`);
        f.frame(x0, z0, x1, z1, `${c}cc`, 6);
        f.rect(x0, sz < 0 ? z0 : z1 - 2.1, x1, sz < 0 ? z0 + 2.1 : z1, `${c}cc`);
        f.text(name, (x0 + x1) / 2, sz < 0 ? z0 + 1.1 : z1 - 1.0, 34, "#101a24", "center");
      }
      f.frame(-7.6, -10, 7.6, 10, "#dfe9f277", 5);
      f.text("Graduados", 0, -4.6, 28, "#dfe9f2aa", "center"); f.text("Você está aqui", 0, 4.6, 26, "#dfe9f2aa", "center");
      teamCorners(f);
    },
    side(g, light) {
      g.fillStyle = light ? "#000" : "#cfdbe4"; g.fillRect(0, 0, 256, 256);
      if (!light) { g.fillStyle = "#aebdc9"; g.fillRect(0, 170, 256, 86); g.fillStyle = "#8fa1af"; g.fillRect(0, 236, 256, 20); }
    },
  },
};
export const debrisOf = (id: MapId) => THEMES[id].debris;

const m4 = new Matrix4(), quat = new Quaternion(), pos = new Vector3(), scl = new Vector3();
const boxGeo = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);

export class World3D {
  readonly group = new Group();
  readonly sky: string;
  readonly crates: Mesh[] = [];
  private pickups: Group[] = [];
  private pads: MeshBasicMaterial[] = [];
  private clouds!: InstancedMesh;
  private puffs: { x: number; y: number; z: number; s: number; o: number }[] = [];
  private textures: Texture[] = [];

  constructor(readonly id: MapId) {
    const map = MAPS[id], th = THEMES[id];
    this.sky = th.sky;
    const tex = (w: number, h: number, draw: (g: G2) => void) => { const t = canvas(w, h, draw); this.textures.push(t); return t; };
    const flat = (geo: BufferGeometry, mat: MeshStandardMaterial, y: number) => {
      const m = new Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      this.group.add(m);
      return m;
    };
    flat(new PlaneGeometry(map.hw * 2, map.hd * 2), new MeshStandardMaterial({
      map: tex(map.hw * 2 * PX, map.hd * 2 * PX, (g) => th.floor(new Floor(g, map))), roughness: 0.62, metalness: 0.2,
    }), 0).receiveShadow = true;
    flat(new PlaneGeometry(260, 220), new MeshStandardMaterial({ color: th.ground, roughness: 1 }), -0.4);
    this.walls(map, th, tex);
    this.labels(map.walls.filter((b) => b.label), tex);
    this.props(map, th, tex);
    this.cloudBank(map);
  }

  private walls(map: MapDef, th: Theme, tex: (w: number, h: number, d: (g: G2) => void) => Texture) {
    const skin = tex(256, 256, (g) => th.side(g, false)), lit = tex(256, 256, (g) => th.side(g, true));
    for (const t of [skin, lit]) t.wrapS = t.wrapT = RepeatWrapping;
    const side = new MeshStandardMaterial({ map: skin, emissiveMap: lit, emissive: "#ffffff", emissiveIntensity: 2.4, roughness: 0.6, metalness: 0.4 });
    const cap = new MeshStandardMaterial({ color: th.cap, roughness: 0.5, metalness: this.id === "landscape" ? 0.05 : 0.5 });
    const sides: BufferGeometry[] = [], tops: BufferGeometry[] = [], edges = new Map<string, BufferGeometry[]>();
    const edge = (c: string, ...g: BufferGeometry[]) => edges.set(c, [...(edges.get(c) ?? []), ...g]);
    for (const b of map.walls) {
      const w = b.hw * 2, d = b.hd * 2, g = new BoxGeometry(w, b.h, d), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4), len = face < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(len / 2)), uv.getY(i) * (b.h / 2));
      }
      sides.push(g.translate(b.x, b.h / 2, b.z));
      tops.push(boxGeo(w - 0.2, 0.14, d - 0.2, b.x, b.h + 0.02, b.z));
      if (this.id === "datacenter" && (w > 3 || d > 3)) { // dutos sobre os racks longos
        const n = Math.floor(Math.max(w, d) / 2);
        for (let i = 0; i < n; i++) {
          const o = (i + 0.5) * (Math.max(w, d) / n) - Math.max(w, d) / 2;
          tops.push(boxGeo(0.8, 0.16, 0.8, b.x + (w > d ? o : 0), b.h + 0.14, b.z + (w > d ? 0 : o)));
        }
      }
      const e = 0.1, y = b.h + 0.05;
      edge(b.tint ?? (b.x < -9 ? TEAMS[0].color : b.x > 9 ? TEAMS[1].color : th.rim),
        boxGeo(w, e, e, b.x, y, b.z - b.hd), boxGeo(w, e, e, b.x, y, b.z + b.hd), boxGeo(e, e, d, b.x - b.hw, y, b.z), boxGeo(e, e, d, b.x + b.hw, y, b.z));
      // No dashboard o topo da parede é a própria série colorida.
      if (this.id === "grafana") edge(b.tint!, boxGeo(w - 0.9, 0.05, d - 0.9, b.x, b.h + 0.12, b.z));
    }
    const { hw, hd } = map;
    for (const s of [-1, 1]) { // mureta externa
      tops.push(boxGeo(hw * 2 + 2, 1.1, 1, 0, 0.55, s * (hd + 0.5)), boxGeo(1, 1.1, hd * 2, s * (hw + 0.5), 0.55, 0));
      edge(th.rim, boxGeo(hw * 2, 0.1, 0.1, 0, 1.12, s * hd));
      edge(TEAMS[s < 0 ? 0 : 1].color, boxGeo(0.1, 0.1, hd * 2, s * hw, 1.12, 0));
    }
    const add = (list: BufferGeometry[], mat: MeshStandardMaterial | MeshBasicMaterial, shadow: boolean) => {
      const m = new Mesh(mergeGeometries(list), mat);
      m.castShadow = m.receiveShadow = shadow;
      this.group.add(m);
    };
    add(sides, side, true);
    add(tops, cap, true);
    for (const [c, list] of edges) add(list, new MeshBasicMaterial({ color: new Color(c).multiplyScalar(1.4), toneMapped: false }), false);

    // Fileiras ao redor, só para dar escala.
    const rnd = seeded(5), far = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), side, 130);
    let i = 0;
    for (let z = -46; z <= 46 && i < 130; z += 7) for (let x = -70; x <= 70 && i < 130; x += 9) {
      if (Math.abs(x) < hw + 5 && Math.abs(z) < hd + 5) continue;
      far.setMatrixAt(i++, m4.compose(pos.set(x, -0.4, z), quat.identity(), scl.set(6, 2.5 + rnd() * 5, 2)));
    }
    far.count = i;
    this.group.add(far);
  }

  /** Nome do projeto no topo de cada cartão, em um único atlas. */
  private labels(list: Box[], tex: (w: number, h: number, d: (g: G2) => void) => Texture) {
    if (!list.length) return;
    const cols = 8, rows = Math.ceil(list.length / cols), W = 256, H = 180;
    const atlas = tex(cols * W, rows * H, (g) => list.forEach((b, i) => {
      const x = (i % cols) * W, y = Math.floor(i / cols) * H;
      g.fillStyle = "#f4f8fb"; g.fillRect(x, y, W, H);
      g.fillStyle = b.tint!; g.fillRect(x, y, W, 16);
      g.beginPath(); g.arc(x + W / 2, y + 70, 34, 0, 7); g.fill();
      g.fillStyle = "#fff"; g.font = font(46); g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(b.label![0].toUpperCase(), x + W / 2, y + 73);
      g.fillStyle = "#14212c";
      let px = 40;
      do g.font = font(px); while (g.measureText(b.label!).width > W - 20 && --px > 16);
      g.fillText(b.label!, x + W / 2, y + 142);
    }));
    const geos = list.map((b, i) => {
      const g = new PlaneGeometry(b.hw * 2 - 0.2, b.hd * 2 - 0.2).rotateX(-Math.PI / 2).translate(b.x, b.h + 0.1, b.z), uv = g.attributes.uv;
      const c = i % cols, r = Math.floor(i / cols);
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (c + uv.getX(k)) / cols, 1 - (r + 1 - uv.getY(k)) / rows);
      return g;
    });
    const m = new Mesh(mergeGeometries(geos), new MeshStandardMaterial({ map: atlas, roughness: 0.8 }));
    m.receiveShadow = true;
    this.group.add(m);
  }

  private props(map: MapDef, th: Theme, tex: (w: number, h: number, d: (g: G2) => void) => Texture) {
    const mat = new MeshStandardMaterial({ map: tex(128, 128, th.crate), roughness: 0.7 });
    for (const c of map.crates) {
      const m = new Mesh(new BoxGeometry(c.hw * 2 - 0.06, c.h, c.hd * 2 - 0.06), mat);
      m.position.set(c.x, c.h / 2, c.z);
      m.castShadow = m.receiveShadow = true;
      this.crates.push(m);
      this.group.add(m);
    }
    for (const p of map.pickups) {
      const g = buildPickup(p.kind, PICKUPS[p.kind].color);
      g.position.set(p.x, 1.3, p.z);
      this.pickups.push(g);
      const pad = new MeshBasicMaterial({ color: PICKUPS[p.kind].color, transparent: true, opacity: 0.5, depthWrite: false });
      const ring = new Mesh(new RingGeometry(1, 1.16, 32), pad);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.04, p.z);
      this.pads.push(pad);
      this.group.add(g, ring);
    }
  }
  private cloudBank(map: MapDef) {
    const rnd = seeded(31);
    for (const c of map.clouds) {
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4, r = c.r * Math.sqrt(i / 15) * 0.92;
        this.puffs.push({ x: c.x + Math.cos(a) * r, y: 0.55 + rnd() * 0.75, z: c.z + Math.sin(a) * r, s: 0.95 + rnd() * 0.55, o: rnd() * 6 });
      }
    }
    this.clouds = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({
      color: "#dcebfa", emissive: "#6f8fb5", emissiveIntensity: 0.35, roughness: 1, flatShading: true, transparent: true, opacity: 0.62,
    }), this.puffs.length);
    this.clouds.frustumCulled = false;
    this.clouds.castShadow = true;
    this.group.add(this.clouds);
  }

  update(time: number, crates: string, pickups: string) {
    this.crates.forEach((m, i) => { m.visible = crates[i] !== "0"; });
    this.pickups.forEach((g, i) => {
      const on = pickups[i] !== "0";
      g.visible = on;
      g.rotation.y = time * 1.8;
      g.position.y = 1.35 + Math.sin(time * 2.4 + i) * 0.16;
      this.pads[i].opacity = on ? 0.6 : 0.14;
    });
    this.puffs.forEach((p, i) => {
      const s = p.s * (1 + Math.sin(time * 0.9 + p.o) * 0.07);
      this.clouds.setMatrixAt(i, m4.compose(pos.set(p.x + Math.sin(time * 0.5 + p.o) * 0.12, p.y, p.z), quat.identity(), scl.set(s, s * 0.72, s)));
    });
    this.clouds.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
      if (o instanceof InstancedMesh) o.dispose();
    });
    for (const t of this.textures) t.dispose();
  }
}
