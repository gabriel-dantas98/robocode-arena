/** Mapas do modo em primeira pessoa. Metade do cenário é escrita à mão; o giro de 180° faz a outra. */
import { CLUSTER, both, solid, spin, spin3, type B, type FpsMap, type FpsMapId, type FpsPickup, type Pad } from "./content";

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
  ["pod", -23, 3, -17, -21, 4.2, -15], ["rail", -23.5, 3, -12.3, -17.3, 4, -12], ["rail", -27, 3, -21, -26.7, 4, -13],
  // Zona 1b, a 5 m: a mais alta, com um mirante.
  ["deck", 15, 4.6, -21, 27, 5, -13], ["wall", 15, 0, -14, 16, 4.6, -13], ["wall", 26, 0, -14, 27, 4.6, -13], ["wall", 26, 0, -21, 27, 4.6, -20],
  ["pod", 20, 5, -18, 22, 6.2, -16], ["rail", 19.5, 5, -13.3, 27, 6, -13], ["deck", 17, 4.6, -13, 19, 5, -7], ["rail", 17, 5, -7.3, 19, 5.9, -7],
  // Ponte norte, entre as zonas, com degraus até a mais alta.
  ["deck", -17, 2.6, -20, 11, 3, -18], ["step", 11, 2.6, -20, 12, 3.5, -18], ["step", 12, 2.6, -20, 13, 4, -18], ["step", 13, 2.6, -20, 14, 4.5, -18], ["step", 14, 2.6, -20, 15, 5, -18],
  // Ponte da zona 1a ao balanceador, no centro.
  ["deck", -17, 2.6, -14, -3, 3, -12], ["deck", -5, 2.6, -12, -3, 3, -5], ...stairs(-6, 1, 3, 2.5, "w"),
  ["rail", -6, 3, -4, -5.7, 4, 0.6], ["rail", -2.5, 3, -5, 6, 4, -4.7], ["pod", 2.5, 3, -2.5, 4, 4.2, -1],
  // Coberturas no chão.
  ["pod", -14, 0, -6, -12, 1.2, -3], ["pod", -20, 0, 2, -18, 2.4, 5], ["pod", -13, 0, 11, -10, 1.2, 13], ["pod", -2, 0, 12, 2, 2.4, 14],
  ["pod", 7, 0, -12, 9, 1.2, -9], ["pod", 21, 0, -8, 24, 2.4, -6], ["rack", -29, 0, -3, -28, 3, 3], ["pod", 2, 0, -23, 4, 1.2, -21],
];
export const AWS: FpsMap = {
  id: "aws", name: "AWS us-east-1", text: "Aberto e vertical: ilhas, pontes estreitas e tiro de longe.", hw: 30, hd: 24,
  solids: [...both(aws.map(solid), spin), solid(["deck", -6, 2.6, -5, 6, 3, 5]), solid(["core", -1.5, 0, -1.5, 1.5, 2.6, 1.5])],
  pads: both<Pad>([{ x: 11.2, z: -15.5, to: [16.6, 5, -15.5] }, { x: -9.5, z: -8, to: [-4, 3, -8] }], (p) => ({ x: -p.x, z: -p.z, to: spin3(p.to) })),
  pickups: [{ x: 0, y: 3, z: 0, kind: "lambda" }, ...twin([
    { x: -14, y: 0, z: 8, kind: "rust" }, { x: -19.5, y: 3, z: -19.5, kind: "docker" }, { x: 18, y: 5, z: -9, kind: "otel" }, { x: -2, y: 3, z: -19, kind: "python" },
    { x: 21, y: 0, z: -17, kind: "kubernetes" }, { x: 0, y: 0, z: -8, kind: "prometheus" }, { x: -22, y: 0, z: -16.5, kind: "health" }, { x: 25, y: 5, z: -19, kind: "health" }])],
  spawns: spots([[-24.5, 3, -19], [24.5, 5, -15], [-28.5, 0, 12], [8, 0, -22], [-10, 0, -16.5], [-16, 0, -0.5]]),
  labels: both([{ text: "us-east-1a", x: -21, y: 6.6, z: -23.9, turn: 0 }, { text: "us-east-1b", x: 21, y: 7.4, z: -23.9, turn: 0 }], (l) => ({ ...l, text: l.text === "us-east-1a" ? "us-east-1c" : "us-east-1d", x: -l.x, z: -l.z, turn: Math.PI })),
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

export const FPS_MAPS: Record<FpsMapId, FpsMap> = { cluster: CLUSTER, aws: AWS, onprem: ONPREM };
