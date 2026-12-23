/** Todo o balanceamento e conteúdo do jogo. Só dados. */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const MAX_TANKS = 12;

export type ClassId = "segfault" | "stackoverflow" | "techdebt";
export type ClassDef = {
  id: ClassId;
  name: string;
  role: string;
  blurb: string;
  hp: number;
  speed: number;
  radius: number;
  damage: number;
  fireInterval: number;
  bulletSpeed: number;
  bounces: number;
  ability: { name: string; text: string; cooldown: number };
  /** Distância que os bots preferem manter do alvo. */
  range: number;
};

export const CLASSES: Record<ClassId, ClassDef> = {
  segfault: {
    id: "segfault",
    name: "Segfault",
    role: "Flanqueador",
    blurb: "Undefined behavior com lagartas.",
    hp: 80, speed: 13, radius: 0.9,
    damage: 12, fireInterval: 0.22, bulletSpeed: 34, bounces: 1,
    ability: { name: "Ponteiro Nulo", text: "Teleporta até 8 m na direção da mira.", cooldown: 8 },
    range: 9,
  },
  stackoverflow: {
    id: "stackoverflow",
    name: "Stack Overflow",
    role: "Longo alcance",
    blurb: "Copia a resposta aceita sem ler o resto.",
    hp: 100, speed: 10, radius: 1,
    damage: 28, fireInterval: 0.9, bulletSpeed: 52, bounces: 2,
    ability: { name: "Copia e Cola", text: "O próximo disparo sai triplo, em leque.", cooldown: 9 },
    range: 20,
  },
  techdebt: {
    id: "techdebt",
    name: "Tech Debt",
    role: "Linha de frente",
    blurb: "Todo mundo depende. Ninguém ousa mexer.",
    hp: 160, speed: 7.5, radius: 1.25,
    damage: 22, fireInterval: 0.6, bulletSpeed: 30, bounces: 1,
    ability: { name: "Legado", text: "Reduz o dano recebido em 60% por 3 s.", cooldown: 12 },
    range: 11,
  },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const isClass = (v: unknown): v is ClassId => typeof v === "string" && Object.hasOwn(CLASSES, v);

export const RULES = {
  dashTime: 0.18, dashSpeed: 3, dashCooldown: 3,
  teleportRange: 8,
  armorTime: 3, armorFactor: 0.4,
  tripleSpread: 0.13,
  bulletRadius: 0.2, bulletLife: 2.5,
  respawn: 3, protection: 2, assistWindow: 5,
  hotfix: 50, overclockTime: 6, overclockFactor: 0.6, firewall: 50, firewallTime: 8,
  pickupRespawn: 15, pickupRadius: 1,
  crateHp: 60, crateRespawn: 25,
  overtime: 60,
} as const;

export type ModeId = "ffa" | "teams";
export const MODES: Record<ModeId, { id: ModeId; name: string; text: string; goal: number; duration: number }> = {
  ffa: { id: "ffa", name: "Todos contra todos", text: "Primeiro a 20 eliminações.", goal: 20, duration: 300 },
  teams: { id: "teams", name: "Times", text: "Primeiro time a 40 eliminações.", goal: 40, duration: 300 },
};
export const isMode = (v: unknown): v is ModeId => v === "ffa" || v === "teams";
export const TEAMS = [
  { name: "Main", color: "#2fe0c8" },
  { name: "Fork", color: "#ff7a45" },
] as const;

export type BotLevel = "intern" | "mid" | "senior";
export const BOT_LEVELS: Record<BotLevel, { name: string; reaction: number; error: number }> = {
  intern: { name: "Estagiário", reaction: 0.6, error: 14 },
  mid: { name: "Pleno", reaction: 0.35, error: 7 },
  senior: { name: "Sênior", reaction: 0.2, error: 3 },
};
export const isLevel = (v: unknown): v is BotLevel => typeof v === "string" && Object.hasOwn(BOT_LEVELS, v);
export const BOT_NAMES = [
  "NullPointer", "OffByOne", "RaceCond", "Heisenbug", "Kernel P.", "Merge Hell",
  "Deadlock", "404", "Cron Job", "Regex", "Sudo", "Yak Shaver",
];

export const COLORS = [
  "#ff5964", "#ff9f43", "#ffd93d", "#9be564", "#2fe0c8", "#4cb5ff",
  "#7d8cff", "#d47bff", "#ff7ac6", "#f2f5f7",
];

export type Box = { x: number; z: number; hw: number; hd: number; h: number };
export type PickupKind = "hotfix" | "overclock" | "firewall";
export const PICKUPS: Record<PickupKind, { name: string; color: string }> = {
  hotfix: { name: "Hotfix", color: "#7dff8a" },
  overclock: { name: "Overclock", color: "#ffd93d" },
  firewall: { name: "Firewall", color: "#4cb5ff" },
};
export type MapDef = {
  id: string;
  name: string;
  hw: number;
  hd: number;
  walls: Box[];
  crates: Box[];
  spawns: { x: number; z: number }[];
  pickups: { x: number; z: number; kind: PickupKind }[];
};

const wall = (x: number, z: number, hw: number, hd: number, h = 2.2): Box => ({ x, z, hw, hd, h });
/** Espelha nos quatro quadrantes. */
const quad = (x: number, z: number, hw: number, hd: number, h?: number) =>
  [wall(x, z, hw, hd, h), wall(-x, z, hw, hd, h), wall(x, -z, hw, hd, h), wall(-x, -z, hw, hd, h)];
const pair = (x: number, z: number, hw: number, hd: number, h?: number) =>
  [wall(x, z, hw, hd, h), wall(-x, -z, hw, hd, h)];

const DATACENTER: MapDef = {
  id: "datacenter",
  name: "Datacenter",
  hw: 40,
  hd: 28,
  walls: [
    ...quad(5.5, 5.5, 1.3, 1.3, 2.8),
    ...quad(15, 12, 6, 1),
    ...quad(30, 18, 4, 1),
    ...quad(33, 14, 1, 3),
    ...pair(24, 0, 1, 6, 2.4),
    ...pair(14, 0, 1, 3, 2.4),
    ...pair(0, 18, 1, 4),
  ],
  crates: [
    ...quad(18.7, 6.5, 1, 1, 1.6),
    ...quad(8, 12, 1, 1, 1.6),
    ...quad(10, 21, 1, 1, 1.6),
    ...pair(30, 0, 1, 1, 1.6),
    ...pair(0, 10, 1, 1, 1.6),
  ],
  spawns: [
    { x: -36, z: -24 }, { x: 36, z: 24 }, { x: -36, z: 24 }, { x: 36, z: -24 },
    { x: -36, z: 0 }, { x: 36, z: 0 }, { x: -19, z: 23 }, { x: 19, z: -23 },
    { x: -19, z: -23 }, { x: 19, z: 23 }, { x: -4, z: -25 }, { x: 4, z: 25 },
  ],
  pickups: [
    { x: 0, z: 0, kind: "firewall" },
    { x: -28, z: -12, kind: "hotfix" }, { x: 28, z: 12, kind: "hotfix" },
    { x: 28, z: -12, kind: "overclock" }, { x: -28, z: 12, kind: "overclock" },
  ],
};
export const MAPS: Record<string, MapDef> = { datacenter: DATACENTER };
