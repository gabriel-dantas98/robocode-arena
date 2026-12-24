import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  // O cliente já vem pronto de apps/game (npm run client).
  publicDir: "../../apps/game/dist",
  plugins: [cloudflare()],
});
