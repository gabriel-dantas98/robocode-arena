/** Preferências locais do jogador. */
import { COLORS } from "../shared/content";
import { parseProfile, type Profile } from "../shared/protocol";
import type { Quality } from "./render/engine";
import { hasTouch } from "./touch";

export type Options = {
  quality: Quality; master: number; music: number; sfx: number; shake: boolean; calm: boolean; /** Mostra FPS e atraso de rede. */ stats: boolean;
  /** Primeira pessoa: sensibilidade de 1 a 100 e campo de visão horizontal em graus. */
  sens: number; fov: number;
  /** No toque, atira sozinho quando a mira passa sobre alguém. */
  auto: boolean;
};
const DEFAULTS: Options = { quality: "medium", master: 80, music: 50, sfx: 90, shake: true, calm: false, stats: true, sens: 40, fov: 100, auto: true };

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } };

export function loadOptions(): Options {
  // O celular começa na qualidade baixa, que dispensa sombras e brilho.
  const o = { ...DEFAULTS, ...(hasTouch() && { quality: "low" as Quality }) }, s = read("arena.options") as Record<string, unknown> | null;
  if (s && typeof s === "object") for (const k of Object.keys(DEFAULTS) as (keyof Options)[])
    if (typeof s[k] === typeof DEFAULTS[k]) (o as Record<string, unknown>)[k] = s[k];
  if (!["low", "medium", "high"].includes(o.quality)) o.quality = "medium";
  return o;
}
export const saveOptions = (o: Options) => write("arena.options", o);
/** O nome vazio indica que o jogador ainda não passou pela garagem. */
export const loadProfile = (): Profile =>
  parseProfile(read("arena.profile")) ?? { name: "", cls: "go", color: COLORS[Math.floor(Math.random() * COLORS.length)] };
export const saveProfile = (p: Profile) => write("arena.profile", p);
