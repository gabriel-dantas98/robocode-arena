/** Renderizador e pós-processamento. As cenas são trocadas por quem usa. */
import {
  ACESFilmicToneMapping, HalfFloatType, PCFShadowMap, Vector2, WebGLRenderer, WebGLRenderTarget,
  type PerspectiveCamera, type Scene,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { hasTouch } from "../touch";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export type Quality = "low" | "medium" | "high";
export type View = { scene: Scene; camera: PerspectiveCamera; /** O que precisa ser desenhado antes, como a vista de um portal. */ before?(gl: WebGLRenderer): void };

export class Engine {
  readonly gl: WebGLRenderer;
  private composer: EffectComposer | null = null;
  private pass: RenderPass | null = null;
  quality: Quality = "medium";

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.15;
    this.gl.shadowMap.type = PCFShadowMap;
    addEventListener("resize", () => this.resize());
  }
  setQuality(q: Quality) {
    this.quality = q;
    this.gl.shadowMap.enabled = q !== "low";
    this.composer?.dispose();
    this.composer = null;
    if (q !== "low") {
      const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: q === "high" ? 4 : 2 });
      this.composer = new EffectComposer(this.gl, target);
      this.pass = new RenderPass(null as never, null as never);
      this.composer.addPass(this.pass);
      this.composer.addPass(new UnrealBloomPass(new Vector2(4, 4), 0.55, 0.5, 0.95));
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }
  /** Resolução dinâmica do celular: cai quando os quadros não acompanham e volta quando sobra. */
  private scale = 1;
  private slack = 0;
  adapt(fps: number) {
    this.slack = fps < 45 ? Math.min(0, this.slack) - 1 : fps > 57 ? Math.max(0, this.slack) + 1 : 0;
    // Desce depois de 1,5 s ruim; só sobe depois de 10 s bons, para não ficar oscilando.
    const next = this.slack <= -3 ? this.scale - 0.15 : this.slack >= 20 ? this.scale + 0.15 : this.scale;
    if (next === this.scale) return;
    this.slack = 0;
    const s = Math.max(0.55, Math.min(1, next));
    if (s !== this.scale) { this.scale = s; this.resize(); }
  }
  resize() {
    // Tela de celular tem pixels pequenos: com um por ponto, a imagem ficaria borrada.
    const small = hasTouch(), cap = this.quality === "high" ? 2 : small ? 1.5 : 1;
    const ratio = Math.min(devicePixelRatio, cap) * (small ? this.scale : this.quality === "low" ? 0.8 : 1);
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(innerWidth, innerHeight, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(innerWidth, innerHeight);
  }
  render(view: View) {
    const { scene, camera } = view;
    const aspect = innerWidth / innerHeight;
    if (Math.abs(camera.aspect - aspect) > 1e-4) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
    if (this.quality !== "low") view.before?.(this.gl);
    if (this.composer && this.pass) {
      this.pass.scene = scene;
      this.pass.camera = camera;
      this.composer.render();
    } else this.gl.render(scene, camera);
  }
}
