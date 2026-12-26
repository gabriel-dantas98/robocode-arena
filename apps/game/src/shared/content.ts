/** Todo o balanceamento e conteúdo do jogo. Só dados. */
import { FPS_MAP_IDS, type FpsMapId } from "./fps/content";
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const MAX_TANKS = 12;

export type ClassId = "rust" | "go" | "python" | "docker" | "kubernetes" | "terraform" | "lambda" | "prometheus" | "otel";
export type Attack = {
  text: string;
  damage: number;
  /** Projéteis por disparo e abertura entre eles, em radianos. */
  pellets: number; spread: number;
  /** Distância lateral entre projéteis paralelos. */
  lane: number;
  /** Disparos em sequência por carga. */
  burst: number;
  speed: number; range: number; bounces: number;
  /** Segundos para recuperar uma carga e intervalo mínimo entre cargas. */
  reload: number; interval: number;
};
export type ClassDef = {
  id: ClassId;
  name: string;
  kind: "Linguagem" | "Cloud" | "Cloud Native";
  role: string;
  blurb: string;
  /** Cor de identidade, usada nos detalhes do modelo. */
  accent: string;
  hp: number;
  speed: number;
  radius: number;
  attack: Attack;
  super: { name: string; text: string; /** Dano necessário para carregar. */ cost: number };
  /** O que muda na v3 (ataque) e na v4 (super). */
  v3: string;
  v4: string;
  /** Distância que os bots preferem manter do alvo. */
  range: number;
};

const attack = (a: Partial<Attack> & Pick<Attack, "text" | "damage" | "speed" | "range" | "reload">): Attack =>
  ({ pellets: 1, spread: 0, lane: 0, burst: 1, bounces: 0, interval: 0.4, ...a });

export const CLASSES: Record<ClassId, ClassDef> = {
  rust: {
    id: "rust", name: "Rust", kind: "Linguagem", role: "Linha de frente", accent: "#e8713a",
    blurb: "Se compilou, funciona. Se não compilou, a culpa é sua.",
    hp: 212, speed: 8.8, radius: 1.2,
    attack: attack({ text: "Leque curto de estilhaços.", damage: 9, pellets: 5, spread: 0.11, speed: 34, range: 11, reload: 1.4 }),
    super: { name: "Borrow Checker", text: "Por 2,5 s, toma posse dos tiros que receberia e os devolve.", cost: 170 },
    v3: "Mais dois estilhaços por disparo.", v4: "Borrow Checker dura 4 s.", range: 5,
  },
  go: {
    id: "go", name: "Go", kind: "Linguagem", role: "Mobilidade", accent: "#5fd4ee",
    blurb: "if err != nil { atira() }",
    hp: 145, speed: 12.4, radius: 0.95,
    attack: attack({ text: "Quatro tiros em sequência, que ricocheteiam.", damage: 8.2, burst: 4, speed: 38, range: 21, bounces: 1, reload: 1.15 }),
    super: { name: "go func()", text: "Dispara 16 goroutines em todas as direções.", cost: 150 },
    v3: "Cada sequência tem seis tiros.", v4: "go func() dispara 26 goroutines.", range: 10,
  },
  python: {
    id: "python", name: "Python", kind: "Linguagem", role: "Dano contínuo", accent: "#ffd43b",
    blurb: "Devagar no benchmark, letal na produção.",
    hp: 160, speed: 10.4, radius: 1,
    attack: attack({ text: "Veneno que continua ferindo por 3 s.", damage: 19, speed: 36, range: 22, reload: 1.2 }),
    super: { name: "import antigravity", text: "Salta até 14 m por cima das paredes e cai com impacto.", cost: 150 },
    v3: "Cospe dois venenos por disparo.", v4: "O impacto da queda é maior e envenena.", range: 13,
  },
  docker: {
    id: "docker", name: "Docker", kind: "Cloud Native", role: "Suporte pesado", accent: "#3aa0ff",
    blurb: "Na minha máquina funciona. Então mandamos a máquina.",
    hp: 255, speed: 8.8, radius: 1.2,
    attack: attack({ text: "Contêiner que se abre em cinco camadas ao bater.", damage: 33, speed: 33, range: 17, reload: 0.95 }),
    super: { name: "Compose Up", text: "Escudo de 60 para você e aliados a até 9 m.", cost: 170 },
    v3: "O contêiner se abre em oito camadas.", v4: "Compose Up dá 100 de escudo.", range: 10,
  },
  kubernetes: {
    id: "kubernetes", name: "Kubernetes", kind: "Cloud Native", role: "Controle", accent: "#6f9bff",
    blurb: "Doze YAMLs para dizer oi.",
    hp: 160, speed: 9.8, radius: 1.05,
    attack: attack({ text: "Dois tiros paralelos, que ricocheteiam.", damage: 15, pellets: 2, lane: 0.7, speed: 38, range: 23, bounces: 1, reload: 1.15 }),
    super: { name: "ReplicaSet", text: "Sobe dois pods que atiram sozinhos por 12 s.", cost: 170 },
    v3: "Três tiros paralelos.", v4: "ReplicaSet sobe três pods.", range: 14,
  },
  terraform: {
    id: "terraform", name: "Terraform", kind: "Cloud Native", role: "Artilharia", accent: "#a67cff",
    blurb: "Quem apagou o state?",
    hp: 168, speed: 9.8, radius: 1,
    attack: attack({ text: "Lança um bloco por cima das paredes.", damage: 49, speed: 0, range: 17, reload: 1.35, interval: 0.5 }),
    super: { name: "terraform destroy", text: "O plan marca uma área enorme; em 1,1 s o apply explode tudo.", cost: 170 },
    v3: "Os blocos explodem em uma área maior.", v4: "terraform destroy cobre uma área ainda maior.", range: 13,
  },
  lambda: {
    id: "lambda", name: "Lambda", kind: "Cloud", role: "Assassino", accent: "#ff9d2e",
    blurb: "Só existe quando alguém chama.",
    hp: 102, speed: 13.2, radius: 0.9,
    attack: attack({ text: "Três tiros rápidos e fortes de perto.", damage: 10.8, pellets: 3, spread: 0.07, speed: 44, range: 13, reload: 1.35, interval: 0.3 }),
    super: { name: "Scale to Zero", text: "Some por 4 s, corre mais, e o próximo ataque causa o dobro.", cost: 140 },
    v3: "Quatro tiros por disparo.", v4: "Fica invisível por 6 s.", range: 7,
  },
  prometheus: {
    id: "prometheus", name: "Prometheus", kind: "Cloud Native", role: "Atirador", accent: "#ff5a36",
    blurb: "Eu avisei. Está no dashboard.",
    hp: 122, speed: 10, radius: 0.95,
    attack: attack({ text: "Um tiro preciso, de longo alcance.", damage: 34, speed: 60, range: 34, bounces: 1, reload: 1.6, interval: 0.6 }),
    super: { name: "Alertmanager", text: "Revela todos os inimigos por 5 s e dispara cinco alertas teleguiados.", cost: 160 },
    v3: "O tiro ricocheteia três vezes e causa mais dano.", v4: "Dispara oito alertas.", range: 21,
  },
  otel: {
    id: "otel", name: "OpenTelemetry", kind: "Cloud Native", role: "Canhão perfurante", accent: "#f5a800",
    blurb: "Se não gerou trace, não aconteceu.",
    hp: 138, speed: 10, radius: 1,
    attack: attack({ text: "Um span que atravessa todos os tanques no caminho.", damage: 33, speed: 56, range: 28, reload: 1.4, interval: 0.5 }),
    super: { name: "Distributed Trace", text: "Um feixe largo que atravessa paredes e revela por 5 s quem acertar.", cost: 160 },
    v3: "O span também atravessa caixas e causa mais dano.", v4: "Dispara três feixes em leque.", range: 17,
  },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const isClass = (v: unknown): v is ClassId => typeof v === "string" && Object.hasOwn(CLASSES, v);

/** XP para chegar às versões 2, 3 e 4. */
export const LEVEL_XP = [5, 13, 24] as const;
export const MAX_LEVEL = LEVEL_XP.length + 1;
/** Semver: evolução é major, eliminação é minor e assistência é patch. */
export const versionName = (level: number, minor = 0, patch = 0) => `v${level}.${minor}.${patch}${level >= MAX_LEVEL ? " LTS" : ""}`;
export const perkOf = (cls: ClassId, level: number) =>
  level === 2 ? "Quarta carga de munição." : level === 3 ? CLASSES[cls].v3 : level === 4 ? CLASSES[cls].v4 : "";
export const maxHp = (t: { cls: ClassId; level: number }) => Math.round(CLASSES[t.cls].hp * (1 + 0.1 * (t.level - 1)));
export const maxAmmo = (level: number) => (level >= 2 ? 4 : 3);

export const RULES = {
  dashTime: 0.18, dashSpeed: 3, dashCooldown: 4,
  damagePerLevel: 0.07, xpKill: 2, xpAssist: 1, levelHeal: 30,
  passiveCharge: 60,
  calm: 4, regen: 0.13,
  burstGap: 0.06,
  reveal: 1, sight: 3.5,
  ownTime: [2.5, 4],
  hideTime: [4, 6], hideSpeed: 1.25, coldFactor: 2,
  leapRange: 14, leapTime: 0.42, leapRadius: [3.4, 4.6], leapDamage: 45,
  goroutines: [16, 26], goroutineDamage: 12,
  composeShield: [60, 100], composeRange: 9, composeTime: 8,
  pods: [2, 3], podHp: 60, podLife: 12, podRange: 14, podDamage: 8, podInterval: 0.65, podRadius: 0.6,
  blockDelay: 0.6, blockRadius: [2.3, 3.1],
  destroyDelay: 1.1, destroyRadius: [5.2, 6.8], destroyDamage: 110,
  alerts: [5, 8], alertDamage: 13, alertSpeed: 21, alertTurn: 4.2, markTime: 5,
  traces: [1, 3], traceDamage: 62, traceSpeed: 40, traceRange: 46, traceRadius: 0.8,
  layers: [5, 8], layerDamage: 12,
  poisonTime: 3, poisonTick: 0.5, poisonDamage: 4.5,
  bulletRadius: 0.2,
  respawn: 3, protection: 2, assistWindow: 5,
  hotfix: 50, overclockTime: 6, overclockFactor: 0.55, firewall: 50, firewallTime: 8,
  pickupRespawn: 15, pickupRadius: 1,
  crateHp: 60, crateRespawn: 25,
  overtime: 60,
} as const;

export type ModeId = "ffa" | "teams" | "fps" | "gungame";
export const MODES: Record<ModeId, { id: ModeId; name: string; text: string; goal: number; duration: number }> = {
  ffa: { id: "ffa", name: "Todos contra todos", text: "Primeiro a 20 eliminações.", goal: 20, duration: 300 },
  teams: { id: "teams", name: "Times", text: "Primeiro time a 60 eliminações.", goal: 60, duration: 300 },
  fps: { id: "fps", name: "FPS", text: "Primeira pessoa, todos contra todos. Primeiro a 20 eliminações.", goal: 20, duration: 300 },
  gungame: { id: "gungame", name: "Gun Game", text: "FPS em que a arma muda a cada 2 eliminações. Vence quem passar pelas nove.", goal: 18, duration: 420 },
};
export const isMode = (v: unknown): v is ModeId => typeof v === "string" && Object.hasOwn(MODES, v);
/** Modos em primeira pessoa. */
export const isFps = (m: ModeId | undefined) => m === "fps" || m === "gungame";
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

/** `tint` colore a borda e `label` nomeia o bloco no topo. */
export type Box = { x: number; z: number; hw: number; hd: number; h: number; tint?: string; label?: string };
export type PickupKind = "hotfix" | "overclock" | "firewall";
export const PICKUPS: Record<PickupKind, { name: string; color: string }> = {
  hotfix: { name: "Hotfix", color: "#7dff8a" },
  overclock: { name: "Overclock", color: "#ffd93d" },
  firewall: { name: "Firewall", color: "#4cb5ff" },
};
export type MapId = "datacenter" | "grafana" | "cluster" | "landscape";
export type MapDef = {
  id: MapId;
  name: string;
  text: string;
  hw: number;
  hd: number;
  walls: Box[];
  crates: Box[];
  /** Nuvens: escondem quem está dentro. */
  clouds: { x: number; z: number; r: number }[];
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
  text: "Racks, cabos e linha de tiro para todo lado.",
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
  clouds: [
    ...[1, -1].flatMap((sx) => [1, -1].flatMap((sz) => [{ x: 19 * sx, z: 17.6 * sz, r: 3.2 }, { x: 35.6 * sx, z: 7.4 * sz, r: 2.8 }])),
    { x: 10, z: 0, r: 2.7 }, { x: -10, z: 0, r: 2.7 },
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
/** Repete cada bloco girado 180°, para os dois lados terem o mesmo mapa. */
const both = <T extends { x: number; z: number }>(list: T[]): T[] =>
  list.flatMap((b) => (b.x === 0 && b.z === 0 ? [b] : [b, { ...b, x: -b.x, z: -b.z }]));
const block = (x: number, z: number, hw: number, hd: number, h: number, tint?: string, label?: string): Box => ({ x, z, hw, hd, h, tint, label });
const crate = (x: number, z: number): Box => ({ x, z, hw: 1, hd: 1, h: 1.6 });

const GRAFANA: MapDef = {
  id: "grafana",
  name: "Dashboard do Grafana",
  text: "As barras e a linha do gráfico são as paredes. O vermelho nunca é bom sinal.",
  hw: 40, hd: 28,
  walls: both([
    // Gráfico de barras: a altura segue o valor.
    block(-31, 18, 1.1, 2, 1.7, "#73bf69"), block(-25.4, 16, 1.1, 4, 2.3, "#fade2a"),
    block(-19.8, 17, 1.1, 3, 2, "#73bf69"), block(-14.2, 15, 1.1, 5, 2.9, "#f2495c"),
    // Série temporal subindo em degraus.
    block(13, 18, 3, 1, 1.8, "#5794f2"), block(17, 16, 1, 3, 1.8, "#5794f2"), block(21, 14, 3, 1, 2, "#5794f2"),
    block(25, 12, 1, 3, 2, "#5794f2"), block(29, 10, 3, 1, 2.2, "#5794f2"),
    // Painéis de estatística no centro.
    block(6.5, 0, 1, 3, 2.4, "#ff9830"), block(0, 9, 3, 1, 2.2, "#b877d9"), block(21, 0, 3, 1, 2, "#ff9830"),
  ]),
  crates: both([crate(33, 20), crate(-8, 13), crate(13.5, 5), crate(-8, 21), crate(31, 3.5)]),
  clouds: both([{ x: -22.6, z: 24, r: 2.8 }, { x: 22, z: 19, r: 3 }, { x: 14, z: 0, r: 2.6 }, { x: -35.6, z: 11, r: 2.8 }, { x: 0, z: 15.5, r: 3 }]),
  spawns: DATACENTER.spawns,
  pickups: [
    { x: 0, z: 0, kind: "firewall" },
    ...both<MapDef["pickups"][number]>([{ x: -28.2, z: 9, kind: "overclock" }, { x: 29, z: 15, kind: "hotfix" }]),
  ],
};

/** Um node: quatro cantos com portas largas nos quatro lados. */
const node = (cx: number, cz: number): Box[] => [1, -1].flatMap((sx) => [1, -1].flatMap((sz) => [
  block(cx + 6 * sx, cz + 7 * sz, 3, 0.6, 2, "#4f86ff"), block(cx + 8.4 * sx, cz + 4.6 * sz, 0.6, 1.8, 2, "#4f86ff"),
]));
const CLUSTER: MapDef = {
  id: "cluster",
  name: "Cluster Kubernetes",
  text: "Quatro nodes em volta do control plane. Quebre os pods: o ReplicaSet sobe outros.",
  hw: 40, hd: 28,
  walls: [
    ...both([...node(22, 15), ...node(22, -15)]),
    ...both([block(0, 6.5, 3, 0.8, 2.6, "#7ea6ff"), block(8, 0, 0.8, 3, 2.6, "#7ea6ff")]),
  ],
  crates: both([crate(22, 15), crate(17.2, 15), crate(26.8, 15), crate(22, -15), crate(17.2, -15), crate(26.8, -15), crate(17, 0), crate(5, 14)]),
  clouds: both([{ x: 0, z: 20, r: 3.4 }, { x: 35.6, z: 15, r: 3 }, { x: 35.6, z: -15, r: 3 }, { x: 25, z: 0, r: 3 }]),
  spawns: DATACENTER.spawns.map((p) => (Math.abs(p.x) === 19 ? { x: p.x, z: 25.4 * Math.sign(p.z) } : p)),
  pickups: [
    { x: 0, z: 0, kind: "firewall" },
    ...both<MapDef["pickups"][number]>([{ x: 22, z: 19, kind: "hotfix" }, { x: 22, z: -19, kind: "overclock" }]),
  ],
};

/** Cartões por categoria; `*` é um projeto em sandbox, que quebra. */
const CARDS: { sx: 1 | -1; sz: 1 | -1; tint: string; rows: string[][] }[] = [
  { sx: -1, sz: -1, tint: "#f5a623", rows: [["Harbor", "Flux", "Argo", "Helm"], ["Dapr", "*", "Backstage", "Buildpacks"], ["NATS", "TiKV", "*", "Vitess"]] },
  { sx: 1, sz: -1, tint: "#4f9dff", rows: [["etcd", "CoreDNS", "Envoy", "Istio"], ["Linkerd", "*", "gRPC", "KEDA"], ["Knative", "Crossplane", "*", "Volcano"]] },
  { sx: 1, sz: 1, tint: "#ff6b5e", rows: [["Jaeger", "Fluentd", "Thanos", "Cortex"], ["Falco", "*", "OPA", "Kyverno"], ["OpenTelemetry", "Litmus", "*", "Chaos Mesh"]] },
  { sx: -1, sz: 1, tint: "#43c98a", rows: [["containerd", "CRI-O", "Cilium", "CNI"], ["Rook", "*", "Longhorn", "CubeFS"], ["SPIFFE", "SPIRE", "*", "TUF"]] },
];
const CARD_X = [12.4, 18.8, 25.2, 31.6], CARD_Z = [6.6, 12.2, 17.8];
const cards = CARDS.flatMap((c) => c.rows.flatMap((row, r) => row.map((label, i) => ({ x: CARD_X[i] * c.sx, z: CARD_Z[r] * c.sz, label, tint: c.tint }))));
const LANDSCAPE: MapDef = {
  id: "landscape",
  name: "Landscape da CNCF",
  text: "Um labirinto de projetos. Ninguém conhece todos.",
  hw: 40, hd: 28,
  walls: [
    ...cards.filter((c) => c.label !== "*").map((c) => block(c.x, c.z, 1.4, 1, 1.5, c.tint, c.label)),
    ...both([block(0, 7.5, 3, 1, 2.2, "#dfe9f2"), block(6, 0, 1, 1.6, 2.2, "#dfe9f2"), block(4.6, 17.8, 1.4, 1, 1.5, "#dfe9f2")]),
  ],
  crates: cards.filter((c) => c.label === "*").map((c) => crate(c.x, c.z)),
  clouds: both([{ x: 21.9, z: 9.4, r: 2.6 }, { x: 21.9, z: -9.4, r: 2.6 }, { x: 35.8, z: 12, r: 2.6 }, { x: 35.8, z: -12, r: 2.6 }, { x: -3.5, z: 14, r: 2.8 }, { x: 14, z: 0, r: 2.8 }]),
  spawns: DATACENTER.spawns,
  pickups: [
    { x: 0, z: 0, kind: "firewall" },
    ...both<MapDef["pickups"][number]>([{ x: 28.4, z: 9.4, kind: "hotfix" }, { x: 28.4, z: -9.4, kind: "overclock" }]),
  ],
};
export const MAPS: Record<MapId, MapDef> = { datacenter: DATACENTER, grafana: GRAFANA, cluster: CLUSTER, landscape: LANDSCAPE };
export const MAP_IDS = Object.keys(MAPS) as MapId[];
export type MapChoice = MapId | FpsMapId | "random";
/** Os mapas de cada modo; "cluster" existe nos dois, com desenhos diferentes. */
export const mapsOf = (m: ModeId): readonly (MapId | FpsMapId)[] => (isFps(m) ? FPS_MAP_IDS : MAP_IDS);
export const isMapChoice = (v: unknown): v is MapChoice => v === "random" || (typeof v === "string" && (Object.hasOwn(MAPS, v) || FPS_MAP_IDS.some((m) => m === v)));
