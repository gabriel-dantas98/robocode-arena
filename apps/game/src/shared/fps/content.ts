/** Regras, armas e mapa do modo em primeira pessoa. Só dados. */
import type { BotLevel } from "../content";

export type WeaponId = "go" | "rust" | "lambda" | "docker" | "otel" | "python" | "kubernetes" | "prometheus" | "terraform";
export type Weapon = {
  id: WeaponId; name: string; /** De onde vem a piada. */ tech: string; kind: string; accent: string;
  damage: number; pellets: number; /** Abertura do tiro, em radianos. */ spread: number;
  range: number; /** Fração do dano que resta no alcance máximo. */ falloff: number;
  head: number; interval: number;
  /** Munição por coleta; 0 é infinita, e a arma está sempre com você. */ ammo: number;
  /** Segundos segurando o gatilho até disparar: partida a frio e a quente. */ cold: number; warm: number; /** Tempo em que continua quente depois de um tiro. */ hot?: number;
  /** Quanto a arma sobe a cada tiro, só visual. */ kick: number;
  /** Campo de visão com a mira aproximada. */ zoom: number;
  /** Explosão no impacto: raio em metros e dano no centro para quem não levou o tiro direto. */ blast?: { radius: number; damage: number };
  /** Corpo a corpo: abertura do golpe, em radianos para cada lado, e o avanço que ele dá. */ arc?: number; lunge?: number;
  /** Fração da velocidade ao segurar o gatilho. */ slow?: number;
  /** Cor de cada traçado, quando não é a da arma. */ trails?: string[];
};
/** A ordem é a das teclas de 1 a 9. */
export const WEAPON_IDS: WeaponId[] = ["go", "rust", "lambda", "docker", "otel", "python", "kubernetes", "prometheus", "terraform"];
export const WEAPONS: Record<WeaponId, Weapon> = {
  go: { id: "go", name: "Go Brrr", tech: "Go", kind: "Metralhadora", accent: "#5fd4ee", damage: 12, pellets: 1, spread: 0.016, range: 70, falloff: 0.6, head: 1.5, interval: 0.1, ammo: 0, cold: 0, warm: 0, kick: 0.35, zoom: 50 },
  rust: { id: "rust", name: "unsafe { }", tech: "Rust", kind: "Escopeta", accent: "#e8713a", damage: 10, pellets: 9, spread: 0.075, range: 24, falloff: 0.15, head: 1.2, interval: 0.8, ammo: 10, cold: 0, warm: 0, kick: 1.4, zoom: 56 },
  lambda: { id: "lambda", name: "Cold Start", tech: "Lambda", kind: "Sniper", accent: "#ff9d2e", damage: 75, pellets: 1, spread: 0, range: 120, falloff: 1, head: 2, interval: 0.7, ammo: 6, cold: 0.7, warm: 0.2, hot: 4, kick: 1.6, zoom: 22 },
  docker: { id: "docker", name: "docker push", tech: "Docker", kind: "Lança-contêiner", accent: "#4ea1ff", damage: 80, pellets: 1, spread: 0, range: 60, falloff: 1, head: 1, interval: 0.95, ammo: 6, cold: 0, warm: 0, kick: 1.5, zoom: 54, blast: { radius: 3, damage: 60 } },
  otel: { id: "otel", name: "Três Pilares", tech: "OpenTelemetry", kind: "Rifle de sinais", accent: "#f5a800", damage: 15, pellets: 3, spread: 0.011, range: 80, falloff: 0.75, head: 1.6, interval: 0.4, ammo: 18, cold: 0, warm: 0, kick: 0.8, zoom: 36, trails: ["#f5a800", "#7f9bff", "#ffffff"] },
  python: { id: "python", name: "Calibre .py", tech: "Python", kind: "Revólver", accent: "#ffd43b", damage: 42, pellets: 1, spread: 0.003, range: 70, falloff: 0.65, head: 1.9, interval: 0.45, ammo: 12, cold: 0, warm: 0, kick: 1.25, zoom: 46 },
  kubernetes: { id: "kubernetes", name: "Autoscaler", tech: "Kubernetes", kind: "Minigun", accent: "#6d9bff", damage: 9, pellets: 1, spread: 0.034, range: 60, falloff: 0.5, head: 1.25, interval: 0.05, ammo: 120, cold: 0.55, warm: 0, hot: 0.3, kick: 0.3, zoom: 58, slow: 0.6 },
  prometheus: { id: "prometheus", name: "Alerta Firing", tech: "Prometheus", kind: "Lança-chamas", accent: "#ff6a2b", damage: 5, pellets: 3, spread: 0.1, range: 11, falloff: 0.4, head: 1, interval: 0.066, ammo: 90, cold: 0, warm: 0, kick: 0.16, zoom: 64 },
  terraform: { id: "terraform", name: "tf destroy", tech: "Terraform", kind: "Marreta", accent: "#a67cf5", damage: 65, pellets: 1, spread: 0, range: 3, falloff: 1, head: 1, interval: 0.6, ammo: 0, cold: 0, warm: 0, kick: 1.5, zoom: 70, arc: 0.75, lunge: 15 },
};
/** Gun Game: a ordem das armas, da mais fácil à marreta, e quantas eliminações cada uma pede. */
export const LADDER: WeaponId[] = ["go", "rust", "kubernetes", "docker", "prometheus", "otel", "python", "lambda", "terraform"], RUNG = 2;
export const rungOf = (score: number) => Math.min(LADDER.length - 1, Math.floor(score / RUNG));

export const FPS = {
  players: 10, hp: 100, hpPerLevel: 10, damagePerLevel: 0.05,
  half: 0.4, height: 1.75, eye: 1.56, headFrom: 1.32, hitHalf: 0.46,
  speed: 8.4, accel: 13, airAccel: 3.2, gravity: 25, jump: 8.8, step: 0.55, padSpeed: 17,
  dashSpeed: 23, dashTime: 0.17, dashCooldown: 2.2, switchTime: 0.25,
  respawn: 3, protection: 1.5, calm: 5, regen: 9, assistWindow: 6, health: 50,
  weaponRespawn: 12, healthRespawn: 15, pickupRadius: 1.1,
  /** Até onde o servidor volta no tempo para conferir um tiro, em ticks (400 ms): cobre Brasil e leste dos EUA com oscilação. */
  rewind: 24, overtime: 60, xpKill: 2, xpAssist: 1,
} as const;

/** Fork bomb: a granada. Quica e explode no fim do pavio. */
export const NADE = {
  start: 2, max: 3, /** Segundos entre um lançamento e outro. */ wait: 0.8, fuse: 1.5, speed: 17, up: 3, gravity: 20, half: 0.13, bounce: 0.45, grip: 0.7,
  blast: { radius: 4.5, damage: 95 }, accent: "#ff4fa3",
} as const;

/** Caixa sólida, dos cantos mínimos aos máximos. */
export type Solid = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; mat: "wall" | "deck" | "step" | "rack" | "pod" | "rail" | "core" | "roof" };
/** Peça móvel: barra de gráfico, que leva quem está em cima, ou partição, que empurra para o lado. `on` diz em que trocas ela está de pé. */
export type Mover = Solid & { kind: "bar" | "gate"; i: number; on?: string };
/** Porta de 2 m por 2,4 m, virada para `yaw`. */
export type Portal = { x: number; y: number; z: number; yaw: number; name: string; color: string };
export type Pad = { x: number; z: number; /** Altura do piso onde fica; sem ela, o chão. */ y?: number; /** Onde cai quem anda na direção sugerida; usado pelos bots. */ to: [number, number, number] };
export type FpsPickup = { x: number; y: number; z: number; kind: WeaponId | "health" };
export const FPS_MAP_IDS = ["cluster", "aws", "onprem", "azure", "oracle", "oncall"] as const;
export type FpsMapId = (typeof FPS_MAP_IDS)[number];
export type FpsMap = { id: FpsMapId; name: string; text: string; hw: number; hd: number; solids: Solid[]; pads: Pad[]; pickups: FpsPickup[]; spawns: [number, number, number][]; labels: { text: string; x: number; y: number; z: number; turn: number }[];
  /** Não há chão: quem passa para baixo desta altura cai do mapa. */ abyss?: number;
  /** De tempos em tempos, todos ficam visíveis através das paredes. Em segundos. */ sight?: { every: number; warn: number; lasts: number };
  /**
   * Incidentes: o fogo começa em um dos pontos de `from`, se espalha pelo chão até tomar `reach` metros e apaga.
   * Fere quem está abaixo de `top`. Tempos em segundos.
   */
  fires?: { every: number; warn: number; spread: number; full: number; reach: number; dps: number; top: number; from: { name: string; x: number; z: number }[] };
  /** Peças que sobem e descem; `mapAt` diz a altura de cada uma. */ movers?: Mover[];
  /** Portais: os quatro primeiros são das zonas; os outros, do balanceador. */ portals?: Portal[];
  /** Só no retrato de um momento: as peças móveis de pé e para onde leva cada portal. */ moving?: Mover[]; links?: number[];
  /** Mapa vivo: onde um pod pode subir. Os `replicas` primeiros começam de pé. */ sites?: Solid[]; replicas?: number;
  /** Mapa sem os pods, quando este é o retrato de um momento. */ base?: FpsMap };

export type B = [Solid["mat"], number, number, number, number, number, number];
const half: B[] = [
  // Bordas: metade norte e metade oeste; o giro de 180° completa.
  ["wall", -27, 0, -23, 27, 9, -22], ["wall", -27, 0, -23, -26, 9, 23],
  // Nó noroeste, com escada para leste.
  ["deck", -26, 2.6, -22, -14, 3, -12], ["wall", -15, 0, -13, -14, 2.6, -12], ["rack", -25, 0, -20, -24, 2.4, -14],
  ["step", -14, 0, -21, -13, 2.5, -18], ["step", -13, 0, -21, -12, 2, -18], ["step", -12, 0, -21, -11, 1.5, -18], ["step", -11, 0, -21, -10, 1, -18], ["step", -10, 0, -21, -9, 0.5, -18],
  ["rail", -26, 3, -12.3, -17, 4, -12], ["rail", -14.3, 3, -17.7, -14, 4, -12],
  // Ponte do nó noroeste ao plano de controle.
  ["deck", -17, 2.6, -12, -14, 3, -2], ["deck", -14, 2.6, -5, -9, 3, -2], ["step", -9, 2.6, -5, -7, 3.5, -2],
  // Nó nordeste, com escada para o sul.
  ["deck", 14, 2.6, -22, 26, 3, -12], ["wall", 14, 0, -13, 15, 2.6, -12], ["rack", 17, 0, -21, 22, 2.4, -20],
  ["step", 23, 0, -12, 26, 2.5, -11], ["step", 23, 0, -11, 26, 2, -10], ["step", 23, 0, -10, 26, 1.5, -9], ["step", 23, 0, -9, 26, 1, -8], ["step", 23, 0, -8, 26, 0.5, -7],
  ["rail", 14, 3, -12.3, 22.7, 4, -12], ["rail", 14, 3, -22, 14.3, 4, -17],
  // Ponte do nó nordeste ao plano de controle.
  ["deck", 3, 2.6, -17, 14, 3, -14], ["deck", 3, 2.6, -14, 6, 3, -8], ["step", 3, 2.6, -8, 6, 3.5, -6],
  ["rack", -22, 0, -8, -21, 3, 0],
  // Plano de controle: pilares e coberturas no alto.
  ["wall", -7, 0, -6, -6, 3.5, -5], ["wall", 6, 0, -6, 7, 3.5, -5], ["rail", -7, 4, -2, -6.7, 5, 1.7], ["rail", -7, 4, -6, 2.7, 5, -5.7],
];
export const solid = ([mat, x0, y0, z0, x1, y1, z1]: B): Solid => ({ mat, x0, y0, z0, x1, y1, z1 });
export const spin = (s: Solid): Solid => ({ ...s, x0: -s.x1, x1: -s.x0, z0: -s.z1, z1: -s.z0 });
export const both = <T,>(a: T[], f: (v: T) => T) => a.flatMap((v) => [v, f(v)]);
export const spin3 = ([x, y, z]: [number, number, number]): [number, number, number] => [-x, y, -z];

const site = (s: B[]) => both(s.map(solid), spin);
/** Pods que começam de pé e, depois, os lugares vagos. Dois lugares nunca ficam a menos de um corpo um do outro. */
const PODS = site([
  ["pod", -12, 0, 8, -10, 2.6, 14], ["pod", -4, 0, 11, 0, 1.2, 13], ["pod", -20, 0, 2, -17, 1.2, 4], ["pod", -20, 0, -10, -18, 2.2, -7], ["pod", -7, 0, -11, -5, 1.2, -9],
  ["pod", 17, 0, -8, 19, 2.2, -5], ["pod", -7, 0, 18, -5, 2.2, 20], ["pod", -22, 3, -17, -20, 4.2, -15], ["pod", 19, 3, -18, 21, 4.2, -16], ["pod", -5, 4, 2, -3, 5.1, 4],
]);
const FREE = site([
  ["pod", -13, 0, -9, -11, 1.2, -7], ["pod", -4, 0, -15, -2, 2.6, -13], ["pod", -7, 0, -21, -5, 1.2, -18], ["pod", -11, 0, -15, -9, 1.2, -13],
  ["pod", -20, 0, -3, -18, 1.2, -1], ["pod", -19, 0, 9, -17, 2.6, 10.9], ["pod", -2, 0, 16, 0, 2.6, 18],
]);

export const CLUSTER: FpsMap = {
  id: "cluster", name: "Cluster Kubernetes", text: "Vivo: os pods caem e sobem em outro lugar durante a partida, e um node pode ficar NotReady.", hw: 26, hd: 22,
  solids: [
    ...both(half.map(solid), spin),
    solid(["deck", -7, 3.5, -6, 7, 4, 6]), solid(["core", -2, 0, -2, 2, 3.5, 2]),
  ],
  sites: [...PODS, ...FREE], replicas: PODS.length,
  pads: both<Pad>([{ x: -9.5, z: 3.5, to: [-5.5, 4, 4.9] }, { x: 9.5, z: -13, to: [9.5, 3, -15.5] }], (p) => ({ x: -p.x, z: -p.z, to: spin3(p.to) })),
  pickups: [
    { x: 0, y: 4, z: 0, kind: "lambda" },
    ...both<FpsPickup>([{ x: 13, y: 0, z: -3.5, kind: "rust" }, { x: -20, y: 3, z: -19, kind: "docker" }, { x: -15.5, y: 3, z: -7, kind: "otel" },
      { x: 4.5, y: 3, z: -11, kind: "python" }, { x: -12, y: 0, z: 17, kind: "kubernetes" }, { x: 0, y: 0, z: 4.5, kind: "prometheus" }, { x: -9.5, y: 0, z: -9.5, kind: "health" }, { x: 20, y: 3, z: -14, kind: "health" }], (p) => ({ ...p, x: -p.x, z: -p.z })),
  ],
  spawns: both<[number, number, number]>([[-23.5, 0, 5.5], [-24, 3, -14.5], [24.5, 3, -20.5], [0.5, 0, -19.5], [-18.5, 0, -14.5], [-23.5, 0, -4.5]], spin3),
  labels: both([{ text: "node-1", x: -20, y: 6.4, z: -21.9, turn: 0 }, { text: "node-2", x: 20, y: 6.4, z: -21.9, turn: 0 }], (l) => ({ ...l, text: l.text === "node-1" ? "node-3" : "node-4", x: -l.x, z: -l.z, turn: Math.PI })),
};

/** O olho do mapa neste tick. Depende só do relógio da partida: servidor, navegador e bots chegam ao mesmo resultado. */
export function sightAt(m: FpsMap, tick: number): "open" | "soon" | "shut" {
  if (!m.sight) return "shut";
  const t = tick / 60, at = t % m.sight.every;
  return t >= m.sight.every && at < m.sight.lasts ? "open" : m.sight.every - at <= m.sight.warn ? "soon" : "shut";
}

export type Fire = { name: string; x: number; z: number; /** Até onde já chegou, em metros. */ r: number; hot: boolean };
/** O incidente em curso neste tick: onde começou e até onde já foi, ou só o aviso. */
export function fireAt(m: FpsMap, tick: number): Fire | null {
  if (!m.fires) return null;
  const { every, warn, spread, full, reach, from } = m.fires, t = tick / 60, at = t % every, n = Math.floor(t / every);
  // Alterna os lados do mapa.
  const start = (k: number) => from[[0, 2, 1, 3][k % 4] % from.length];
  return n > 0 && at < spread + full ? { ...start(n - 1), r: reach * Math.min(1, at / spread), hot: true } : every - at <= warn ? { ...start(n), r: 0, hot: false } : null;
}
export const inFire = (m: FpsMap, f: Fire, p: { x: number; y: number; z: number }) => f.hot && p.y < m.fires!.top && Math.hypot(p.x - f.x, p.z - f.z) < f.r;

/** O que cada versão entrega. */
export const FPS_PERKS = ["", "", "Mais 10 de vida e 5% de dano.", "Dash recarrega em 1,5 s.", "Começa cada vida com a escopeta."];

export const FPS_BOTS: Record<BotLevel, { /** Segundos até reagir. */ react: number; /** Erro de mira, em radianos. */ error: number; /** Rapidez do giro. */ turn: number; strafe: number }> = {
  intern: { react: 0.9, error: 0.2, turn: 3, strafe: 0.35 },
  mid: { react: 0.55, error: 0.13, turn: 5, strafe: 0.75 },
  senior: { react: 0.32, error: 0.07, turn: 8, strafe: 1 },
};
