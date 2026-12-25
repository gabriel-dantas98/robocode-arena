/** Mapas do modo em primeira pessoa. Metade do cenário é escrita à mão; o giro de 180° faz a outra. */
import { CLUSTER, both, solid, spin, spin3, type B, type FpsMap, type FpsMapId, type FpsPickup, type Mover, type Pad, type Portal, type Solid } from "./content";

const twin = (l: FpsPickup[]) => both<FpsPickup>(l, (p) => ({ ...p, x: -p.x, z: -p.z }));
const spots = (l: [number, number, number][]) => both(l, spin3);

/** Escada de degraus de meio metro, do mais alto ao mais baixo, na direção dada. */
const stairs = (x: number, z: number, w: number, top: number, dir: "e" | "w" | "s"): B[] => Array.from({ length: Math.round(top / 0.5) }, (_, i) => {
  const h = top - i * 0.5;
  return dir === "s" ? ["step", x, 0, z + i, x + w, h, z + i + 1] : dir === "e" ? ["step", x + i, 0, z, x + i + 1, h, z + w] : ["step", x - i - 1, 0, z, x - i, h, z + w];
});

// ───────────── AWS: aberto, em três alturas, com pontes estreitas ─────────────

const aws: B[] = [
  ["wall", -31, 0, -25, 31, 9, -24], ["wall", -31, 0, -25, -30, 9, 25],
  // Zona 1a, a 3 m.
  ["deck", -27, 2.6, -21, -17, 3, -12], ["wall", -18, 0, -13, -17, 2.6, -12], ["wall", -27, 0, -21, -26, 2.6, -20], ...stairs(-27, -12, 3, 2.5, "s"),
  ["pod", -23, 3, -17, -21, 4.2, -15], ["rail", -23.5, 3, -12.3, -17.3, 4, -12], ["rail", -27, 3, -21, -26.7, 4, -13], ["rack", -23.4, 3, -21, -20.6, 5.8, -20.4],
  // Zona 1b, a 5 m: a mais alta, com um mirante.
  ["deck", 15, 4.6, -21, 27, 5, -13], ["wall", 15, 0, -14, 16, 4.6, -13], ["wall", 26, 0, -14, 27, 4.6, -13], ["wall", 26, 0, -21, 27, 4.6, -20],
  ["pod", 20, 5, -18, 22, 6.2, -16], ["rail", 19.5, 5, -13.3, 27, 6, -13], ["deck", 17, 4.6, -13, 19, 5, -7], ["rail", 17, 5, -7.3, 19, 5.9, -7], ["rack", 16.6, 5, -21, 19.4, 7.8, -20.4],
  // Ponte norte, entre as zonas, com degraus até a mais alta.
  ["deck", -17, 2.6, -20, 11, 3, -18], ["step", 11, 2.6, -20, 12, 3.5, -18], ["step", 12, 2.6, -20, 13, 4, -18], ["step", 13, 2.6, -20, 14, 4.5, -18], ["step", 14, 2.6, -20, 15, 5, -18],
  // Ponte da zona 1a ao balanceador, no centro.
  ["deck", -17, 2.6, -14, -3, 3, -12], ["deck", -5, 2.6, -12, -3, 3, -5], ...stairs(-6, 1, 3, 2.5, "w"),
  ["rail", -6, 3, -4, -5.7, 4, 0.6], ["rail", -2.5, 3, -5, 6, 4, -4.7], ["pod", 2.5, 3, -2.5, 4, 4.2, -1],
  // Coberturas no chão.
  ["pod", -14, 0, -6, -12, 1.2, -3], ["pod", -20, 0, 2, -18, 2.4, 5], ["pod", -13, 0, 11, -10, 1.2, 13], ["pod", -2, 0, 12, 2, 2.4, 14],
  ["pod", 7, 0, -12, 9, 1.2, -9], ["pod", 21, 0, -8, 24, 2.4, -6], ["rack", -29, 0, -3, -28, 3, 3], ["pod", 2, 0, -23, 4, 1.2, -21],
];
/** Uma porta em cada zona e uma em cada face do balanceador. A cor é a da zona a que leva. */
const PORTALS: Portal[] = [
  { x: -22, y: 3, z: -20.35, yaw: Math.PI / 2, name: "us-east-1a", color: "#ff9900" }, { x: 18, y: 5, z: -20.35, yaw: Math.PI / 2, name: "us-east-1b", color: "#35c8ff" },
  { x: 22, y: 3, z: 20.35, yaw: -Math.PI / 2, name: "us-east-1c", color: "#7dff6a" }, { x: -18, y: 5, z: 20.35, yaw: -Math.PI / 2, name: "us-east-1d", color: "#ff5fb0" },
  ...[[0, -1.55, -Math.PI / 2], [1.55, 0, 0], [0, 1.55, Math.PI / 2], [-1.55, 0, Math.PI]].map(([x, z, yaw], i) => ({ x, y: 0, z, yaw, name: `alvo ${i + 1}`, color: "#ffffff" })),
];
export const AWS: FpsMap = {
  portals: PORTALS,
  id: "aws", name: "AWS us-east-1", text: "Portais entre as zonas e o balanceador, no centro. Dá para atirar através deles, e a rota muda a cada 25 s.", hw: 30, hd: 24,
  solids: [...both(aws.map(solid), spin), solid(["deck", -6, 2.6, -5, 6, 3, 5]), solid(["core", -1.5, 0, -1.5, 1.5, 2.6, 1.5])],
  pads: both<Pad>([{ x: 11.2, z: -15.5, to: [16.6, 5, -15.5] }, { x: -9.5, z: -8, to: [-4, 3, -8] }], (p) => ({ x: -p.x, z: -p.z, to: spin3(p.to) })),
  pickups: [{ x: 0, y: 3, z: 0, kind: "lambda" }, ...twin([
    { x: -14, y: 0, z: 8, kind: "rust" }, { x: -19.5, y: 3, z: -19.5, kind: "docker" }, { x: 18, y: 5, z: -9, kind: "otel" }, { x: -2, y: 3, z: -19, kind: "python" },
    { x: 21, y: 0, z: -17, kind: "kubernetes" }, { x: 0, y: 0, z: -8, kind: "prometheus" }, { x: -22, y: 0, z: -16.5, kind: "health" }, { x: 25, y: 5, z: -19, kind: "health" }])],
  spawns: spots([[-24.5, 3, -19], [24.5, 5, -15], [-28.5, 0, 12], [8, 0, -22], [-10, 0, -16.5], [-16, 0, -0.5]]),
  labels: both([{ text: "us-east-1a", x: -22, y: 6.4, z: -20.3, turn: 0 }, { text: "us-east-1b", x: 18, y: 8.4, z: -20.3, turn: 0 }], (l) => ({ ...l, text: l.text === "us-east-1a" ? "us-east-1c" : "us-east-1d", x: -l.x, z: -l.z, turn: Math.PI })),
};

// ───────────── On-premise: fechado, com teto e corredores de racks ─────────────

const onprem: B[] = [
  ["wall", -23, 0, -17, 23, 6, -16], ["wall", -23, 0, -17, -22, 6, 17],
  // Fileiras de racks: os corredores têm 3 m.
  ["rack", -14, 0, -9.5, -4.5, 2.6, -8.5], ["rack", -1, 0, -9.5, 9, 2.6, -8.5], ["rack", -16, 0, -5.5, -9, 2.6, -4.5], ["rack", -6, 0, -5.5, 5, 2.6, -4.5], ["rack", 8, 0, -5.5, 12, 2.6, -4.5],
  ["rack", -13, 0, -1, -6, 2.6, 0],
  // Escritório no canto, a 3 m, e a passarela na parede.
  ["deck", -22, 2.6, -16, -15, 3, -12], ...stairs(-15, -16, 2.5, 2.5, "e"), ["wall", -16, 0, -12.6, -15, 2.6, -12], ["rail", -20, 3, -12.3, -15, 4, -12], ["pod", -18, 3, -15.9, -16.6, 4.1, -14.9],
  ["deck", -22, 2.6, -12, -20, 3, 4], ...stairs(-22, 4, 2, 2.5, "s"), ["rail", -20.3, 3, -10, -20, 4, -3], ["wall", -20.6, 0, 3, -20, 2.6, 4],
  // Sala-cofre, com duas portas.
  ["wall", 11, 0, -12, 16, 5.6, -11.6], ["wall", 18.4, 0, -12, 22, 5.6, -11.6], ["wall", 11, 0, -13.4, 11.4, 5.6, -12], ["rack", 20.8, 0, -16, 21.8, 2.6, -13],
  // Caixas que ninguém desembalou.
  ["pod", -11.5, 0, -12.6, -9.5, 1.2, -11.2], ["pod", 4, 0, -14.4, 6, 2.2, -12.4], ["pod", 14.5, 0, -8, 16.5, 1.2, -6], ["pod", -18.5, 0, -8.5, -17, 1.2, -6.5], ["pod", -17.5, 0, 1, -15.5, 2.2, 3],
];
export const ONPREM: FpsMap = {
  id: "onprem", name: "On-premise", text: "Fechado e apertado: corredores de racks, passarela e briga de perto.", hw: 22, hd: 16,
  solids: [...both(onprem.map(solid), spin), solid(["roof", -22, 5.6, -16, 22, 6, 16]), solid(["core", -2, 0, -1, 2, 1.2, 1])],
  pads: [],
  pickups: [{ x: 0, y: 1.2, z: 0, kind: "prometheus" }, ...twin([
    { x: 1.5, y: 0, z: -7, kind: "rust" }, { x: -18.5, y: 3, z: -13.5, kind: "docker" }, { x: -21, y: 3, z: 2, kind: "otel" }, { x: 14, y: 0, z: -14, kind: "python" },
    { x: -14.5, y: 0, z: -2.5, kind: "kubernetes" }, { x: -7.5, y: 0, z: -14.5, kind: "lambda" }, { x: -12.5, y: 0, z: -7, kind: "health" }, { x: 18.5, y: 0, z: -13.5, kind: "health" }])],
  spawns: spots([[-20.5, 3, -14.5], [16.5, 0, -14.5], [0.5, 0, -14], [-21, 0, 10.4], [-20.5, 0, -8.5], [-7.5, 0, -3]]),
  labels: both([{ text: "sala-cofre", x: 16, y: 3.9, z: -15.95, turn: 0 }, { text: "rack-42", x: -4, y: 3.9, z: -15.95, turn: 0 }], (l) => ({ ...l, text: l.text === "rack-42" ? "não desligar" : "backup", x: -l.x, z: -l.z, turn: Math.PI })),
};

// ───────────── Azure: ilhas no céu, sem chão ─────────────

const azure: B[] = [
  // Ilha noroeste, a 4 m, com um terraço a 5,5 m.
  ["deck", -28, 3.2, -20, -14, 4, -8], ["deck", -28, 4, -20, -21, 5.5, -14], ["step", -21, 4, -19, -20, 5, -16], ["step", -20, 4, -19, -19, 4.5, -16],
  ["wall", -20, 4, -20, -14.5, 8, -19.6], ["rail", -28, 5.5, -20, -21, 6.5, -19.7], ["rail", -28, 5.5, -19.7, -27.7, 6.5, -14], ["rack", -28, 4, -13, -27, 6.4, -9],
  ["pod", -20.5, 4, -13.5, -18, 5.2, -11], ["pod", -25, 5.5, -16.4, -23, 6.6, -14.4], ["pod", -16, 4, -15.5, -14, 5.2, -13.5],
  // Ilha nordeste, a 6 m: a mais alta.
  ["deck", 12, 5.2, -20, 27, 6, -9], ["wall", 16, 6, -20, 23, 10, -19.6], ["rail", 17, 6, -9.3, 26, 7, -9], ["pod", 18, 6, -15, 20.5, 8.2, -12.5], ["pod", 14, 6, -13, 15.5, 7.2, -11], ["rack", 26, 6, -18, 27, 8.4, -13],
  // Ilha norte e as pontes dos dois lados.
  ["deck", -5, 3.2, -21, 5, 4, -15], ["pod", -1.2, 4, -17.4, 1.2, 5.2, -16.2],
  ["deck", -14, 3.6, -20, -5, 4, -16], ["deck", 5, 3.6, -20, 8, 4, -16], ["step", 8, 3.6, -20, 9, 4.5, -16], ["step", 9, 3.6, -20, 10, 5, -16], ["step", 10, 3.6, -20, 12, 5.5, -16],
  // Ponte da ilha noroeste ao centro.
  ["deck", -14, 3.6, -12, -4.5, 4, -8.5], ["deck", -8, 3.6, -8.5, -4.5, 4, -6],
  // Descida da ilha nordeste ao centro.
  ["step", 12, 3.6, -9, 16, 5.5, -8], ["step", 12, 3.6, -8, 16, 5, -7], ["step", 12, 3.6, -7, 16, 4.5, -6], ["deck", 12, 3.6, -6, 16, 4, -3], ["deck", 8, 3.6, -7.5, 12, 4, -3],
  // Ponte oeste, que sobe até a ilha sudoeste, e a ilhota do atalho.
  ["deck", -26, 3.6, -8, -22, 4, 6], ["step", -26, 3.6, 6, -22, 4.5, 7], ["step", -26, 3.6, 7, -22, 5, 8], ["step", -26, 3.6, 8, -22, 5.5, 9], ["deck", -22, 3.6, -3, -19, 4, 2],
  ["deck", -17, 3.2, -2.5, -11.5, 4, 2.5], ["pod", -15.5, 4, 1, -13.5, 5.2, 2.5],
  // Centro, com a varanda onde se cai vindo da ilha norte.
  ["deck", -4.5, 3.6, -10.5, 1, 4, -6], ["pod", -6.5, 4, -4, -4.5, 5.2, -2], ["rail", 1, 4, -6, 8, 5, -5.7],
  ["pod", 2, 4, -1, 4, 5.2, 1],
];
const azureAll = [...both(azure.map(solid), spin), solid(["deck", -8, 3.2, -6, 8, 4, 6]), solid(["core", -2, 4, -1.5, 2, 6.4, 1.5])];
/**
 * Muretas de 60 cm onde o piso acaba no vazio: seguram quem anda, mas dá para pular por cima.
 * As laterais do centro e as ilhotas dos atalhos ficam abertas: ali o risco é o preço do caminho curto.
 */
function curbs(all: Solid[]): Solid[] {
  const out: Solid[] = [], T = 0.25, on = (x: number, z: number, lo: number, hi: number) => all.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && o.y1 >= lo && o.y0 <= hi);
  for (const s of all) {
    if ((s.mat !== "deck" && s.mat !== "step") || (Math.abs(s.x0 + s.x1) > 27 && Math.abs(s.x0 + s.x1) < 29 && s.z0 === -2.5)) continue;
    const y = s.y1;
    for (const alongX of [true, false]) for (const side of [-1, 1]) {
      if (!alongX && s.x0 === -8 && s.x1 === 8) continue;
      const edge = alongX ? (side < 0 ? s.z0 : s.z1) : side < 0 ? s.x0 : s.x1, a = alongX ? s.x0 : s.z0 + T, b = alongX ? s.x1 : s.z1 - T;
      const bare = (t: number) => { const at = (o: number, lo: number, hi: number) => (alongX ? on(t, edge + side * o, lo, hi) : on(edge + side * o, t, lo, hi)); return !at(0.3, y - 1.1, y + 0.4) && !at(-0.12, y + 0.2, y + 0.1); };
      for (let t = a, from = NaN; ; t += T) {
        const open = t < b - 0.01 && bare(t + T / 2);
        if (open && Number.isNaN(from)) from = t;
        if (!open && !Number.isNaN(from)) {
          if (t - from >= 0.7) { const [n0, n1] = side < 0 ? [edge, edge + T] : [edge - T, edge]; out.push(solid(alongX ? ["rail", from, y, n0, t, y + 0.6, n1] : ["rail", n0, y, from, n1, y + 0.6, t])); }
          from = NaN;
        }
        if (t >= b - 0.01) break;
      }
    }
  }
  return out;
}
export const AZURE: FpsMap = {
  id: "azure", name: "Azure", text: "Ilhas no céu, ligadas por pontes. Não há chão: quem cai da nuvem está fora.", hw: 30, hd: 23, abyss: 1.2,
  solids: [...azureAll, ...curbs(azureAll)],
  pads: both<Pad>([{ x: -20.6, z: -0.5, y: 4, to: [-15.5, 4, -0.5] }, { x: -12.6, z: -1, y: 4, to: [-6.6, 4, -0.5] }, { x: -3, z: -15.8, y: 4, to: [-3, 4, -7.6] }], (p) => ({ ...p, x: -p.x, z: -p.z, to: spin3(p.to) })),
  pickups: [{ x: 0, y: 6.4, z: 0, kind: "lambda" }, ...twin([
    { x: -17, y: 4, z: -9.5, kind: "rust" }, { x: -26, y: 5.5, z: -18, kind: "docker" }, { x: 24.5, y: 6, z: -17.5, kind: "otel" }, { x: 0, y: 4, z: -19.8, kind: "python" },
    { x: -16, y: 4, z: -1.2, kind: "kubernetes" }, { x: -3, y: 4, z: 4, kind: "prometheus" }, { x: -25, y: 4, z: -11, kind: "health" }, { x: 13.5, y: 6, z: -18, kind: "health" }])],
  spawns: spots([[-22.5, 5.5, -18], [-16.5, 4, -17.5], [23, 6, -11], [16.5, 6, -17], [3, 4, -19.5], [-23.5, 4, -4]]),
  labels: both([{ text: "brazilsouth", x: -17.25, y: 6.4, z: -19.55, turn: 0 }, { text: "eastus2", x: 19.5, y: 8.4, z: -19.55, turn: 0 }], (l) => ({ ...l, text: l.text === "eastus2" ? "sem cota" : "westeurope", x: -l.x, z: -l.z, turn: Math.PI })),
};

// ───────────── Oracle: data center à noite, um labirinto que se reparticiona a cada auditoria ─────────────

const oracle: B[] = [
  ["wall", -27, 0, -21, 27, 8, -20], ["wall", -27, 0, -21, -26, 8, 21],
  // Armários que nunca saem do lugar.
  ["rack", -12, 0, -6, -11, 5, -2], ["rack", 11, 0, -6, 12, 5, -2], ["rack", -18, 0, -6, -17, 5, 2], ["rack", -14, 0, -20, -13, 5, -16], ["rack", 5, 0, -20, 6, 5, -14],
  // Altar: degraus dos quatro lados e uma coluna em cada canto.
  ["step", -3, 0, -6, 3, 0.5, -5], ["step", -3, 0, -5, 3, 1, -4], ["step", -7, 0, -2, -6, 0.5, 2], ["step", -6, 0, -2, -5, 1, 2],
  ["rail", -5, 1.5, -4, -4, 2.6, -3], ["rail", 4, 1.5, -4, 5, 2.6, -3],
  // Tribuna, a 3 m.
  ["deck", -26, 2.6, -20, -19, 3, -15], ...stairs(-26, -15, 2.5, 2.5, "s"), ["rail", -23.5, 3, -15.3, -19, 4, -15], ["pod", -21, 3, -18.2, -19.8, 4.2, -17],
  // Bancos de dados.
  ["pod", -10, 0, -13.5, -8, 1.2, -12], ["pod", 9, 0, -18, 11, 2.2, -16], ["pod", 20, 0, -7, 22, 2.2, -5], ["pod", -15.5, 0, -1, -14, 1.2, 1], ["pod", 17.5, 0, -13.5, 19, 1.2, -12], ["pod", -9, 0, -5.5, -7.5, 1.2, -4],
];
/** Partições: paredes que trocam de lugar quando o olho fecha. O texto diz em quais das três fases cada uma está de pé. */
const PARTS: [number, number, number, number, string][] = [
  [-21, -10, -13, -9, "110"], [-13, -10, -9, -9, "001"], [-9, -10, -2, -9, "101"], [-2, -10, 2, -9, "001"], [2, -10, 8, -9, "110"], [8, -10, 12, -9, "010"], [12, -10, 21, -9, "011"],
  [-6, -16, -5, -10, "101"], [14, -16, 15, -10, "110"], [-2, -15, 3, -14, "011"], [-26, -4, -22, -3, "110"], [18, -9, 19, -3, "011"], [-20, -16, -19, -10, "001"], [6, -15, 12, -14, "010"],
];
const parts = both<Mover>(PARTS.map(([x0, z0, x1, z1, on], i) => ({ kind: "gate", i, on, mat: "roof", x0, y0: 0, z0, x1, y1: 5, z1 })), (v) => ({ ...v, ...spin(v), i: v.i + PARTS.length }));
export const ORACLE: FpsMap = {
  movers: parts,
  id: "oracle", name: "Oracle", text: "Data center em labirinto. A cada 28 s vem a auditoria, que mostra todos através das paredes; depois, as partições mudam de lugar.", hw: 26, hd: 20,
  sight: { every: 28, warn: 3, lasts: 4 },
  solids: [...both(oracle.map(solid), spin), solid(["deck", -5, 0, -4, 5, 1.5, 4]), solid(["core", -1.25, 4.4, -1.25, 1.25, 6.9, 1.25])],
  pads: [],
  pickups: [{ x: 0, y: 1.5, z: 0, kind: "lambda" }, ...twin([
    { x: -15.5, y: 0, z: -12.5, kind: "rust" }, { x: -24.5, y: 3, z: -18.5, kind: "docker" }, { x: 9.5, y: 0, z: -12, kind: "otel" }, { x: -14.5, y: 0, z: -6.5, kind: "python" },
    { x: 23.5, y: 0, z: -18, kind: "kubernetes" }, { x: 0, y: 0, z: -12.3, kind: "prometheus" }, { x: -9.5, y: 0, z: -18, kind: "health" }, { x: 14.5, y: 0, z: -4.5, kind: "health" }])],
  spawns: spots([[-22, 3, -16.8], [23.5, 0, -12.5], [-9.5, 0, -15], [0.5, 0, -17.5], [-24, 0, -0.5], [8, 0, -7.5]]),
  labels: both([{ text: "Exadata", x: -9.5, y: 5, z: -19.95, turn: 0 }, { text: "por núcleo", x: 10.5, y: 5, z: -19.95, turn: 0 }], (l) => ({ ...l, text: l.text === "Exadata" ? "US$ 250 mil/mês" : "3 bilhões de Java", x: -l.x, z: -l.z, turn: Math.PI })),
};

// ───────────── Oncall: dentro de um dashboard, em pleno incidente ─────────────

const oncall: B[] = [
  ["wall", -28, 0, -22, 28, 7, -21], ["wall", -28, 0, -22, -27, 7, 22],
  // Página de status, a 3 m, com um gráfico de barras como escada.
  ["deck", -27, 2.6, -21, -20, 3, -14], ...stairs(-20, -21, 3, 2.5, "e"), ["rail", -24, 3, -14.3, -20, 4, -14], ["pod", -23, 3, -17.6, -21.5, 4.2, -16.1],
  // Flame graph: três andares, um dentro do outro.
  ["rack", 8, 0, -19, 21, 1, -16], ["rack", 10, 1, -19, 18, 2, -16], ["rack", 12, 2, -19, 16, 3, -16],
  // Painéis soltos.
  ["wall", -13, 0, -13, -5, 4, -12.4], ["wall", 4, 0, -12, 12, 4, -11.4], ["wall", 17, 0, -13, 17.6, 4, -9],
  ["pod", -9, 0, -8, -7.5, 1.2, -6.5], ["pod", 22.5, 0, -11, 24, 1.2, -9.5], ["pod", -2, 0, -18.5, 1, 1.2, -17], ["pod", -11, 0, -18, -9, 2, -16], ["pod", 23.5, 0, -17, 25, 1.2, -15.5],
  // Sala de guerra, no centro: a mesa e as cadeiras de quem está de plantão.
  ["step", -3, 0, -5, 3, 0.5, -4], ["step", -7, 0, -2, -6, 0.5, 2], ["rail", -3.4, 1, -0.5, -2.5, 1.5, 0.5],
];
/** Quatro gráficos de cinco barras, que sobem e descem como métricas ao vivo. */
const bars: Mover[] = both<Mover>([-25, 10].flatMap((x, g) => [0, 1, 2, 3, 4].map((k): Mover => ({ kind: "bar", i: g * 9 + k, mat: "roof", x0: x + k * 3, y0: 0, z0: -7, x1: x + k * 3 + 3, y1: 2.3, z1: -3 }))), (v) => ({ ...v, ...spin(v), i: v.i + 20 }));
export const ONCALL: FpsMap = {
  movers: bars,
  id: "oncall", name: "Oncall", text: "Dentro do dashboard, de plantão. As barras sobem e descem; quando o pager toca, o fogo toma o chão. Está tudo bem.", hw: 27, hd: 21,
  fires: { every: 36, warn: 4, spread: 9, full: 4, reach: 58, dps: 16, top: 0.45, from: [{ name: "checkout", x: -13, z: -15 }, { name: "login", x: 15, z: -11 }, { name: "pagamentos", x: 13, z: 15 }, { name: "busca", x: -15, z: 11 }] },
  solids: [...both(oncall.map(solid), spin), solid(["deck", -6, 0, -4, 6, 1, 4]), solid(["core", -1.6, 1, -0.9, 1.6, 1.9, 0.9])],
  pads: both<Pad>([{ x: -25.5, z: -10.5, to: [-25.3, 3, -16.5] }], (p) => ({ ...p, x: -p.x, z: -p.z, to: spin3(p.to) })),
  pickups: [{ x: 0, y: 1.9, z: 0, kind: "lambda" }, ...twin([
    { x: -9.5, y: 0, z: -10.7, kind: "rust" }, { x: -25.5, y: 3, z: -19.5, kind: "docker" }, { x: 14, y: 3, z: -17.5, kind: "otel" }, { x: -13.5, y: 0, z: -0.8, kind: "python" },
    { x: 20.5, y: 0, z: -13.5, kind: "kubernetes" }, { x: -15.5, y: 0, z: -10.3, kind: "prometheus" }, { x: 3, y: 0, z: -19, kind: "health" }, { x: -21, y: 0, z: -0.8, kind: "health" }])],
  spawns: spots([[-22, 3, -19.5], [24.5, 0, -19], [-6.5, 0, -19.5], [9, 1, -17.5], [-16, 0, -14.5], [-5, 1, -3]]),
  labels: both([{ text: "checkout", x: -13, y: 5.6, z: -20.95, turn: 0 }, { text: "login", x: 15.5, y: 5.6, z: -20.95, turn: 0 }], (l) => ({ ...l, text: l.text === "checkout" ? "pagamentos" : "busca", x: -l.x, z: -l.z, turn: Math.PI })),
};

export const FPS_MAPS: Record<FpsMapId, FpsMap> = { cluster: CLUSTER, aws: AWS, onprem: ONPREM, azure: AZURE, oracle: ORACLE, oncall: ONCALL };
