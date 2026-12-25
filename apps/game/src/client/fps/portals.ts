/** Portais: a moldura na cor do destino e, no mais próximo, a vista de verdade do outro lado. */
import { BoxGeometry, Color, Group, HalfFloatType, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer } from "three";
import type { FpsMap, Portal } from "../../shared/fps/content";
import { beside, PORTAL, routeIn, ROUTES } from "../../shared/fps/live";
import { castWorld } from "../../shared/fps/sim";

/** Até que distância o portal mostra o outro lado. */
const FAR = 26;
const vertexShader = "varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const fragmentShader = `
uniform sampler2D view; uniform vec2 size; uniform vec3 tint; uniform float time, open, alarm; varying vec2 v;
void main() {
  vec2 p = (v - 0.5) * vec2(2.0, 2.4);
  float r = length(p), a = atan(p.y, p.x), w = sin(a * 3.0 + r * 7.0 - time * 4.0) * 0.5 + 0.5;
  vec3 swirl = tint * (0.18 + 0.5 * w * smoothstep(1.5, 0.2, r));
  vec2 edge = min(v, 1.0 - v) * vec2(2.0, 2.4);
  float rim = smoothstep(0.16, 0.0, min(edge.x, edge.y));
  vec3 seen = texture2D(view, gl_FragCoord.xy / size).rgb;
  vec3 c = mix(swirl, seen, open * (1.0 - 0.25 * w * alarm)) + tint * rim * (0.6 + 0.8 * alarm * (sin(time * 16.0) * 0.5 + 0.5));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Portals {
  readonly group = new Group();
  private target = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  private eye = new PerspectiveCamera();
  private size = new Vector2();
  private doors: { p: Portal; mat: ShaderMaterial; frame: MeshBasicMaterial; open: number }[];
  /** O portal com a vista aberta agora. */
  active = -1;

  constructor(private readonly map: FpsMap) {
    this.doors = map.portals!.map((p) => {
      const mat = new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { view: { value: this.target.texture }, size: { value: this.size }, tint: { value: new Color(p.color) }, time: { value: 0 }, open: { value: 0 }, alarm: { value: 0 } } });
      const frame = new MeshBasicMaterial(), root = new Group(), h = PORTAL.height, w = PORTAL.half;
      root.add(new Mesh(new PlaneGeometry(w * 2, h).translate(0, h / 2, 0), mat));
      for (const [a, b, x, y] of [[0.12, h + 0.12, -w - 0.06, h / 2 + 0.06], [0.12, h + 0.12, w + 0.06, h / 2 + 0.06], [w * 2 + 0.24, 0.12, 0, h + 0.06]]) root.add(new Mesh(new BoxGeometry(a, b, 0.16).translate(x, y, 0), frame));
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = Math.PI / 2 - p.yaw;
      this.group.add(root);
      return { p, mat, frame, open: 0 };
    });
  }
  update(dt: number, time: number, tick: number, links: number[]) {
    const left = routeIn(tick), alarm = left < ROUTES.warn ? 1 : 0;
    this.doors.forEach((d, k) => {
      // A porta da zona tem a cor dela; a do balanceador, a cor da zona a que leva.
      const color = k < 4 ? d.p.color : this.map.portals![links[k]].color;
      d.open += ((k === this.active ? 1 : 0) - d.open) * (1 - Math.exp(-dt * 12));
      d.mat.uniforms.tint.value.set(color);
      d.mat.uniforms.time.value = time; d.mat.uniforms.open.value = d.open; d.mat.uniforms.alarm.value = alarm;
      d.frame.color.set(color).multiplyScalar(alarm && Math.sin(time * 16) < 0 ? 0.35 : 1.5);
    });
  }
  /** Desenha o que se vê através do portal mais próximo à vista. */
  render(gl: WebGLRenderer, scene: Scene, cam: PerspectiveCamera, now: FpsMap) {
    cam.updateMatrixWorld();
    const o = cam.position, dir = cam.getWorldDirection(new Vector3());
    let best = FAR;
    this.active = -1;
    this.doors.forEach(({ p }, k) => {
      const { d } = beside(p, o), mid = { x: p.x + Math.cos(p.yaw) * 0.1 - o.x, y: p.y + 1.2 - o.y, z: p.z + Math.sin(p.yaw) * 0.1 - o.z }, far = Math.hypot(mid.x, mid.y, mid.z);
      if (d < 0.02 || far > best || (far > 3 && (mid.x * dir.x + mid.y * dir.y + mid.z * dir.z) / far < 0.35)) return;
      // Basta um lado do portal à vista.
      const seen = [-0.8, 0, 0.8].some((s) => { const v = { x: mid.x - Math.sin(p.yaw) * s, y: mid.y, z: mid.z + Math.cos(p.yaw) * s }, l = Math.hypot(v.x, v.y, v.z); return castWorld(now, { x: o.x, y: o.y, z: o.z, dx: v.x / l, dy: v.y / l, dz: v.z / l }, l) > l - 0.3; });
      if (seen) { best = far; this.active = k; }
    });
    if (this.active < 0) return;
    const a = this.map.portals![this.active], b = this.map.portals![now.links![this.active]], turn = b.yaw - a.yaw + Math.PI;
    gl.getDrawingBufferSize(this.size);
    this.target.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2));
    const e = this.eye;
    e.matrixAutoUpdate = false;
    e.matrix.makeTranslation(b.x, b.y, b.z).multiply(new Matrix4().makeRotationY(-turn)).multiply(new Matrix4().makeTranslation(-a.x, -a.y, -a.z)).multiply(cam.matrixWorld);
    e.matrixWorld.copy(e.matrix); e.matrixWorldInverse.copy(e.matrix).invert();
    e.matrixWorldAutoUpdate = false;
    // O plano de corte fica na saída: o que está entre a câmera e ela não aparece.
    const n = new Vector3(Math.cos(b.yaw), 0, Math.sin(b.yaw)), plane = new Plane().setFromNormalAndCoplanarPoint(n, new Vector3(b.x, b.y, b.z).addScaledVector(n, 0.02)).applyMatrix4(e.matrixWorldInverse);
    e.projectionMatrix.copy(cam.projectionMatrix);
    const m = e.projectionMatrix.elements, c = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const q = new Vector4((Math.sign(c.x) + m[8]) / m[0], (Math.sign(c.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    c.multiplyScalar(2 / c.dot(q));
    m[2] = c.x; m[6] = c.y; m[10] = c.z + 1; m[14] = c.w;
    e.projectionMatrixInverse.copy(e.projectionMatrix).invert();
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    this.group.visible = false;
    gl.setRenderTarget(this.target);
    gl.clear();
    gl.render(scene, e);
    gl.setRenderTarget(null);
    this.group.visible = true;
    gl.shadowMap.autoUpdate = shadows;
  }
  dispose() { this.target.dispose(); }
}
