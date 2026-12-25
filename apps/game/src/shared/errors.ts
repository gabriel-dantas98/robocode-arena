/** O motivo de cada queda, na língua de quem está de plantão. */
import type { ClassId } from "./content";

export const COMMON = ["NullPointerException", "OOMKilled", "Segmentation fault", "Stack overflow", "SIGKILL", "502 Bad Gateway", "Connection refused"];
/** O que derruba: uma arma, a granada, a queda do mapa ou o fogo do plantão. */
export type Tech = ClassId | "fork" | "fall" | "fire";
/** Erros típicos da tecnologia que derrubou. */
export const ERRORS: Record<Tech, string[]> = {
  fall: ["Region unavailable", "503 Service Unavailable", "SkuNotAvailable"],
  fire: ["Error budget exhausted", "SEV1", "SLO violated", "Está tudo bem"],
  fork: ["fork: Resource temporarily unavailable", "pids.max exceeded", ":(){ :|:& };:"],
  go: ["nil pointer dereference", "all goroutines are asleep", "context deadline exceeded"],
  rust: ["panicked at unwrap()", "borrow of moved value", "index out of bounds"],
  python: ["IndentationError", "ModuleNotFoundError", "RecursionError"],
  docker: ["OOMKilled", "Exited (137)", "no space left on device"],
  kubernetes: ["Evicted", "ImagePullBackOff", "CreateContainerError"],
  terraform: ["Destroy complete!", "state lock error", "cycle detected"],
  lambda: ["Task timed out", "429 Too Many Requests", "Runtime.ExitError"],
  prometheus: ["TargetDown", "InstanceDown", "too many samples"],
  otel: ["span dropped", "exporter timeout", "context canceled"],
};
/** Na Oracle, o banco também reclama. */
const ORA = ["ORA-00600: internal error", "ORA-01555: snapshot too old", "ORA-12154: TNS", "ORA-00942: table or view does not exist", "ORA-01017: invalid username/password", "ORA-04031: out of shared memory"];
/** Quedas seguidas, sem derrubar ninguém, até entrar em loop. */
export const LOOP = 3;

/** Embaralha: posições vizinhas dão erros diferentes. */
const mix = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };
/** O evento é a semente, então todos na partida leem o mesmo erro. */
export function errorOf(o: { id: number; by: number; x: number; z: number; tech?: Tech; head?: boolean; falls: number; map?: string }): string {
  if (o.falls >= LOOP) return "CrashLoopBackOff";
  if (o.head) return "Kernel panic";
  const list = [...(o.tech ? ERRORS[o.tech] : []), ...COMMON], seed = mix(Math.round(o.x * 100) * 31 + Math.round(o.z * 100) * 17 + o.id * 7 + o.by * 13);
  if (o.map === "oracle" && seed % 2) return ORA[Math.floor(seed / 2) % ORA.length];
  // Dois terços das vezes, o erro é da tecnologia; na queda do mapa e no fogo, sempre.
  const own = o.tech && (o.tech === "fall" || o.tech === "fire" || seed % 3) ? ERRORS[o.tech].length : list.length;
  return list[Math.floor(seed / 3) % own];
}
