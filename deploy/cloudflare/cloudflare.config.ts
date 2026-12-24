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
    // Só para testes: partidas curtas com GAME_MATCH_SECONDS=20.
    env: { MATCH_SECONDS: bindings.text(process.env.GAME_MATCH_SECONDS ?? "") },
    exports: { Arena: exports.durableObject({ storage: "sqlite" }) },
  },
});
