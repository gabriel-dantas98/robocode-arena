/** Aparência de cada mapa em primeira pessoa: texturas por tipo de bloco, chão, céu e luz. */
import type { Texture } from "three";
import type { FpsMapId, Solid } from "../../shared/fps/content";
import { canvas, font, helm, heptagon, seeded } from "../render/world";

type G = CanvasRenderingContext2D;
type Mat = Solid["mat"];
export type FpsTheme = {
  tex: Record<Mat, () => Texture>;
  floor(g: G, r: () => number): void;
  /** Céu em três cores, do alto ao chão, e o que flutua nele. */ sky: [string, string, string, string]; far(g: G, r: () => number): void;
  trim: string; label: string; ground: string;
  fog: [string, number, number]; hemi: [string, string, number]; sun: [string, number, number, number, number];
};
const BLUE = "#326ce5", CYAN = "#5fd4ee", ORANGE = "#ff9900", INK = "#232f3e";
const panel = (g: G, n: number, base: string, line: string) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  g.strokeStyle = line; g.lineWidth = n / 64; g.strokeRect(0, 0, n, n);
};
const tile = (n: number, f: (g: G) => void) => () => canvas(n, n, f);
const word = (g: G, text: string, x: number, y: number, px: number, color: string) => { g.fillStyle = color; g.font = font(px); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y); };
/** Moldura de um painel, com a grade ao fundo. */
const chart = (g: G, n: number) => { panel(g, n, "#20252c", "#4a5462"); g.fillStyle = "#2d343d"; for (let i = 1; i < 6; i++) { g.fillRect(n * 0.05, (n * i) / 6, n * 0.9, n / 170); g.fillRect((n * i) / 6, n * 0.14, n / 170, n * 0.8); } };
const rack = (seed: number, base: string, unit: string, cables: string[] = []) => tile(256, (g) => {
  const r = seeded(seed);
  panel(g, 256, base, "#10161f");
  for (let y = 0; y < 8; y++) {
    g.fillStyle = unit; g.fillRect(8, y * 32 + 4, 240, 24);
    for (let i = 0; i < 6; i++) { g.fillStyle = r() < 0.7 ? "#4ade80" : r() < 0.5 ? "#ffd43b" : "#2b3a52"; g.fillRect(20 + i * 13, y * 32 + 13, 7, 6); }
    g.fillStyle = "#55698c"; g.fillRect(120, y * 32 + 10, 112, 3); g.fillRect(120, y * 32 + 18, 112, 3);
  }
  // Cabos soltos, de onde der para onde der.
  for (const c of cables) for (let k = 0; k < 2; k++) { const x = 20 + r() * 210, y = r() * 90; g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 60 + r() * 120, y + 90, x - 80 + r() * 160, y + 60, 20 + r() * 210, y + 130 + r() * 30); g.stroke(); }
});

/** Setas do logo da AWS: o sorriso. */
const smile = (g: G, x: number, y: number, w: number, color: string) => {
  g.strokeStyle = g.fillStyle = color; g.lineWidth = w * 0.09; g.lineCap = "round";
  g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(x, y + w * 0.36, x + w * 0.42, y + w * 0.04); g.stroke();
  g.beginPath(); g.moveTo(x + w * 0.52, y - w * 0.06); g.lineTo(x + w * 0.27, y - w * 0.04); g.lineTo(x + w * 0.47, y + w * 0.19); g.fill();
};

/** As quatro cores da janela da Microsoft. */
const PANES = ["#f25022", "#7fba00", "#00a4ef", "#ffb900"];

export const FPS_THEMES: Record<FpsMapId, FpsTheme> = {
  cluster: {
    tex: {
      wall: tile(256, (g) => {
        // Neutra de propósito: quem tem cor viva são os robôs, as armas e os pods.
        panel(g, 256, "#8b97aa", "#626f84");
        g.fillStyle = "#a1adbf"; g.fillRect(10, 10, 236, 112); g.fillStyle = "#7c889c"; g.fillRect(10, 134, 236, 112);
        g.fillStyle = "#d3deee"; g.fillRect(10, 119, 236, 7);
        g.fillStyle = "#626f84"; for (let i = 0; i < 5; i++) g.fillRect(26, 156 + i * 14, 70, 6);
        helm(g, 196, 190, 30, "#aab6c8", 5);
      }),
      deck: tile(256, (g) => {
        panel(g, 256, "#a5b6d2", "#7488aa");
        g.fillStyle = "#b7c6de"; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 32 + 11, y * 32 + 13, 10, 5);
      }),
      step: tile(256, (g) => { panel(g, 256, "#c2cee0", "#8b9ab3"); g.fillStyle = CYAN; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 9); }),
      rack: rack(11, "#2a374d", "#3a4a66"),
      pod: tile(256, (g) => {
        panel(g, 256, BLUE, "#1f4bb0");
        g.fillStyle = "#4a80f0"; g.fillRect(14, 14, 228, 228); g.fillStyle = "#2a5fd2"; g.fillRect(26, 26, 204, 204);
        g.strokeStyle = "#dfe9ff"; g.lineWidth = 9; heptagon(g, 128, 128, 74); g.stroke();
        word(g, "pod", 128, 128, 44, "#dfe9ff");
      }),
      rail: tile(64, (g) => { panel(g, 64, "#5b6c8c", "#3a4966"); g.fillStyle = CYAN; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => {
        panel(g, 512, "#1d3f94", "#122a68");
        g.fillStyle = "#2856c4"; g.fillRect(20, 20, 472, 472);
        helm(g, 256, 230, 170, "#ffffff", 22);
        word(g, "control plane", 256, 446, 44, "#ffffff");
      }),
      roof: tile(64, (g) => panel(g, 64, "#5b6c8c", "#3a4966")),
    },
    floor(g, r) {
      g.fillStyle = "#7d8798"; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = ["#97a1b3", "#9da7b9", "#8f99ab"][Math.floor(r() * 3)]; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); }
      g.strokeStyle = "#d3def2"; g.lineWidth = 6; heptagon(g, 512, 512, 330); g.stroke();
    },
    sky: ["#2a59c4", "#5d92f0", "#c3dbff", "#1a2c55"],
    far(g, r) {
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.4})`; g.fillRect(r() * 1024, r() * 190, 2, 2); }
      for (let i = 0; i < 4; i++) helm(g, 128 + i * 256, 150, 56, "rgba(190,212,255,.30)", 8);
    },
    trim: CYAN, label: "#ffffff", ground: "#1a2c55",
    fog: ["#a9c8ff", 45, 190], hemi: ["#eaf2ff", "#8394b8", 2.3], sun: ["#fff4e0", 2.7, -18, 34, 12],
  },
  // Fim de tarde, azul-tinta e laranja.
  aws: {
    tex: {
      wall: tile(256, (g) => {
        panel(g, 256, "#3d4f68", INK);
        g.fillStyle = "#4a5f7d"; g.fillRect(8, 8, 240, 150); g.fillStyle = "#35465d"; g.fillRect(8, 168, 240, 80);
        g.fillStyle = ORANGE; g.fillRect(8, 158, 240, 6);
        smile(g, 126, 72, 90, "#6f87a8");
        g.fillStyle = INK; for (let i = 0; i < 4; i++) g.fillRect(160, 184 + i * 14, 70, 6);
      }),
      deck: tile(256, (g) => {
        panel(g, 256, "#d8cdbd", "#a79a86");
        g.fillStyle = "#c9bca8"; g.fillRect(0, 124, 256, 6); g.fillRect(124, 0, 6, 256);
        g.fillStyle = "#e6dccd"; for (let i = 0; i < 6; i++) g.fillRect(24 + i * 38, 60, 20, 5), g.fillRect(24 + i * 38, 190, 20, 5);
      }),
      step: tile(256, (g) => { panel(g, 256, "#eadfce", "#b3a48c"); g.fillStyle = ORANGE; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 9); }),
      rack: rack(23, "#1b2531", "#2e3d50"),
      pod: tile(256, (g) => {
        // Instância: o chip laranja dos ícones de computação.
        panel(g, 256, "#d86613", "#8f3f07");
        g.fillStyle = "#f58536"; g.fillRect(14, 14, 228, 228); g.fillStyle = "#d86613"; g.fillRect(26, 26, 204, 204);
        g.strokeStyle = "#fff1e2"; g.lineWidth = 8; g.strokeRect(70, 70, 116, 116);
        for (let i = 0; i < 4; i++) { const k = 84 + i * 28; for (const [x, y, w, h] of [[k, 46, 7, 22], [k, 188, 7, 22], [46, k, 22, 7], [188, k, 22, 7]]) { g.fillStyle = "#fff1e2"; g.fillRect(x, y, w, h); } }
        word(g, "EC2", 128, 130, 46, "#fff1e2");
      }),
      rail: tile(64, (g) => { panel(g, 64, "#4a5a70", INK); g.fillStyle = ORANGE; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => {
        panel(g, 512, "#3f8624", "#24520f");
        g.fillStyle = "#4d9a30"; g.fillRect(20, 20, 472, 472);
        // Balde do S3.
        g.strokeStyle = "#ffffff"; g.lineWidth = 18; g.lineJoin = "round";
        g.beginPath(); g.ellipse(256, 130, 120, 34, 0, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(136, 130); g.lineTo(172, 356); g.quadraticCurveTo(256, 392, 340, 356); g.lineTo(376, 130); g.stroke();
        word(g, "S3", 256, 258, 96, "#ffffff"); word(g, "público, ops", 256, 440, 44, "#ffffff");
      }),
      roof: tile(64, (g) => panel(g, 64, "#4a5a70", INK)),
    },
    floor(g, r) {
      g.fillStyle = "#59677c"; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = ["#6d7c92", "#738299", "#68778d"][Math.floor(r() * 3)]; g.fillRect(x * 256 + 3, y * 256 + 3, 250, 250); }
      smile(g, 512, 470, 520, "#8a99ae");
      g.strokeStyle = "#ffb04a"; g.lineWidth = 5; g.setLineDash([42, 30]); g.strokeRect(128, 128, 768, 768); g.setLineDash([]);
    },
    sky: ["#3c3f8f", "#e8798a", "#ffd39a", "#4a3550"],
    far(g, r) {
      // Nuvens em camadas.
      for (let i = 0; i < 16; i++) { const x = r() * 1024, y = 120 + r() * 110, w = 40 + r() * 70; g.fillStyle = `rgba(255,${225 + Math.floor(r() * 20)},${205 + Math.floor(r() * 30)},${0.3 + r() * 0.35})`; g.beginPath(); for (let k = 0; k < 5; k++) { g.closePath(); g.ellipse(x + (k - 2) * w * 0.34, y - (2 - Math.abs(k - 2)) * w * 0.09, w * 0.3, w * 0.14, 0, 0, Math.PI * 2); } g.fill(); }
    },
    trim: ORANGE, label: "#ffe3bd", ground: "#4a3550",
    fog: ["#ffc9a0", 55, 230], hemi: ["#ffeede", "#8c86a8", 2.2], sun: ["#ffd2a0", 3, -30, 26, 16],
  },
  // Sem janelas: luz fria do teto, bege dos anos 2000 e cabo por todo lado.
  onprem: {
    tex: {
      wall: tile(256, (g) => {
        panel(g, 256, "#b9b39f", "#8d8772");
        g.fillStyle = "#c8c2ae"; g.fillRect(4, 4, 248, 160); g.fillStyle = "#7f8b84"; g.fillRect(4, 164, 248, 88);
        g.fillStyle = "#5e6a63"; g.fillRect(4, 160, 248, 8);
        // Eletrocalha com cabos.
        for (const [i, c] of ["#d9483b", "#3f7fd1", "#e0b33a", "#4a9a56"].entries()) { g.fillStyle = c; g.fillRect(0, 34 + i * 9, 256, 6); }
        g.fillStyle = "#8d8772"; g.fillRect(40, 28, 10, 48); g.fillRect(168, 28, 10, 48);
      }),
      deck: tile(256, (g) => {
        panel(g, 256, "#8d969c", "#5b646a");
        g.strokeStyle = "#737c82"; g.lineWidth = 4; for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i * 32 + 256, 0); g.lineTo(i * 32, 256); g.stroke(); }
      }),
      step: tile(256, (g) => { panel(g, 256, "#a4acb1", "#6a7378"); for (let i = 0; i < 4; i++) for (let x = 0; x < 8; x++) { g.fillStyle = x % 2 ? "#ffd43b" : "#2a2f33"; g.fillRect(x * 32, i * 64, 32, 10); } }),
      rack: rack(5, "#22262b", "#3d444c", ["#d9483b", "#3f7fd1", "#e0b33a", "#4a9a56", "#d0d5d9"]),
      pod: tile(256, (g) => {
        // Caixa de papelão com fita.
        panel(g, 256, "#b98a55", "#7e5a31");
        g.fillStyle = "#c79a65"; g.fillRect(8, 8, 240, 240); g.fillStyle = "#e3cfa6"; g.fillRect(108, 0, 40, 256);
        word(g, "FRÁGIL", 128, 92, 46, "#8a2f22"); word(g, "servidor 2009", 128, 168, 26, "#4d3820");
        g.fillStyle = "#4d3820"; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(170 + i * 24, 228); g.lineTo(180 + i * 24, 206); g.lineTo(190 + i * 24, 228); g.fill(); }
      }),
      rail: tile(64, (g) => { panel(g, 64, "#6b7479", "#454d52"); g.fillStyle = "#ffd43b"; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => {
        // Nobreak.
        panel(g, 512, "#30363c", "#171b1f");
        g.fillStyle = "#3c444b"; g.fillRect(20, 20, 472, 472);
        for (let i = 0; i < 9; i++) { g.fillStyle = "#1f2429"; g.fillRect(56, 60 + i * 20, 400, 9); }
        g.fillStyle = "#0f2a18"; g.fillRect(150, 270, 212, 90); word(g, "3%", 256, 318, 70, "#ff5a4a");
        word(g, "NOBREAK", 256, 430, 60, "#e8edf1");
      }),
      roof: tile(256, (g) => {
        panel(g, 256, "#c9ccc6", "#94988f"); g.strokeStyle = "#a9ada4"; g.lineWidth = 4; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128);
        g.fillStyle = "#ffffff"; g.fillRect(24, 100, 208, 14); g.fillRect(24, 122, 208, 14);
      }),
    },
    floor(g, r) {
      // Piso elevado, com placas perfuradas.
      g.fillStyle = "#7d8580"; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        g.fillStyle = ["#aab1ab", "#a3aaa4", "#b1b8b2"][Math.floor(r() * 3)]; g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
        if (r() < 0.14) { g.fillStyle = "#59615c"; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) g.fillRect(x * 64 + 9 + a * 10, y * 64 + 9 + b * 10, 5, 5); }
      }
    },
    sky: ["#20262b", "#2a3137", "#3a4248", "#20262b"], far() {},
    trim: "#ffd43b", label: "#5a2a20", ground: "#20262b",
    fog: ["#aeb8b4", 26, 120], hemi: ["#f4fbff", "#a8a690", 2.7], sun: ["#eaf6ff", 1.5, -6, 34, 5],
  },
  // Manhã acima das nuvens: ilhas claras, caixas nas cores da janela.
  azure: {
    tex: {
      wall: tile(256, (g) => {
        panel(g, 256, "#1f5f96", "#134268");
        g.fillStyle = "#2a75b5"; g.fillRect(8, 8, 240, 240);
        // Lâminas do portal.
        g.fillStyle = "#1b5487"; for (let i = 0; i < 3; i++) g.fillRect(20 + i * 76, 150, 64, 84);
        g.fillStyle = "#8fd4ff"; for (let i = 0; i < 3; i++) { g.fillRect(28 + i * 76, 160, 34, 6); g.fillRect(28 + i * 76, 174, 46, 4); g.fillRect(28 + i * 76, 184, 40, 4); }
      }),
      deck: tile(256, (g) => {
        panel(g, 256, "#5c7187", "#384a5c");
        g.fillStyle = "#667c93"; g.fillRect(8, 8, 116, 116); g.fillRect(132, 132, 116, 116);
        g.fillStyle = "#46596d"; for (const [x, y] of [[16, 16], [232, 16], [16, 232], [232, 232]]) g.fillRect(x, y, 8, 8);
      }),
      step: tile(256, (g) => { panel(g, 256, "#7f94a9", "#50657a"); g.fillStyle = "#ffb900"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 10); }),
      rack: rack(31, "#17324d", "#24507a"),
      pod: tile(256, (g) => {
        panel(g, 256, "#26323d", "#141c23");
        PANES.forEach((c, i) => { g.fillStyle = c; g.fillRect(18 + (i % 2) * 114, 18 + (i >> 1) * 114, 106, 106); });
      }),
      rail: tile(64, (g) => { panel(g, 64, "#7c93a6", "#566b7d"); g.fillStyle = "#ffb900"; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => {
        // A tela azul.
        g.fillStyle = "#0078d7"; g.fillRect(0, 0, 512, 512);
        word(g, ":(", 120, 130, 130, "#ffffff");
        g.textAlign = "left"; g.font = font(34); for (const [i, t] of ["Sua região encontrou", "um problema e precisa", "ser reiniciada."].entries()) g.fillText(t, 50, 256 + i * 44);
        g.font = font(26); g.fillText("0% concluído", 50, 420);
      }),
      roof: tile(64, (g) => panel(g, 64, "#7c93a6", "#566b7d")),
    },
    // O mar de nuvens, visto de cima.
    floor(g, r) {
      g.fillStyle = "#3f86c6"; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 90; i++) { const x = r() * 1024, y = r() * 1024, w = 50 + r() * 90; for (const dx of [-1024, 0, 1024]) for (const dz of [-1024, 0, 1024]) { g.fillStyle = i % 3 ? "rgba(150,196,234,.32)" : "rgba(38,104,166,.35)"; g.beginPath(); g.ellipse(x + dx, y + dz, w, w * 0.7, 0, 0, 7); g.fill(); } }
    },
    sky: ["#0b4fa8", "#3f97e0", "#8cc6ef", "#5a9fd6"],
    far(g, r) { for (let i = 0; i < 26; i++) { const x = r() * 1024, y = 205 + r() * 50, w = 30 + r() * 60; for (const dx of [-1024, 0, 1024]) { g.fillStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.ellipse(x + dx, y, w, w * 0.2, 0, 0, 7); g.fill(); } } },
    trim: "#ffb900", label: "#ffffff", ground: "#3f86c6",
    fog: ["#8cc6ef", 60, 170], hemi: ["#e6f2ff", "#7d9ab6", 1.9], sun: ["#fff0d2", 2.5, 20, 34, 14],
  },
  // Noite clara de lua, mármore quente e brasa.
  oracle: {
    tex: {
      wall: tile(256, (g) => {
        // Painéis claros de data center, com a faixa vermelha no alto.
        panel(g, 256, "#c4b8a8", "#75695d"); g.fillStyle = "#d3c8b9"; g.fillRect(8, 48, 116, 200); g.fillStyle = "#cbbfaf"; g.fillRect(132, 48, 116, 200);
        g.fillStyle = "#9b8e80"; for (let i = 0; i < 5; i++) { g.fillRect(28, 200 + i * 9, 76, 4); g.fillRect(152, 200 + i * 9, 76, 4); }
        g.fillStyle = "#c74634"; g.fillRect(0, 0, 256, 36); g.fillStyle = "#7c2316"; g.fillRect(0, 36, 256, 6);
      }),
      deck: tile(256, (g) => { panel(g, 256, "#cdbba7", "#8c7866"); g.strokeStyle = "#b23a26"; g.lineWidth = 7; g.strokeRect(26, 26, 204, 204); g.fillStyle = "#b9a48e"; g.fillRect(70, 70, 116, 116); }),
      step: tile(256, (g) => { panel(g, 256, "#dccbb7", "#97836f"); g.fillStyle = "#e8573f"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 9); }),
      // Armário Exadata: servidores empilhados e a faixa vermelha na lateral.
      rack: tile(256, (g) => {
        g.fillStyle = "#1f1b19"; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#3d3733" : "#46403b"; g.fillRect(34, i * 32 + 3, 212, 26); g.fillStyle = "#24201e"; for (let k = 0; k < 9; k++) g.fillRect(84 + k * 14, i * 32 + 9, 8, 14); g.fillStyle = i % 3 ? "#7dff9a" : "#ffb000"; g.fillRect(44, i * 32 + 12, 8, 8); g.fillRect(58, i * 32 + 12, 8, 8); }
        g.fillStyle = "#e0482f"; g.fillRect(0, 0, 24, 256);
      }),
      pod: tile(256, (g) => {
        // Banco de dados: o cilindro de três discos.
        panel(g, 256, "#c74634", "#7c2316"); g.fillStyle = "#b23a29"; g.fillRect(14, 14, 228, 228);
        for (let i = 2; i >= 0; i--) { const y = 84 + i * 46; g.fillStyle = "#ffe9dc"; g.beginPath(); g.ellipse(128, y + 34, 66, 20, 0, 0, 7); g.fill(); g.fillRect(62, y, 132, 34); g.fillStyle = "#e9b9a4"; g.beginPath(); g.ellipse(128, y, 66, 20, 0, 0, 7); g.fill(); }
      }),
      rail: tile(64, (g) => { panel(g, 64, "#a08b78", "#6d5a4b"); g.fillStyle = "#e8573f"; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => {
        // O olho.
        g.fillStyle = "#2a1016"; g.fillRect(0, 0, 512, 512); g.strokeStyle = "#c74634"; g.lineWidth = 16; g.strokeRect(20, 20, 472, 472);
        g.fillStyle = "#fff1e2"; g.beginPath(); g.moveTo(50, 256); g.quadraticCurveTo(256, 60, 462, 256); g.quadraticCurveTo(256, 452, 50, 256); g.fill();
        g.fillStyle = "#e8412a"; g.beginPath(); g.arc(256, 256, 92, 0, 7); g.fill(); g.fillStyle = "#1c070a"; g.beginPath(); g.ellipse(256, 256, 24, 78, 0, 0, 7); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(292, 214, 16, 0, 7); g.fill();
      }),
      // Partição: uma tabela do banco, com cabeçalho e linhas.
      roof: tile(512, (g) => {
        g.fillStyle = "#8e2c1d"; g.fillRect(0, 0, 512, 512); g.fillStyle = "#e0523c"; g.fillRect(0, 0, 512, 84); word(g, "PARTITION", 256, 44, 58, "#fff3ea");
        for (let y = 0; y < 7; y++) for (let x = 0; x < 3; x++) { g.fillStyle = y % 2 ? "#b83e2c" : "#c94a37"; g.fillRect(x * 171 + 4, 90 + y * 60, 163, 54); g.fillStyle = "#f2b8a4"; g.fillRect(x * 171 + 22, 110 + y * 60, 60 + ((x * 37 + y * 53) % 66), 14); }
      }),
    },
    floor(g, r) {
      g.fillStyle = "#4b4358"; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? ["#6d6480", "#746b88"][Math.floor(r() * 2)] : ["#837a96", "#8a819d"][Math.floor(r() * 2)]; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); }
    },
    sky: ["#120f33", "#3b2f74", "#a45f7c", "#241a3a"],
    far(g, r) {
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,245,230,${0.25 + r() * 0.7})`; const n = r() < 0.1 ? 3 : 2; g.fillRect(r() * 1024, r() * 215, n, n); }
      g.fillStyle = "#fff3dc"; g.beginPath(); g.ellipse(300, 110, 26, 26, 0, 0, 7); g.fill(); g.fillStyle = "#ead9bd"; g.beginPath(); g.arc(292, 104, 5, 0, 7); g.arc(308, 118, 7, 0, 7); g.fill();
    },
    trim: "#ff6a4d", label: "#ffe3c4", ground: "#241a3a",
    fog: ["#6a4f7c", 40, 170], hemi: ["#dcd6ff", "#8a6f7c", 2.2], sun: ["#ffe6c8", 2.5, -16, 34, 10],
  },
  // Tema escuro de dashboard, com o fogo como luz quente.
  oncall: {
    tex: {
      wall: tile(512, (g) => {
        // Painel de séries temporais.
        chart(g, 512); word(g, "p99", 62, 40, 34, "#d8d9da"); g.fillStyle = "#6e7680"; g.fillRect(104, 34, 150, 12);
        const r = seeded(21), line = (c: string, y: number, amp: number, up: number) => {
          g.strokeStyle = c; g.lineWidth = 7; g.beginPath();
          for (let i = 0; i <= 24; i++) g.lineTo(28 + i * 19, y - (i > 15 ? (i - 15) * up : 0) - r() * amp);
          g.stroke();
        };
        line("#5794f2", 420, 34, 2); line("#73bf69", 350, 46, 0); line("#f2cc0c", 400, 40, 26);
        g.fillStyle = "#f2495c"; for (let x = 24; x < 490; x += 36) g.fillRect(x, 168, 22, 6);
      }),
      deck: tile(256, (g) => { panel(g, 256, "#3a4350", "#222830"); g.fillStyle = "#434d5b"; g.fillRect(10, 10, 236, 236); g.fillStyle = "#4e5969"; for (let i = 1; i < 4; i++) { g.fillRect(i * 64 - 2, 10, 3, 236); g.fillRect(10, i * 64 - 2, 236, 3); } }),
      step: tile(256, (g) => { panel(g, 256, "#73bf69", "#37872d"); g.fillStyle = "#5fae55"; for (let i = 0; i < 4; i++) g.fillRect(6, i * 64 + 34, 244, 24); g.fillStyle = "#c8f2c2"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 7); }),
      rack: tile(512, (g) => {
        // Uma faixa do flame graph por meio metro.
        const r = seeded(8), names = ["main()", "handle()", "query()", "retry()", "retry()", "sleep()", "json()", "log()"];
        g.fillStyle = "#1a1512"; g.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 512;) { const w = Math.min(512 - x, 110 + Math.floor(r() * 150)); g.fillStyle = ["#ff9830", "#f2703a", "#ffb357", "#e8563a", "#f2cc0c"][Math.floor(r() * 5)]; g.fillRect(x + 2, y * 128 + 2, w - 4, 124); if (w > 100) word(g, names[Math.floor(r() * 8)], x + w / 2, y * 128 + 66, 30, "#2a1408"); x += w; }
      }),
      pod: tile(256, (g) => {
        // Número grande: o SLO do mês.
        chart(g, 256); g.fillStyle = "#73bf69"; g.fillRect(14, 14, 228, 228); g.fillStyle = "#5fae55"; g.beginPath(); g.moveTo(14, 242); [200, 212, 190, 204, 176, 196, 184].forEach((y, i) => g.lineTo(14 + i * 38, y)); g.lineTo(242, 242); g.fill();
        word(g, "99,9%", 128, 112, 70, "#0f2a0c"); word(g, "uptime", 128, 164, 28, "#1c4217");
      }),
      rail: tile(64, (g) => { panel(g, 64, "#4a5360", "#2b323b"); g.fillStyle = "#f2495c"; g.fillRect(0, 0, 64, 9); }),
      core: tile(512, (g) => { g.fillStyle = "#a9713f"; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? "#b67c47" : "#9c6637"; g.fillRect(0, i * 86, 512, 82); } }),
      // Barra do gráfico: quase branca, porque a cor vem da altura.
      roof: tile(256, (g) => { panel(g, 256, "#e9efe6", "#8d978a"); g.fillStyle = "#d2dacf"; for (let i = 0; i < 4; i++) g.fillRect(6, i * 64 + 34, 244, 24); g.fillStyle = "#ffffff"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 7); }),
    },
    floor(g, r) {
      g.fillStyle = "#1c2128"; g.fillRect(0, 0, 1024, 1024);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        g.fillStyle = ["#39424e", "#3d4754", "#353e49"][Math.floor(r() * 3)]; g.fillRect(x * 256 + 5, y * 256 + 5, 246, 246);
        g.fillStyle = "#475261"; for (let i = 1; i < 4; i++) { g.fillRect(x * 256 + 5, y * 256 + i * 64, 246, 2); g.fillRect(x * 256 + i * 64, y * 256 + 5, 2, 246); }
      }
    },
    sky: ["#15100f", "#4a1f14", "#d8602a", "#2a1510"],
    far(g, r) {
      // Fumaça no alto e labaredas no horizonte.
      for (let i = 0; i < 40; i++) { const x = r() * 1024, y = 30 + r() * 130, w = 50 + r() * 90; for (const dx of [-1024, 0, 1024]) { g.fillStyle = "rgba(20,14,14,.22)"; g.beginPath(); g.ellipse(x + dx, y, w, w * 0.32, 0, 0, 7); g.fill(); } }
      for (const [c, h] of [["#e8562a", 74], ["#ff9830", 48], ["#ffd76a", 26]] as const) { g.fillStyle = c; for (let x = 0; x < 1024; x += 32) { const k = h * (0.6 + r() * 0.8); g.beginPath(); g.moveTo(x - 6, 262); g.quadraticCurveTo(x + 4, 262 - k * 0.6, x + 18, 262 - k); g.quadraticCurveTo(x + 24, 262 - k * 0.4, x + 40, 262); g.fill(); } }
    },
    trim: "#73bf69", label: "#ffffff", ground: "#1c2128",
    fog: ["#6b3524", 45, 190], hemi: ["#fff0e2", "#8b93a5", 2.6], sun: ["#ffd9a8", 2.3, -14, 34, 12],
  },
};
