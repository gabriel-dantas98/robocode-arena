/** Todo o som é sintetizado em tempo real; não há arquivos de áudio. */
import type { ClassId } from "../shared/content";

type Out = { gain: number; pan: number };
const FULL: Out = { gain: 1, pan: 0 };
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private vol = { master: 0.8, music: 0.5, sfx: 0.9 };
  private step = 0;
  private nextAt = 0;
  /** 0 menu, 1 partida, 2 reta final */
  intensity = 0;
  listener: { x: number; z: number; /** Só em primeira pessoa: para onde se olha. */ yaw?: number } = { x: 0, z: 0 };

  /** Precisa ser chamado num gesto do usuário. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volumes(this.vol);
    this.nextAt = c.currentTime + 0.1;
    setInterval(() => this.sequence(), 60);
  }
  volumes(v: { master: number; music: number; sfx: number }) {
    this.vol = v;
    if (!this.ctx) return;
    this.master.gain.value = v.master;
    this.music.gain.value = v.music * 0.5;
    this.sfx.gain.value = v.sfx;
  }

  // ───────────── blocos ─────────────

  private chain(at: Out, dest: AudioNode = this.sfx): AudioNode {
    const p = this.ctx!.createStereoPanner(), g = this.ctx!.createGain();
    p.pan.value = at.pan;
    g.gain.value = at.gain;
    p.connect(g).connect(dest);
    return p;
  }
  private tone(o: { f: number; to?: number; t: number; type?: OscillatorType; v: number; at?: number; a?: number; cut?: number }, out: AudioNode) {
    const c = this.ctx!, t0 = o.at ?? c.currentTime;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.to), t0 + o.t);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(o.v, t0 + (o.a ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.t);
    let tail: AudioNode = osc;
    if (o.cut) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = o.cut; osc.connect(f); tail = f; }
    tail.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + o.t + 0.02);
  }
  private hiss(o: { t: number; v: number; f: number; to?: number; q?: number; type?: BiquadFilterType; at?: number }, out: AudioNode) {
    const c = this.ctx!, t0 = o.at ?? c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = o.type ?? "lowpass";
    f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.f, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + o.t);
    g.gain.setValueAtTime(o.v, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.t);
    s.connect(f).connect(g).connect(out);
    s.start(t0, Math.random() * 0.4);
    s.stop(t0 + o.t + 0.02);
  }
  private near(x: number, z: number): Out {
    const dx = x - this.listener.x, dz = z - this.listener.z, d = Math.hypot(dx, dz), yaw = this.listener.yaw;
    if (yaw !== undefined) {
      const side = d > 0.5 ? (dz * Math.cos(yaw) - dx * Math.sin(yaw)) / d : 0;
      return { gain: 1 / (1 + (d / 13) ** 2), pan: side * 0.8 };
    }
    return { gain: 1 / (1 + (d / 11) ** 2), pan: Math.max(-0.8, Math.min(0.8, dx / 22)) };
  }
  private play(at: Out, f: (out: AudioNode) => void) {
    if (!this.ctx || this.ctx.state !== "running" || at.gain < 0.03) return;
    f(this.chain(at));
  }

  // ───────────── efeitos ─────────────

  shot(cls: ClassId, x: number, z: number) {
    this.play(this.near(x, z), (o) => {
      switch (cls) {
        case "go": this.tone({ f: 860, to: 260, t: 0.07, type: "square", v: 0.13, cut: 3400 }, o); this.hiss({ t: 0.04, v: 0.14, f: 5200 }, o); break;
        case "lambda": this.tone({ f: 620, to: 110, t: 0.11, type: "sawtooth", v: 0.18, cut: 3000 }, o); this.hiss({ t: 0.08, v: 0.26, f: 4800 }, o); break;
        case "rust": this.tone({ f: 210, to: 46, t: 0.2, v: 0.6 }, o); this.hiss({ t: 0.18, v: 0.55, f: 3000, to: 300 }, o); break;
        case "python": this.hiss({ t: 0.22, v: 0.4, f: 6200, to: 1800, type: "bandpass", q: 2 }, o); this.tone({ f: 330, to: 120, t: 0.14, type: "triangle", v: 0.3 }, o); break;
        case "docker": this.tone({ f: 170, to: 38, t: 0.3, v: 0.75 }, o); this.hiss({ t: 0.2, v: 0.4, f: 1500, to: 200 }, o); break;
        case "kubernetes": this.tone({ f: 440, to: 150, t: 0.12, type: "square", v: 0.16, cut: 2400 }, o); this.tone({ f: 660, to: 220, t: 0.1, type: "triangle", v: 0.2 }, o); break;
        case "terraform": this.tone({ f: 120, to: 420, t: 0.16, type: "triangle", v: 0.42 }, o); this.hiss({ t: 0.14, v: 0.3, f: 900 }, o); break;
        case "prometheus": this.tone({ f: 300, to: 52, t: 0.26, type: "triangle", v: 0.62 }, o); this.hiss({ t: 0.18, v: 0.52, f: 4200, to: 500 }, o); this.tone({ f: 1900, to: 500, t: 0.12, v: 0.08 }, o); break;
        case "otel": this.tone({ f: 740, to: 185, t: 0.24, type: "sawtooth", v: 0.2, cut: 2200 }, o); this.tone({ f: 150, to: 48, t: 0.2, v: 0.5 }, o); this.hiss({ t: 0.1, v: 0.25, f: 3600 }, o);
      }
    });
  }
  /** Armas do FPS; as que soam como o tanque da mesma tecnologia usam o som dele. */
  gun(id: ClassId, x: number, z: number) {
    if (!["python", "kubernetes", "prometheus", "terraform"].includes(id)) return this.shot(id, x, z);
    this.play(this.near(x, z), (o) => {
      switch (id) {
        case "python": this.tone({ f: 260, to: 44, t: 0.24, v: 0.65 }, o); this.hiss({ t: 0.16, v: 0.5, f: 4600, to: 500 }, o); this.tone({ f: 1500, to: 420, t: 0.05, type: "square", v: 0.1 }, o); break;
        case "kubernetes": this.tone({ f: 420 + Math.random() * 60, to: 120, t: 0.05, type: "square", v: 0.12, cut: 2200 }, o); this.hiss({ t: 0.04, v: 0.17, f: 3600 }, o); break;
        case "prometheus": this.hiss({ t: 0.16, v: 0.2, f: 900 + Math.random() * 500, to: 350, type: "bandpass", q: 0.7 }, o); this.tone({ f: 70 + Math.random() * 20, t: 0.1, type: "triangle", v: 0.12 }, o); break;
        case "terraform": this.hiss({ t: 0.2, v: 0.45, f: 500, to: 2600, type: "bandpass", q: 1.6 }, o); this.tone({ f: 190, to: 60, t: 0.16, type: "triangle", v: 0.3 }, o);
      }
    });
  }
  bounce(x: number, z: number) { this.play(this.near(x, z), (o) => this.tone({ f: 1500 + Math.random() * 900, to: 900, t: 0.09, type: "triangle", v: 0.12 }, o)); }
  puff(x: number, z: number) { this.play(this.near(x, z), (o) => this.hiss({ t: 0.1, v: 0.22, f: 1400, to: 300 }, o)); }
  hit(x: number, z: number) { this.play(this.near(x, z), (o) => { this.hiss({ t: 0.12, v: 0.4, f: 2600, to: 400 }, o); this.tone({ f: 220, to: 80, t: 0.12, type: "square", v: 0.18, cut: 1200 }, o); }); }
  /** Confirmação de acerto do próprio jogador. */
  marker() { this.play(FULL, (o) => this.tone({ f: 1250, t: 0.05, type: "square", v: 0.07 }, o)); }
  hurt() { this.play(FULL, (o) => { this.tone({ f: 130, to: 48, t: 0.2, v: 0.6 }, o); this.hiss({ t: 0.12, v: 0.25, f: 900 }, o); }); }
  boom(x: number, z: number) {
    this.play(this.near(x, z), (o) => {
      this.tone({ f: 130, to: 26, t: 0.75, v: 0.95 }, o);
      this.hiss({ t: 0.85, v: 0.75, f: 2600, to: 90 }, o);
      this.hiss({ t: 0.09, v: 0.5, f: 6500 }, o);
    });
  }
  frag() { this.play(FULL, (o) => { const t = this.ctx!.currentTime; [76, 83].forEach((n, i) => this.tone({ f: hz(n), t: 0.16, type: "triangle", v: 0.24, at: t + i * 0.07 }, o)); }); }
  footstep(x: number, z: number, own: boolean) { this.play(own ? { gain: 0.45, pan: 0 } : this.near(x, z), (o) => { this.hiss({ t: 0.06, v: own ? 0.16 : 0.42, f: 700 + Math.random() * 300, to: 180 }, o); this.tone({ f: 120, to: 60, t: 0.06, v: own ? 0.16 : 0.4 }, o); }); }
  jump(x: number, z: number) { this.play(this.near(x, z), (o) => this.tone({ f: 180, to: 320, t: 0.1, type: "triangle", v: 0.14 }, o)); }
  pad(x: number, z: number) { this.play(this.near(x, z), (o) => { this.tone({ f: 160, to: 900, t: 0.35, type: "triangle", v: 0.32 }, o); this.hiss({ t: 0.3, v: 0.3, f: 700, to: 4200, type: "bandpass", q: 1.4 }, o); }); }
  /** Subida enquanto a Lambda carrega. */
  warp(x: number, z: number) { this.play(this.near(x, z), (o) => { this.tone({ f: 880, to: 220, t: 0.22, type: "triangle", v: 0.26 }, o); this.hiss({ t: 0.25, v: 0.3, f: 3200, to: 500, type: "bandpass", q: 1.6 }, o); }); }
  charge(t: number) { this.play(FULL, (o) => this.tone({ f: 170, to: 760, t, type: "sawtooth", v: 0.1, a: t * 0.7, cut: 1800 }, o)); }
  head() { this.play(FULL, (o) => { this.tone({ f: 1900, t: 0.09, type: "square", v: 0.08 }, o); this.tone({ f: 2500, t: 0.14, type: "triangle", v: 0.16 }, o); }); }
  swap() { this.play(FULL, (o) => { this.hiss({ t: 0.05, v: 0.16, f: 2400 }, o); this.tone({ f: 300, to: 420, t: 0.06, type: "square", v: 0.05, cut: 1500 }, o); }); }
  dash(x: number, z: number) { this.play(this.near(x, z), (o) => this.hiss({ t: 0.26, v: 0.4, f: 500, to: 3800, type: "bandpass", q: 1.4 }, o)); }
  super(cls: ClassId, x: number, z: number) {
    this.play(this.near(x, z), (o) => {
      const t = this.ctx!.currentTime;
      const arp = (notes: number[], gap: number, type: OscillatorType, v: number) => notes.forEach((n, i) => this.tone({ f: hz(n), t: 0.14, type, v, cut: 3200, at: t + i * gap }, o));
      this.tone({ f: 90, to: 260, t: 0.3, type: "sawtooth", v: 0.26, cut: 900 }, o);
      switch (cls) {
        case "rust": this.tone({ f: 92, t: 0.6, type: "sawtooth", v: 0.35, cut: 520 }, o); this.tone({ f: 184, to: 138, t: 0.5, type: "square", v: 0.12, cut: 900 }, o); break;
        case "go": arp([67, 71, 74, 79, 83, 86], 0.03, "square", 0.12); break;
        case "python": this.tone({ f: 180, to: 900, t: 0.4, type: "triangle", v: 0.35 }, o); break;
        case "docker": arp([57, 64, 69], 0.08, "triangle", 0.28); break;
        case "kubernetes": arp([62, 69, 74, 81], 0.07, "square", 0.12); break;
        case "terraform": for (let i = 0; i < 4; i++) this.tone({ f: 520, t: 0.12, type: "square", v: 0.12, cut: 1800, at: t + i * 0.26 }, o); break;
        case "lambda": this.tone({ f: 1500, to: 160, t: 0.4, type: "sine", v: 0.22 }, o); this.hiss({ t: 0.4, v: 0.25, f: 6000, to: 300 }, o); break;
        case "prometheus": for (let i = 0; i < 3; i++) this.tone({ f: 980, to: 740, t: 0.12, type: "square", v: 0.13, cut: 2600, at: t + i * 0.13 }, o); break;
        case "otel": arp([59, 66, 71, 78], 0.05, "sawtooth", 0.14); this.tone({ f: 70, to: 34, t: 0.7, v: 0.7 }, o);
      }
    });
  }
  blast(x: number, z: number, big: boolean) {
    this.play(this.near(x, z), (o) => { const k = big ? 1 : 0.6; this.tone({ f: 150 * k + 40, to: 28, t: 0.6 * k, v: 0.9 * k }, o); this.hiss({ t: 0.6 * k, v: 0.7 * k, f: 2200, to: 110 }, o); });
  }
  toss(x: number, z: number) { this.play(this.near(x, z), (o) => this.hiss({ t: 0.16, v: 0.3, f: 900, to: 2600, type: "bandpass", q: 1.2 }, o)); }
  /** Granada quicando ou prestes a explodir. */
  tick(x: number, z: number) { this.play(this.near(x, z), (o) => this.tone({ f: 1500, to: 900, t: 0.05, type: "square", v: 0.12, cut: 3000 }, o)); }
  own(x: number, z: number) { this.play(this.near(x, z), (o) => this.tone({ f: 1800, to: 2600, t: 0.12, type: "triangle", v: 0.22 }, o)); }
  pod(x: number, z: number, up: boolean) { this.play(this.near(x, z), (o) => this.tone({ f: up ? 320 : 640, to: up ? 760 : 160, t: 0.18, type: "square", v: 0.12, cut: 2000 }, o)); }
  charged() { this.play(FULL, (o) => { const t = this.ctx!.currentTime; [74, 81].forEach((n, i) => this.tone({ f: hz(n), t: 0.22, type: "triangle", v: 0.2, at: t + i * 0.09 }, o)); }); }
  levelUp() { this.play(FULL, (o) => { const t = this.ctx!.currentTime; [62, 66, 69, 74, 78, 81, 86].forEach((n, i) => { this.tone({ f: hz(n), t: 0.3, type: "square", v: 0.1, cut: 3400, at: t + i * 0.06 }, o); this.tone({ f: hz(n - 12), t: 0.3, type: "triangle", v: 0.16, at: t + i * 0.06 }, o); }); }); }
  pickup(x: number, z: number) { this.play(this.near(x, z), (o) => { const t = this.ctx!.currentTime; [69, 73, 76, 81].forEach((n, i) => this.tone({ f: hz(n), t: 0.18, type: "triangle", v: 0.2, at: t + i * 0.05 }, o)); }); }
  crate(x: number, z: number) { this.play(this.near(x, z), (o) => { this.hiss({ t: 0.3, v: 0.6, f: 1700, to: 260 }, o); this.tone({ f: 210, to: 70, t: 0.18, type: "square", v: 0.22, cut: 700 }, o); }); }
  spawn() { this.play(FULL, (o) => { this.tone({ f: 170, to: 680, t: 0.34, type: "triangle", v: 0.26 }, o); }); }
  move() { this.play(FULL, (o) => this.tone({ f: 620, t: 0.035, type: "square", v: 0.04, cut: 2400 }, o)); }
  click() { this.play(FULL, (o) => { this.tone({ f: 440, to: 880, t: 0.08, type: "square", v: 0.08, cut: 3000 }, o); }); }
  count(go: boolean) { this.play(FULL, (o) => this.tone({ f: go ? 1046 : 523, t: go ? 0.5 : 0.16, type: "square", v: 0.16, cut: 3600 }, o)); }
  alarm() { this.play(FULL, (o) => { const t = this.ctx!.currentTime; for (let i = 0; i < 3; i++) this.tone({ f: 740, to: 560, t: 0.22, type: "sawtooth", v: 0.14, cut: 2200, at: t + i * 0.26 }, o); }); }
  end(won: boolean) {
    this.play(FULL, (o) => {
      const t = this.ctx!.currentTime;
      (won ? [62, 66, 69, 74, 78, 81] : [62, 60, 57, 53]).forEach((n, i) => {
        this.tone({ f: hz(n), t: 0.7, type: "sawtooth", v: 0.13, cut: 2400, at: t + i * 0.12 }, o);
        this.tone({ f: hz(n - 12), t: 0.7, type: "triangle", v: 0.16, at: t + i * 0.12 }, o);
      });
    });
  }

  // ───────────── música ─────────────

  private sequence() {
    const c = this.ctx!;
    if (c.state !== "running" || this.vol.music <= 0) { this.nextAt = c.currentTime + 0.1; return; }
    if (this.nextAt < c.currentTime) this.nextAt = c.currentTime + 0.05;
    const beat = 60 / (this.intensity === 0 ? 96 : this.intensity === 1 ? 124 : 136) / 4;
    while (this.nextAt < c.currentTime + 0.25) {
      this.bar(this.step++, this.nextAt, beat);
      this.nextAt += beat;
    }
  }
  private bar(n: number, at: number, beat: number) {
    const s = n % 16, bar = Math.floor(n / 16) % 8, out = this.music, hot = this.intensity > 0;
    // Ré menor: i, VI, III, VII, com variação na segunda metade.
    const root = [38, 34, 41, 36, 38, 34, 43, 45][bar];
    const chord = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7], [0, 3, 7], [0, 3, 7]][bar];
    if (s === 0) for (const i of chord) this.tone({ f: hz(root + 24 + i), t: beat * 17, type: "sawtooth", v: hot ? 0.045 : 0.07, a: beat * 3, cut: hot ? 900 : 650, at }, out);
    if (hot ? s % 2 === 0 : s % 4 === 0) this.tone({ f: hz(root + (hot && s % 8 === 6 ? 12 : 0)), t: beat * (hot ? 1.7 : 3.4), type: "sawtooth", v: 0.26, cut: hot ? 420 + (s % 8) * 60 : 240, at }, out);
    const arp = [0, 7, 12, 15, 12, 7, 19, 12][(n * 3) % 8];
    if (hot ? (n * 5) % 8 < 5 : s % 2 === 0) this.tone({ f: hz(root + 24 + (arp === 15 && chord[1] === 4 ? 16 : arp)), t: beat * 1.6, type: "square", v: hot ? 0.055 : 0.04, cut: 1300 + bar * 170, at }, out);
    if (!hot) return;
    if (s % 4 === 0) this.tone({ f: 140, to: 40, t: 0.2, v: 0.75, at }, out);
    if (s % 8 === 4) { this.hiss({ t: 0.16, v: 0.32, f: 1900, type: "bandpass", at }, out); this.tone({ f: 200, to: 130, t: 0.09, type: "triangle", v: 0.22, at }, out); }
    if (this.intensity === 2 || s % 2 === 0) this.hiss({ t: s % 4 === 2 ? 0.09 : 0.035, v: 0.1, f: 8500, type: "highpass", at }, out);
  }
}
