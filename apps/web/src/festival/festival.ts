/**
 * The festival: builds the world and directs the show.
 *
 *   ShowSource (demo synth or a live song) ──ShowState every frame──► Festival.update()
 *        director: turns build-ups, drops, bars and kicks into cues
 *        fixtures: beams, lasers, strobes, LED wall, crowd, pyro, fireworks, confetti
 *        camera:   cuts between shots, punches in on the drop
 *        post:     bloom, lens (fringe, vignette, grain)
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { buildStage, Confetti, Crowd, floorWash, Haze, Lasers, LedWall, MovingHeads, Sky, softTexture, Strobes, type Palette } from "./fixtures";
import { FlameJets, lensPass, LyricHolo, WetDeck } from "./look";
import { co2, Fireworks, gerb, Particles, pyro } from "./particles";
import { Performer, SURREAL_WORLDS, Worlds } from "./surreal";
import { Swarm } from "./swarm";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { Section, ShowState } from "./types";

export type Quality = "ultra" | "high" | "medium" | "low";
export type Shot = "auto" | "foh" | "crowd" | "pit" | "drone" | "side" | "wide";
export type Cue = "pyro" | "fireworks" | "confetti" | "lasers" | "blackout" | "co2" | "drop";

export const WORLDS: Record<string, [string, string, string]> = {
  "Main Stage": ["#7a4dff", "#ff3d9a", "#ffb347"],
  "Neon Rave": ["#00e5ff", "#39ff88", "#e8ff3d"],
  Inferno: ["#ff3d1f", "#ff9d00", "#ffe066"],
  "Ice Palace": ["#3d7bff", "#9fe8ff", "#ffffff"],
  Sunset: ["#ff5e62", "#ff9966", "#ffd86b"],
};

// wet: reflection texture width for the glossy stage floor (0 = matte floor)
// swarm: side of the GPU particle texture (side² motes of light; 0 = off)
const TIERS: Record<Quality, { crowd: number; heads: number; particles: number; confetti: number; bloom: boolean; dpr: number; haze: number; wet: number; lens: boolean; swarm: number }> = {
  ultra: { crowd: 5000, heads: 28, particles: 16000, confetti: 2000, bloom: true, dpr: 2, haze: 14, wet: 1024, lens: true, swarm: 256 },
  high: { crowd: 3200, heads: 22, particles: 12000, confetti: 1400, bloom: true, dpr: 1.5, haze: 10, wet: 768, lens: true, swarm: 160 },
  medium: { crowd: 1800, heads: 16, particles: 8000, confetti: 900, bloom: true, dpr: 1, haze: 8, wet: 512, lens: true, swarm: 96 },
  low: { crowd: 700, heads: 10, particles: 4000, confetti: 500, bloom: false, dpr: 0.75, haze: 4, wet: 0, lens: false, swarm: 0 },
};

interface ShotDef { pos: THREE.Vector3; look: THREE.Vector3; fov: number; drift: THREE.Vector3 }
const SHOTS: Record<Exclude<Shot, "auto">, ShotDef> = {
  foh: { pos: new THREE.Vector3(0, 7, 52), look: new THREE.Vector3(0, 11, 0), fov: 50, drift: new THREE.Vector3(0, 0, -0.35) },
  crowd: { pos: new THREE.Vector3(3, 2.3, 26), look: new THREE.Vector3(0, 12, 0), fov: 62, drift: new THREE.Vector3(-0.12, 0, -0.18) },
  // in the pit: eye height among the crowd, heads and hands framing the stage
  pit: { pos: new THREE.Vector3(1.5, 1.75, 21), look: new THREE.Vector3(0, 9.5, 0), fov: 72, drift: new THREE.Vector3(-0.05, 0, -0.1) },
  drone: { pos: new THREE.Vector3(0, 30, 70), look: new THREE.Vector3(0, 6, 10), fov: 48, drift: new THREE.Vector3(0, 0, 0) },
  side: { pos: new THREE.Vector3(34, 10, 18), look: new THREE.Vector3(-6, 9, 4), fov: 55, drift: new THREE.Vector3(-0.1, 0.04, 0.2) },
  wide: { pos: new THREE.Vector3(-10, 16, 95), look: new THREE.Vector3(0, 12, 0), fov: 42, drift: new THREE.Vector3(0.25, 0, 0) },
};
const AUTO_ORDER: Exclude<Shot, "auto">[] = ["foh", "pit", "drone", "side", "crowd", "wide", "pit"];
/** Behind the app the camera stays back and calm, so the UI on top never feels seasick. */
const AMBIENT_ORDER: Exclude<Shot, "auto">[] = ["foh", "wide", "drone", "foh"];

export interface FestivalOptions { quality?: Quality; world?: string; photosafe?: boolean; ambient?: boolean }

export class Festival {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private pal: Palette = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color() };
  private palTarget: Palette = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color() };
  private hasArt = false;
  private artTex: THREE.Texture | null = null;
  private artToken = 0;
  /** Behind the app: calm camera, no shake, slower cuts, lower resolution. */
  ambient = false;
  private tier: (typeof TIERS)[Quality];
  private stage!: ReturnType<typeof buildStage>;
  private led!: LedWall;
  private heads!: MovingHeads;
  private lasers!: Lasers;
  private strobes!: Strobes;
  private crowd!: Crowd;
  private confetti!: Confetti;
  private particles!: Particles;
  private fireworks!: Fireworks;
  private haze!: Haze;
  private sky!: Sky;
  private wash!: THREE.Mesh;
  private wet: WetDeck | null = null;
  private flames!: FlameJets;
  private lens: ShaderPass | null = null;
  private kickNudge = 0;
  private holo!: LyricHolo;
  private performer!: Performer;
  private swarm: Swarm | null = null;
  private worlds!: Worlds;
  private groundMat!: THREE.MeshStandardMaterial;
  private dropCount = 0;
  /** 0..1 bullet-time: the last beat before a drop freezes while the camera drifts round. */
  private bullet = 0;
  private bulletAngle = 0;
  private frozenPhase = 0;
  /** Surreal worlds + the giant performer (Settings). */
  surreal = true;
  /** 0..1 flash of attention on an ad-lib: beams snap to centre stage, LED stutters. */
  private accent = 0;
  private lastAccent = -9;
  /** Show the lyric hologram (Full view only; never behind the app). */
  lyrics = true;
  private look = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private tex = softTexture();
  photosafe: boolean;
  shot: Shot = "auto";

  // director state
  private master = 1; // overall light level (blackouts)
  private masterTarget = 1;
  private laserLevel = 0;
  private laserForce = 0;
  private strobe = 0;
  private flashes: number[] = [];
  private gerbTime = 0;
  private pattern = 0;
  private colorStep = 0;
  private shotIndex = 0;
  private shotStart = 0;
  private current: ShotDef = SHOTS.foh;
  private punch = 0;
  private shake = 0;
  private time = 0;
  private lastSection: Section | null = null;
  private slowFrames = 0;
  private progress = 0;
  /** 0..1 build-up tension before a known drop: camera creeps in, haze thickens, strobes speed up. */
  private tension = 0;
  private lastHalf = -1;
  private dpr = 1;
  /** Text describing the last thing the director did, for the lab HUD. */
  lastCue = "";

  constructor(private canvas: HTMLCanvasElement, opts: FestivalOptions = {}) {
    this.photosafe = opts.photosafe ?? true;
    this.ambient = opts.ambient ?? false;
    this.tier = TIERS[opts.quality ?? "high"];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.dpr = this.targetDpr();
    this.renderer.setPixelRatio(this.dpr);
    this.scene.fog = new THREE.FogExp2(0x05040a, 0.0065);
    this.setWorld(opts.world ?? "Main Stage");
    this.pal.a.copy(this.palTarget.a); this.pal.b.copy(this.palTarget.b); this.pal.c.copy(this.palTarget.c);
    this.build();
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.45, 0.5);
    this.bloom.enabled = this.tier.bloom;
    this.composer.addPass(this.bloom);
    if (this.tier.lens) {
      this.lens = lensPass();
      this.composer.addPass(this.lens);
    }
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  private build(): void {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x5a4a90, 0x050408, 0.6));
    const back = new THREE.DirectionalLight(0xffffff, 0.8);
    back.position.set(0, 20, -30); // rim light from the stage onto the crowd's backs
    s.add(back);
    this.sky = new Sky(this.pal);
    s.add(this.sky.mesh, this.sky.stars);
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x07060b, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    s.add(ground);
    this.wash = floorWash(this.tex);
    s.add(this.wash);
    this.stage = buildStage();
    s.add(this.stage.group);
    if (this.tier.wet) {
      this.wet = new WetDeck(this.stage, this.tier.wet);
      s.add(this.wet.mesh);
    }
    this.flames = new FlameJets(this.stage);
    s.add(this.flames.group);
    this.holo = new LyricHolo(this.stage);
    s.add(this.holo.mesh);
    this.performer = new Performer();
    s.add(this.performer.root);
    this.worlds = new Worlds();
    s.add(this.worlds.group);
    if (this.tier.swarm && this.renderer.capabilities.isWebGL2) {
      this.swarm = new Swarm(this.renderer, this.tier.swarm);
      s.add(this.swarm.points);
    }
    this.led = new LedWall(this.stage, this.pal);
    s.add(this.led.mesh, ...this.led.side);
    this.heads = new MovingHeads(this.tier.heads, this.stage);
    s.add(this.heads.group);
    this.lasers = new Lasers(14, this.stage.trussY - 4);
    s.add(this.lasers.group);
    this.strobes = new Strobes(this.stage);
    s.add(this.strobes.group);
    this.crowd = new Crowd(this.tier.crowd);
    s.add(this.crowd.bodies, this.crowd.arms, this.crowd.lights);
    this.confetti = new Confetti(this.tier.confetti);
    s.add(this.confetti.mesh);
    this.particles = new Particles(this.tier.particles);
    s.add(this.particles.points);
    this.fireworks = new Fireworks(this.particles);
    this.haze = new Haze(this.tex, this.tier.haze);
    s.add(this.haze.group);
  }

  setWorld(name: string): void {
    const w = WORLDS[name] ?? WORLDS["Main Stage"];
    this.palTarget.a.set(w[0]);
    this.palTarget.b.set(w[1]);
    this.palTarget.c.set(w[2]);
  }

  /**
   * Light the show in the album's colours (CSS colours from tint.ts: main, accent, deep).
   * Stage light must glow, so dark or grey cover colours are pushed bright and saturated.
   */
  setColors(css: string[]): void {
    const parse = (v: string) => {
      const n = v.match(/[\d.]+/g)?.map(Number);
      return n && n.length >= 3 && !v.startsWith("#") ? new THREE.Color(n[0] / 255, n[1] / 255, n[2] / 255) : new THREE.Color(v || "#7a4dff");
    };
    const glow = (c: THREE.Color, l: number, minSat: number) => {
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      return c.setHSL(hsl.h, Math.max(minSat, hsl.s), l);
    };
    const [a, b, d] = [parse(css[0]), parse(css[1] ?? css[0]), parse(css[2] ?? css[0])];
    this.palTarget.a.copy(glow(a, 0.55, 0.65));
    this.palTarget.b.copy(glow(b, 0.6, 0.7));
    // third colour: a warm white-ish highlight derived from the deep tone
    this.palTarget.c.copy(glow(d, 0.6, 0.6)).lerp(new THREE.Color(1, 0.9, 0.8), 0.12);
  }

  /** Show the album cover on the LED wall (null = none). */
  setArt(url: string | null): void {
    const token = ++this.artToken;
    if (!url) { this.hasArt = false; return; }
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(url, (tex) => {
      if (token !== this.artToken) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      this.artTex?.dispose();
      this.artTex = tex;
      this.led.mat.uniforms.uArt.value = tex;
      this.hasArt = true;
    }, undefined, () => { if (token === this.artToken) this.hasArt = false; });
  }

  setAmbient(on: boolean): void {
    if (on === this.ambient) return;
    this.ambient = on;
    this.dpr = this.targetDpr();
    this.renderer.setPixelRatio(this.dpr);
    this.resize();
  }

  private targetDpr(): number {
    const full = Math.min(devicePixelRatio, this.tier.dpr);
    return this.ambient ? Math.min(full, 0.85) : full;
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.dpr);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.particles.setViewport(h * this.dpr);
    this.swarm?.setViewport(h * this.dpr);
  }

  /** Fire an effect by hand (FX pads), or from the director. */
  cue(c: Cue): void {
    const { width, deckY, lipZ } = this.stage;
    const pal = [this.pal.a, this.pal.b, this.pal.c];
    switch (c) {
      case "pyro":
        for (const x of [-0.42, -0.25, -0.08, 0.08, 0.25, 0.42]) pyro(this.particles, x * width, deckY, lipZ, 0.6);
        this.flames.fire();
        this.lastCue = "🔥 Pyro row";
        break;
      case "co2":
        for (const x of [-0.35, -0.15, 0.15, 0.35]) co2(this.particles, x * width, deckY, lipZ - 1);
        this.lastCue = "💨 CO₂ jets";
        break;
      case "fireworks":
        for (let i = 0; i < 4; i++) this.fireworks.launch((Math.random() - 0.5) * 90, -25 - Math.random() * 30, pal[i % 3].clone().lerp(new THREE.Color(1, 1, 1), 0.15));
        this.lastCue = "🎆 Fireworks";
        break;
      case "confetti":
        for (const sx of [-1, 0, 1]) this.confetti.burst(Math.floor(this.confetti.capacity / 4), sx * width * 0.4, deckY + 1, lipZ, pal);
        this.lastCue = "🎊 Confetti cannons";
        break;
      case "lasers":
        this.laserForce = 4;
        this.lastCue = "⟋ Lasers";
        break;
      case "blackout":
        this.master = 0;
        this.lastCue = "⬛ Blackout";
        break;
      case "drop":
        this.drop();
        break;
    }
  }

  private drop(): void {
    this.master = 1.25;
    this.bullet = 0;
    this.dropCount++;
    this.swarm?.explode();
    // every drop opens a portal to the next surreal world
    if (this.surreal) { this.worlds.go(SURREAL_WORLDS[(this.dropCount - 1) % SURREAL_WORLDS.length]); this.worlds.nova(); }
    this.cue("pyro");
    this.cue("confetti");
    this.cue("fireworks");
    this.cue("fireworks");
    this.gerbTime = 2.5;
    this.punch = 1;
    this.lastCue = "💥 DROP: pyro, confetti, fireworks, lasers";
  }

  private canFlash(now: number): boolean {
    this.flashes = this.flashes.filter((t) => now - t < 1);
    if (this.photosafe && this.flashes.length >= 3) return false; // WCAG 2.3.1: at most 3 flashes a second
    this.flashes.push(now);
    return true;
  }

  // ------------------------------------------------------------------ director

  private direct(s: ShowState): void {
    const sec = s.section;
    const progress = s.sectionBars ? Math.min(1, (s.sectionBar + s.barPhase) / s.sectionBars) : 0;
    if (s.sectionStart || sec !== this.lastSection) {
      if (sec === "drop") this.drop();
      if (sec !== "drop") this.worlds.go("festival"); // back home when the drop is over
      if (sec === "break") this.lastCue = "🌙 Breakdown: lights down, phone lights up";
      if (sec === "build") this.lastCue = s.scripted && s.toDrop !== null ? `📈 Build-up: drop in ${Math.ceil(s.toDrop)} bars` : "📈 Build-up: beams tighten, hands go up";
      if (sec === "chorus") this.lastCue = "🙌 Chorus: lasers up, hands up";
      this.cutShot(s, sec === "drop");
      this.lastSection = sec;
    }
    // Blackout for the last two beats before a drop, CO2 on the very last beat.
    const lastBar = sec === "build" && s.sectionBar === s.sectionBars - 1;
    this.masterTarget = sec === "break" ? 0.55 : sec === "intro" || sec === "outro" ? 0.6 : sec === "verse" ? 0.8 : 1;
    if (lastBar && s.beat % 4 >= 2) this.masterTarget = 0.04;
    if (lastBar && s.onBeat && s.beat % 4 === 3) {
      this.cue("co2");
      // bullet-time on the very last beat: freeze, drift round, then the drop hits
      if (s.scripted && !this.ambient && this.surreal) { this.bullet = 1; this.frozenPhase = s.beatPhase; this.lastCue = "⏱️ Bullet-time"; }
    }
    // Every bar: new colour step; every 4 bars in the drop: new beam pattern + pyro + fireworks.
    if (s.onBar) {
      this.colorStep++;
      if (sec === "chorus" && s.sectionBar % 4 === 0) this.pattern = (this.pattern + 1) % 4;
      if (sec === "chorus" && s.sectionBar % 8 === 4) this.cue("fireworks");
      if (sec === "drop") {
        if (s.sectionBar % 4 === 0) this.pattern = (this.pattern + 1) % 4;
        if (s.sectionBar % 4 === 0 && s.sectionBar > 0) this.cue("pyro");
        if (s.sectionBar % 2 === 1) this.cue("fireworks");
        if (s.sectionBar === 8) this.cue("confetti");
        if (s.sectionBar === s.sectionBars - 1) { this.cue("fireworks"); this.cue("fireworks"); this.lastCue = "🎆 Finale volley"; }
      }
      const every = this.ambient ? 16 : sec === "drop" || sec === "chorus" ? 4 : 8;
      if (s.sectionBar % every === 0 && s.sectionBar > 0 && !s.sectionStart) this.cutShot(s, false);
    }
    // Strobes on the kick in the drop; a fast roll in the last bar of the build (limited in photosafe).
    if (sec === "drop" && s.onBeat && this.canFlash(this.time)) this.strobe = 1;
    if (lastBar && s.beat % 4 < 2 && s.kick > 0.95 && this.canFlash(this.time)) this.strobe = 0.8;
    // Known drop ahead (show script): the roll speeds up — beats 4 bars out, eighths in the last 2 bars.
    const toDrop = sec === "build" && s.scripted ? s.toDrop : null;
    this.tension += ((toDrop !== null ? Math.max(0, 1 - toDrop / 16) : 0) - this.tension) * (1 - Math.exp(-s.dt / 0.4));
    if (toDrop !== null && toDrop > 1) {
      const half = Math.floor((s.beat + s.beatPhase) * 2);
      const eighth = half !== this.lastHalf;
      this.lastHalf = half;
      if (toDrop <= 4 && s.onBeat && this.canFlash(this.time)) this.strobe = 0.5;
      else if (toDrop <= 2 && eighth && this.canFlash(this.time)) this.strobe = 0.45;
    }
    // Lasers: in the drop, and creeping in during the second half of a build.
    const laserTarget = sec === "drop" ? 1 : sec === "chorus" ? 0.55 : sec === "build" ? Math.max(0, progress - 0.5) * 1.2 : 0;
    this.laserLevel += (Math.max(laserTarget, this.laserForce > 0 ? 1 : 0) - this.laserLevel) * (1 - Math.exp(-s.dt / 0.15));
    // Crowd
    // The crowd: hands climb through the build, everyone gets down for the last bar, then jumps on the drop.
    this.crowd.handsUp = sec === "drop" ? 0.85 : sec === "chorus" ? 0.55 : sec === "build" ? (lastBar ? 0 : progress * 0.75) : sec === "break" ? 0.12 : sec === "verse" ? 0.15 : 0.05;
    // Ad-libs: a one-shot answer from the rig (at most one every 1.2 s)
    if (s.accent && this.time - this.lastAccent > 1.2) {
      this.performer.accent();
      this.lastAccent = this.time;
      this.accent = 1;
      if (sec === "drop" || sec === "chorus") this.flames.fire(0.55, [2, 3]);
      else if (this.canFlash(this.time)) this.strobe = Math.max(this.strobe, 0.35);
      this.lastCue = "🗣️ Ad-lib hit";
    }
    this.crowd.crouch += ((lastBar ? 1 : 0) - this.crowd.crouch) * (1 - Math.exp(-s.dt / (lastBar ? 0.5 : 0.08)));
    if (s.onBeat && s.kick > 0.5) this.kickNudge = Math.min(1, s.kick);
    this.crowd.lightsOn += ((sec === "break" ? 1 : 0) - this.crowd.lightsOn) * (1 - Math.exp(-s.dt / 1.2));
    this.progress = progress;
  }

  private cutShot(s: ShowState, punch: boolean): void {
    if (this.shot !== "auto") return;
    const order = this.ambient ? AMBIENT_ORDER : AUTO_ORDER;
    this.shotIndex = (this.shotIndex + 1) % order.length;
    if (s.section === "drop" && punch) this.shotIndex = 0; // the drop lands on the front-of-house shot
    this.current = SHOTS[order[this.shotIndex]];
    this.shotStart = this.time;
  }

  setShot(shot: Shot): void {
    this.shot = shot;
    this.current = SHOTS[shot === "auto" ? AUTO_ORDER[this.shotIndex] : shot];
    this.shotStart = this.time;
  }

  // ------------------------------------------------------------------ frame

  update(s: ShowState): void {
    const dt = Math.min(0.1, s.dt);
    this.time += dt;
    const t = this.time;
    this.direct(s);
    this.laserForce = Math.max(0, this.laserForce - dt);
    this.master += (this.masterTarget - this.master) * (1 - Math.exp(-dt / (this.masterTarget < this.master ? 0.05 : 0.35)));
    this.strobe *= Math.pow(0.5, dt / 0.04);
    const e = s.energy, k = s.kick, M = Math.max(0, this.master);
    const sec = s.section;
    const progress = this.progress;
    const fade = 1 - Math.exp(-dt / 1.2);
    this.pal.a.lerp(this.palTarget.a, fade);
    this.pal.b.lerp(this.palTarget.b, fade);
    this.pal.c.lerp(this.palTarget.c, fade);
    const pal = [this.pal.a, this.pal.b, this.pal.c];

    // LED wall
    const u = this.led.mat.uniforms;
    u.uTime.value = t;
    u.uEnergy.value = e;
    u.uKick.value = k;
    this.accent *= Math.pow(0.5, dt / 0.15);
    // the screen rides the voice a little, and stutters on ad-libs
    u.uBright.value = M * (0.9 + s.vocal * 0.2) * (1 + this.accent * 0.5 * (Math.sin(t * 60) > 0 ? 1 : -0.4));
    u.uBar.value = s.sectionBar;
    const art = this.hasArt ? 4 : 2;
    u.uMode.value = sec === "build" && progress > 0.5 ? 3 : sec === "drop" ? [0, 1, art, 2][this.pattern] : art;

    // Moving heads
    const n = this.heads.heads.length;
    for (const h of this.heads.heads) {
      const i = h.i, side = h.side, f = i / Math.max(1, n - 1);
      let pan = 0, tilt = 1.0, inten = 0.45;
      if (sec === "drop") {
        switch (this.pattern) {
          case 0: pan = Math.sin(t * 2.4 + i * 0.5) * 0.7; tilt = 1.5 + Math.sin(s.beatPhase * Math.PI * 2) * 0.35; break; // swing on the beat
          case 1: pan = side * (0.3 + 0.5 * Math.abs(Math.sin(t * 1.3))); tilt = 2.2; break; // fan into the sky
          case 2: pan = Math.sin(t * 3 + f * 6) * 0.5; tilt = 1.15 + Math.cos(t * 3 + f * 6) * 0.25; break; // ballyhoo over the crowd
          default: pan = (f - 0.5) * 1.6; tilt = 1.1 + Math.sin(t * 4 + i) * 0.4; break; // crowd sweep
        }
        inten = 0.6 + 0.6 * k;
        if (this.pattern === 3) inten *= (Math.floor(s.beat) % n === i % n || (s.beat + i) % 4 === 0) ? 1.6 : 0.4; // chase
      } else if (sec === "build") {
        pan = (f - 0.5) * 1.4 * (1 - progress) + Math.sin(t + i) * 0.1 * (1 - progress);
        tilt = 1.25 + progress * 1.4; // beams climb toward the sky and converge
        inten = 0.3 + progress * 0.7;
      } else if (sec === "break") {
        pan = Math.sin(t * 0.25 + i) * 0.4; tilt = 2.0 + Math.sin(t * 0.3 + i) * 0.2; inten = 0.25;
      } else {
        pan = Math.sin(t * 0.4 + i * 0.7) * 0.5; tilt = 1.4; inten = 0.3;
      }
      // ad-lib: every beam snaps toward the centre of the stage for a moment
      pan *= 1 - this.accent * 0.85;
      tilt += (1.15 - tilt) * this.accent * 0.8;
      inten += this.accent * 0.5;
      h.yoke.rotation.order = "YXZ";
      h.yoke.rotation.set(-tilt, pan, 0);
      const col = pal[(i + this.colorStep) % 3];
      (h.mat.uniforms.uColor.value as THREE.Color).copy(col);
      h.mat.uniforms.uIntensity.value = inten * Math.min(1.2, M) * 0.95;
      h.mat.uniforms.uTime.value = t;
      h.lensMat.color.copy(col).multiplyScalar(0.35 + Math.min(1, inten * M) * 0.75);
    }

    // Lasers
    const L = this.laserLevel * M;
    // treble makes the lasers shimmer
    this.lasers.mat.opacity = Math.min(1, L * (sec === "drop" ? 0.6 + 0.3 * k : 0.55) * (0.85 + 0.3 * s.treble * (0.5 + 0.5 * Math.sin(t * 40))));
    this.lasers.mat.color.copy(this.colorStep % 2 ? this.pal.c : new THREE.Color(0x39ff88));
    const ln = this.lasers.beams.length;
    this.lasers.beams.forEach((b, i) => {
      const spread = sec === "drop" ? 1.4 : 0.6;
      b.rotation.order = "YXZ";
      b.rotation.y = (i / (ln - 1) - 0.5) * spread + Math.sin(t * 0.9) * 0.4;
      b.rotation.x = -0.08 + Math.sin(t * 2.2 + (sec === "drop" ? i * 0.3 : 0)) * 0.12;
      b.visible = L > 0.01;
    });

    // Strobes, floor wash, haze, sky
    this.strobes.mat.opacity = this.strobe;
    const wm = this.wash.material as THREE.MeshBasicMaterial;
    wm.color.copy(pal[this.colorStep % 3]);
    wm.opacity = (0.1 + e * 0.15 + k * 0.15 * (sec === "drop" ? 1 : 0.3)) * Math.min(1, M);
    this.haze.mat.color.copy(pal[(this.colorStep + 1) % 3]);
    this.haze.mat.opacity = (0.014 + e * 0.012 + this.strobe * 0.025 + this.tension * 0.025) * Math.max(0.3, Math.min(1, M));
    this.haze.update(t);
    this.sky.mat.uniforms.uGlow.value = e * M + (sec === "drop" ? 0.4 : 0);

    // Pyro sparkler fountains along the lip right after a drop
    if (this.gerbTime > 0) {
      this.gerbTime -= dt;
      for (const x of [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45]) gerb(this.particles, x * this.stage.width, this.stage.deckY, this.stage.lipZ + 0.5);
    }

    // Wet stage: glossier under the drop, flames light it up too
    this.wet?.update(t, (0.45 + e * 0.25 + (sec === "drop" ? 0.15 : 0)) * Math.min(1.1, M + this.flames.heat * 0.5));
    this.flames.update(t, dt);
    this.holo.update(t, dt, s.lyric, this.pal.c, this.lyrics && !this.ambient && M > 0.2);

    // Surreal layer: the giant performer is there for drops and choruses; worlds blend in and out
    const perf = this.surreal && (sec === "drop" || sec === "chorus" || (sec === "build" && progress > 0.6)) ? 1 : 0;
    this.performer.update(t, dt, { want: perf, beatPhase: s.beatPhase, kick: k, energy: e, vocal: s.vocal, hands: this.crowd.handsUp, color: this.pal.c });
    this.worlds.update(t, dt, { scene: this.scene, sky: this.sky.mat, ground: this.groundMat, camera: this.camera, particles: this.particles, color: this.pal.c, kick: k, energy: e });
    this.sky.updateStars(t, e, k, this.worlds.current === "orbit" ? this.worlds.mix : 0, this.dpr);

    // GPU swarm: drifting motes; a vortex above the stage through the build; burst on the drop
    this.swarm?.update(t, dt * (1 - this.bullet * 0.95), {
      vortex: sec === "build" ? Math.max(progress * progress, this.tension) : 0,
      energy: e, a: this.pal.a, b: this.pal.b,
      alpha: (0.3 + e * 0.45 + (sec === "build" ? progress * 0.3 : 0)) * Math.min(1, M + 0.2) * (this.ambient ? 0.55 : 1),
    });

    // Crowd, particles, confetti (slowed to a crawl in bullet-time)
    const slow = 1 - this.bullet * 0.92;
    const fdt = dt * slow;
    this.crowd.update(t, this.bullet > 0.5 ? this.frozenPhase : s.beatPhase, e, k * slow, sec === "drop" ? 1 : 0);
    this.fireworks.update(fdt);
    this.particles.update(fdt);
    this.confetti.update(fdt, t);

    // Camera: slow dolly within a shot, punch-in on the drop, shake on kicks
    const sh = this.current;
    const since = t - this.shotStart;
    this.camera.position.copy(sh.pos).addScaledVector(sh.drift, Math.min(since, 30) * (this.ambient ? 0.8 : 2));
    if (sh === SHOTS.drone) {
      const a = since * 0.06;
      this.camera.position.set(Math.sin(a) * 70, 30, Math.cos(a) * 70);
    }
    this.punch *= Math.pow(0.5, dt / 0.6);
    this.shake = sec === "drop" && !this.ambient ? k * 0.12 : 0;
    this.camera.position.x += (Math.random() - 0.5) * this.shake;
    this.camera.position.y += (Math.random() - 0.5) * this.shake;
    this.camera.fov = sh.fov - this.punch * (this.ambient ? 3 : 10) - this.tension * (this.ambient ? 3 : 9);
    // On the beat, gently: lean in a little on each kick and ease back. In the pit, your head bobs with the crowd.
    this.kickNudge *= Math.pow(0.5, dt / 0.12);
    this.look.copy(sh.look);
    this.fwd.subVectors(this.look, this.camera.position).normalize();
    const nudge = (this.ambient ? 0.08 : sec === "drop" ? 0.5 : 0.25) * this.kickNudge;
    this.camera.position.addScaledVector(this.fwd, nudge);
    if (sh === SHOTS.pit) {
      const bob = Math.pow(Math.max(0, Math.sin(s.beatPhase * Math.PI)), 2) * (0.04 + e * 0.1) * (sec === "drop" ? 2 : 1);
      this.camera.position.y += bob - this.crowd.crouch * 0.6;
    }
    // bullet-time: orbit around the stage while everything hangs in the air
    if (this.bullet > 0.01) {
      this.bulletAngle += dt * 0.5 * this.bullet;
      const off = this.camera.position.clone().sub(this.look);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.bulletAngle);
      this.camera.position.copy(this.look).add(off);
    } else this.bulletAngle = 0;
    if (this.bullet > 0 && sec !== "build") this.bullet = 0;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);

    // keep colour in the drop: bloom glows, it does not white out
    this.bloom.strength = 0.45 + e * 0.2 + (sec === "drop" ? k * 0.15 : 0) + this.strobe * 0.15;
    if (this.lens) {
      const lu = this.lens.uniforms;
      lu.uTime.value = t;
      lu.uAberr.value = this.ambient ? 0 : (sec === "drop" ? 0.012 + k * 0.03 : 0.006) + this.punch * 0.04;
      lu.uVignette.value = this.ambient ? 0.5 : 0.85 + this.tension * 0.3;
      lu.uGrain.value = this.ambient ? 0.015 : 0.03;
      lu.uFlash.value = this.punch > 0.9 ? (this.punch - 0.9) * 2 : 0;
      lu.uWarm.value = this.flames.heat * 0.12 * M;
    }
    this.composer.render(dt);
    this.adapt(dt);
  }

  /** Dynamic resolution: drop the pixel ratio when frames are slow, so it stays smooth. */
  private adapt(dt: number): void {
    this.slowFrames = dt > 1 / 40 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 90 && this.dpr > 0.6) {
      this.dpr = Math.max(0.6, this.dpr * 0.85);
      this.renderer.setPixelRatio(this.dpr);
      this.resize();
      this.slowFrames = 0;
    }
  }

  get pixelRatio(): number { return this.dpr; }

  dispose(): void {
    this.particles.dispose();
    this.wet?.dispose();
    this.holo.dispose();
    this.worlds.dispose();
    this.swarm?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
    });
  }
}
