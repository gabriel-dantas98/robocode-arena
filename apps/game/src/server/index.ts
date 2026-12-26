import { resolve } from "node:path";
import pkg from "../../package.json";
import { createApp, type Options } from "./app";

const int = (name: string, fallback: number) => {
  const v = Number(process.env[name] || fallback);
  if (!Number.isFinite(v) || v <= 0) throw new Error(`${name} inválido: ${process.env[name]}`);
  return v;
};
const log: Options["log"] = (level, msg, extra) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), level, msg, ...extra }));

const app = createApp({
  port: int("GAME_PORT", 7620),
  dist: resolve(import.meta.dir, "../../dist"),
  version: pkg.version,
  maxConnections: int("GAME_MAX_CONNECTIONS", 40),
  maxRooms: int("GAME_MAX_ROOMS", 20),
  matchSeconds: process.env.GAME_MATCH_SECONDS ? int("GAME_MATCH_SECONDS", 300) : undefined,
  countdown: 3,
  allowedOrigins: (process.env.GAME_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  log,
});
log("info", "servidor no ar", { port: app.server.port, version: pkg.version });

for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.once(sig, async () => {
    log("info", "encerrando", { sig });
    await app.stop();
    process.exit(0);
  });
