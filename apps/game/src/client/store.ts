/** Preferências locais do jogador. */
import { COLORS, isClass } from "../shared/content";
import { parseProfile, type Profile } from "../shared/protocol";
import type { Quality } from "./render/engine";

export type Options = {
  quality: Quality; master: number; music: number; sfx: number; shake: boolean; calm: boolean; fps: boolean;
};
const DEFAULTS: Options = { quality: "medium", master: 80, music: 50, sfx: 90, shake: true, calm: false, fps: false };

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } };

export function loadOptions(): Options {
  const o = { ...DEFAULTS }, s = read("arena.options") as Record<string, unknown> | null;
  if (s && typeof s === "object") for (const k of Object.keys(DEFAULTS) as (keyof Options)[])
    if (typeof s[k] === typeof DEFAULTS[k]) (o as Record<string, unknown>)[k] = s[k];
  if (!["low", "medium", "high"].includes(o.quality)) o.quality = "medium";
  return o;
}
export const saveOptions = (o: Options) => write("arena.options", o);
/** O nome vazio indica que o jogador ainda não passou pela garagem. */
export const loadProfile = (): Profile => {
  const saved = read("arena.profile") as Partial<Profile> | null;
  // Tanque que saiu do elenco: mantém nick e cor.
  if (saved && typeof saved === "object" && !isClass(saved.cls)) saved.cls = "go";
  return parseProfile(saved) ?? { name: "", cls: "go", color: COLORS[Math.floor(Math.random() * COLORS.length)] };
};
export const saveProfile = (p: Profile) => write("arena.profile", p);
