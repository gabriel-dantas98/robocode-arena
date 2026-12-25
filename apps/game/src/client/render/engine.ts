/** Renderizador e pós-processamento. As cenas são trocadas por quem usa. */
import {
  ACESFilmicToneMapping, HalfFloatType, PCFShadowMap, Vector2, WebGLRenderer, WebGLRenderTarget,
  type PerspectiveCamera, type Scene,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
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
  resize() {
    const ratio = Math.min(devicePixelRatio, this.quality === "high" ? 2 : 1) * (this.quality === "low" ? 0.8 : 1);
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
