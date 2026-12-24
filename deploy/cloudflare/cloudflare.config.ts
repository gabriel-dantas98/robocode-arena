import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "infra-arena",
    entrypoint,
    compatibilityDate: "2026-12-17",
    observability: { enabled: true },
    assets: {
      // /g/CODIGO abre o jogo; o Worker só roda no que não é arquivo.
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/ws/game", "/api/game/*"],
    },
    // Vazio usa o padrão. GAME_MATCH_SECONDS=20 dá partidas curtas, para testes.
    env: {
      MATCH_SECONDS: bindings.text(process.env.GAME_MATCH_SECONDS ?? ""),
      MAX_CONNECTIONS: bindings.text(process.env.GAME_MAX_CONNECTIONS ?? ""),
      MAX_ROOMS: bindings.text(process.env.GAME_MAX_ROOMS ?? ""),
    },
    exports: { Arena: exports.durableObject({ storage: "sqlite" }) },
  },
});
