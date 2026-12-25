/**
 * The festival: builds the world and directs the show.
 *
 *   Three ways to be there: in the pit (you move), carried (hands-free), or watching (cameras).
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
import { TheBand } from "./band";
import { Body, carryPoint, NO_INPUT, PIT } from "./body";
import { Crowd } from "./crowd";
import { buildStage, type StageBuild, Confetti, floorWash, Haze, Lasers, LedWall, MovingHeads, Sky, softTexture, Strobes, type Palette } from "./fixtures";
import { FlameJets, lensPass, WetDeck } from "./look";
import { co2, Fireworks, gerb, Particles, pyro } from "./particles";
import { type DropKind, pickDrop } from "./setlist";
import { Performer, SURREAL_WORLDS, Worlds } from "./surreal";
import { Swarm } from "./swarm";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { Section, ShowState } from "./types";

export type Quality = "ultra" | "high" | "medium" | "low";
/** pit: you walk, jump and push. carry: the crowd takes you round. watch: the director's cameras. */
export type Ride = "pit" | "carry" | "watch";
/** Things you should feel as well as see: phones buzz on these. */
export type Feel = "land" | "hit" | "drop" | "slam" | "fall";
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
  ultra: { crowd: 7000, heads: 28, particles: 16000, confetti: 2000, bloom: true, dpr: 2, haze: 14, wet: 1024, lens: true, swarm: 256 },
  high: { crowd: 4400, heads: 22, particles: 12000, confetti: 1400, bloom: true, dpr: 1.5, haze: 10, wet: 768, lens: true, swarm: 160 },
  medium: { crowd: 2600, heads: 16, particles: 8000, confetti: 900, bloom: true, dpr: 1, haze: 8, wet: 512, lens: true, swarm: 96 },
  low: { crowd: 1000, heads: 10, particles: 4000, confetti: 500, bloom: false, dpr: 0.75, haze: 4, wet: 0, lens: false, swarm: 0 },
};

const UP = new THREE.Vector3(0, 1, 0);

interface ShotDef { pos: THREE.Vector3; look: THREE.Vector3; fov: number; drift: THREE.Vector3 }
const SHOTS: Record<Exclude<Shot, "auto">, ShotDef> = {
  foh: { pos: new THREE.Vector3(5, 8.5, 64), look: new THREE.Vector3(0, 13, 0), fov: 50, drift: new THREE.Vector3(0, 0, -0.35) },
  crowd: { pos: new THREE.Vector3(14, 2.4, 31), look: new THREE.Vector3(0, 11, 0), fov: 62, drift: new THREE.Vector3(-0.06, 0, -0.12) },
  // in the pit: eye height among the crowd, heads and hands framing the stage
  pit: { pos: new THREE.Vector3(PIT.x, 1.75, 24), look: new THREE.Vector3(0, 9.5, 0), fov: 72, drift: new THREE.Vector3(0.02, 0, -0.08) },
  drone: { pos: new THREE.Vector3(0, 30, 70), look: new THREE.Vector3(0, 9, 14), fov: 48, drift: new THREE.Vector3(0, 0, 0) },
  side: { pos: new THREE.Vector3(34, 10, 18), look: new THREE.Vector3(-6, 9, 4), fov: 55, drift: new THREE.Vector3(-0.1, 0.04, 0.2) },
  wide: { pos: new THREE.Vector3(-10, 16, 95), look: new THREE.Vector3(0, 12, 0), fov: 42, drift: new THREE.Vector3(0.25, 0, 0) },
};
const AUTO_ORDER: Exclude<Shot, "auto">[] = ["foh", "pit", "drone", "side", "crowd", "wide", "pit"];
/** Behind the app the camera stays back and calm, so the UI on top never feels seasick. */
const AMBIENT_ORDER: Exclude<Shot, "auto">[] = ["foh", "wide", "drone", "foh"];

export interface FestivalOptions { quality?: Quality; world?: string; photosafe?: boolean; ambient?: boolean; ride?: Ride; gentle?: boolean }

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
  private stage!: StageBuild;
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
  private band!: TheBand;
  // --- you
  readonly you = new Body();
  ride: Ride = "watch";
  /** Reduced motion: no shake, no roll, nobody throws you. */
  gentle = false;
  /** Times this drop has been run back: every one hits harder. */
  level = 0;
  /** Set from outside: vibrate the phone, count the streak. */
  onFeel: ((f: Feel) => void) | null = null;
  readonly keys = { ...NO_INPUT };
  private sinceLook = 99;
  private carried = 0.06;
  private toss = 0;
  private tossV = 0;
  private suck = -1; // seconds into being pulled up through the Band
  private riding = 0; // eases the camera between being you and watching
  private camFrom = new THREE.Vector3(0, 15, 74); // with no shot to come from, arrive over the heads at the back
  private camQ = new THREE.Quaternion();
  // --- the drop
  private songSeed = 1;
  private drops = 0;
  private lastDrop: DropKind | null = null;
  private flood = 0;
  private floodFor = 0;
  private darkFor = 0;
  private worldIndex = 0;
  private performer!: Performer;
  private swarm: Swarm | null = null;
  private worlds!: Worlds;
  private groundMat!: THREE.MeshStandardMaterial;
  /** 0..1 bullet-time: the last beat before a drop freezes while the camera drifts round. */
  private bullet = 0;
  private bulletAngle = 0;
  private frozenPhase = 0;
  /** Surreal worlds + the giant performer (Settings). */
  surreal = true;
  /** 0..1 flash of attention on an ad-lib: beams snap to centre stage, LED stutters. */
  private accent = 0;
  private lastAccent = -9;
  /** Words round the Band (Full view only; never behind the app). */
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
    this.ride = opts.ride ?? "watch";
    this.gentle = opts.gentle ?? false;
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
    this.stage = buildStage(this.pal);
    s.add(this.stage.group);
    if (this.tier.wet) {
      this.wet = new WetDeck(this.stage, this.tier.wet);
      s.add(this.wet.mesh);
    }
    this.flames = new FlameJets(this.stage);
    s.add(this.flames.group);
    this.band = new TheBand(this.pal);
    s.add(this.band.group);
    if (typeof document !== "undefined") void document.fonts?.load('900 100px "Anybody"').then(() => this.band.refresh()).catch(() => {});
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
    this.crowd = new Crowd(this.tier.crowd, this.pal, s.fog as THREE.FogExp2);
    s.add(this.crowd.group);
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

  /** A new song: its own running order, and nothing has been run back yet. */
  newSong(seed: number): void { this.songSeed = seed; this.drops = 0; this.level = 0; }

  /** How hard this one hits, 0..1. The first drop leaves room for the ones after it. */
  private get rage(): number { return Math.min(1, 0.4 + this.level * 0.2 + (this.drops - 1) * 0.08); }

  private drop(s?: ShowState): void {
    const bar = 240 / (s?.bpm || 126);
    const kind = pickDrop(this.songSeed, this.drops + this.level * 3, this.lastDrop, this.surreal);
    this.lastDrop = kind;
    this.drops++;
    this.bullet = 0;
    this.master = 1.25;
    this.punch = 1;
    this.swarm?.explode();
    this.onFeel?.("drop");
    switch (kind) {
      case "wall":
        this.wall();
        this.cue("confetti");
        this.lastCue = "Drop: wall of fire";
        break;
      case "slam":
        this.band.slam(bar * 6);
        this.cue("co2");
        this.lastCue = "Drop: the Band comes down";
        break;
      case "swallow":
        this.band.swallow(bar * 1.5);
        this.worlds.go(SURREAL_WORLDS[(this.songSeed + this.worldIndex++) % SURREAL_WORLDS.length]);
        this.worlds.nova();
        if (!this.gentle && !this.ambient) this.suck = 0;
        this.lastCue = `Drop: through the Band to ${this.worlds.current}`;
        break;
      case "blackout":
        this.master = 0;
        this.darkFor = bar / 4;
        this.punch = 0;
        this.lastCue = "Drop: lights out";
        break;
      case "flood":
        this.floodFor = bar * 8;
        this.cue("co2");
        this.lastCue = "Drop: everyone a silhouette";
        break;
    }
    // Run back enough times, every drop also brings the fire.
    if (this.level >= 2 && kind !== "wall" && kind !== "blackout") this.cue("pyro");
    if (!this.ambient && this.ride === "carry" && !this.gentle && kind !== "swallow") this.tossV = 6 + this.rage * 3.5;
  }

  private wall(): void {
    this.cue("pyro");
    this.cue("fireworks");
    this.cue("fireworks");
    for (const z of [16, 24, 32, 40]) for (const x of [-3.2, 3.2]) pyro(this.particles, x, 1.5, z, 0.25 + this.rage * 0.35);
    this.gerbTime = 2.5;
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
      if (sec === "drop") this.drop(s);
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
      if (s.scripted && !this.ambient && !this.gentle && this.surreal) { this.bullet = 1; this.frozenPhase = s.beatPhase; this.lastCue = "⏱️ Bullet-time"; }
    }
    // Every bar: new colour step; every 4 bars in the drop: new beam pattern + pyro + fireworks.
    if (s.onBar) {
      this.colorStep++;
      if (sec === "chorus" && s.sectionBar % 4 === 0) this.pattern = (this.pattern + 1) % 4;
      if (sec === "chorus" && s.sectionBar % 8 === 4) this.cue("fireworks");
      if (sec === "drop") {
        if (s.sectionBar % 4 === 0) this.pattern = (this.pattern + 1) % 4;
        // each kind of drop keeps its own character for its first half
        const fire = this.lastDrop === "wall" || s.sectionBar >= 8;
        if (fire && s.sectionBar % 4 === 0 && s.sectionBar > 0) this.cue("pyro");
        if (fire && s.sectionBar % 4 === 2) this.cue("fireworks");
        if (s.sectionBar === 8) { this.cue("confetti"); if (this.level > 0) this.wall(); }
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
    // The pit opens in front of you through the build, slams shut on the drop, then churns.
    const size = 2.6 + this.rage * 3;
    this.crowd.pit = this.ambient ? 0 : sec === "build" && progress > 0.35 ? size * Math.min(1, (progress - 0.35) * 2) : sec === "drop" && s.sectionBar >= 4 ? size * 0.75 : 0;
    this.crowd.churn = sec === "drop" && s.sectionBar >= 4 ? this.rage : 0;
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
    // one dark beat, then the lot
    if (this.darkFor > 0) {
      this.darkFor -= dt;
      this.master = 0;
      if (this.darkFor <= 0) { this.master = 1.3; this.punch = 1; this.wall(); this.laserForce = 3; if (this.canFlash(t)) this.strobe = 1; this.onFeel?.("drop"); }
    }
    this.floodFor = s.section === "drop" ? Math.max(0, this.floodFor - dt) : 0;
    this.flood += ((this.floodFor > 0 ? 1 : 0) - this.flood) * (1 - Math.exp(-dt / 0.12));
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
    u.uBright.value *= 1 + this.flood * 0.9;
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
      if (this.flood > 0.01) h.mat.uniforms.uIntensity.value *= 1 - this.flood * 0.75; // backlight does the work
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
    wm.opacity = (0.04 + e * 0.07 + k * 0.08 * (sec === "drop" ? 1 : 0.3)) * Math.min(1, M);
    this.haze.mat.color.copy(pal[(this.colorStep + 1) % 3]);
    this.haze.mat.opacity = (0.014 + e * 0.012 + this.strobe * 0.025 + this.tension * 0.025 + this.flood * 0.05) * Math.max(0.3, Math.min(1, M));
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
    this.stage.update({ t, bass: s.bass, kick: k, level: M });
    this.band.update({ t, dt, songT: s.t, energy: e, kick: k, sway: Math.sin(s.beat + s.beatPhase), tension: this.tension, level: Math.min(1.15, M + 0.1), words: this.lyrics && !this.ambient ? s.words : null, still: this.gentle });
    if (this.band.impact > 0.98) {
      this.onFeel?.("slam");
      this.crowd.shove(PIT.x, PIT.z);
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; co2(this.particles, PIT.x - 4 + Math.cos(a) * 22, 0.2, 29 + Math.sin(a) * 22); }
    }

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
    this.crowd.update({
      t, dt, beatPhase: this.bullet > 0.5 ? this.frozenPhase : s.beatPhase, energy: e, kick: k * slow, slow,
      hop: this.darkFor > 0 ? 0 : sec === "drop" ? 0.75 + this.rage * 0.6 : sec === "chorus" ? 0.45 : 0,
      glow: Math.min(1.2, M) * (0.35 + e * 0.75), flood: this.flood, heat: this.flames.heat, strobe: this.strobe, fog: (this.scene.fog as THREE.FogExp2).density * 1.6,
    });
    this.fireworks.update(fdt);
    this.particles.update(fdt);
    this.confetti.update(fdt, t);

    if (this.ambient || this.ride === "watch") this.watchCamera(s, dt); else this.yourCamera(s, dt);

    // keep colour in the drop: bloom glows, it does not white out
    this.bloom.strength = 0.45 + e * 0.2 + (sec === "drop" ? k * 0.15 : 0) + this.strobe * 0.15;
    if (this.lens) {
      const lu = this.lens.uniforms;
      lu.uTime.value = t;
      lu.uAberr.value = this.ambient ? 0 : (this.gentle ? 0 : (sec === "drop" ? 0.008 + k * 0.012 : 0.005) + this.punch * 0.03);
      lu.uVignette.value = this.ambient ? 0.5 : 0.85 + this.tension * 0.3;
      lu.uGrain.value = this.ambient ? 0.012 : 0.02;
      lu.uFlash.value = this.punch > 0.9 && !this.gentle ? (this.punch - 0.9) * 2 : 0;
      lu.uWarm.value = this.flames.heat * 0.12 * M;
    }
    this.composer.render(dt);
    this.adapt(dt);
  }

  /** Turn your head: drag, mouse or stick. Radians. */
  turn(dYaw: number, dPitch: number): void { this.sinceLook = 0; this.you.look(dYaw, dPitch); }

  /** Through your own eyes, on your feet or on their hands. */
  private yourCamera(s: ShowState, dt: number): void {
    const { you, camera } = this, t = this.time;
    const wild = s.section === "drop" && this.darkFor <= 0;
    this.sinceLook += dt;
    this.punch *= Math.pow(0.5, dt / 0.35);
    this.kickNudge *= Math.pow(0.5, dt / 0.12);
    const ev = you.step(dt, this.ride === "pit" ? this.keys : NO_INPUT, { energy: s.energy, kick: s.kick, beatPhase: s.beatPhase, onBeat: s.onBeat, wild: wild && this.ride === "pit", gentle: this.gentle });
    this.keys.jump = this.keys.push = false;
    if (ev.pushed) this.crowd.shove(you.x, you.z);
    if (ev.landed) this.onFeel?.("land");
    if (ev.hit) this.onFeel?.("hit");
    if (ev.fell) this.onFeel?.("fall");

    // Leave the view alone for a while and your head drifts back to the show.
    if (this.sinceLook > 5 && !this.gentle) {
      const k = 1 - Math.exp(-dt / 2.2);
      const want = Math.atan2(this.camera.position.x, this.camera.position.z);
      const d = Math.atan2(Math.sin(want - you.yaw), Math.cos(want - you.yaw));
      you.yaw += d * k;
      you.pitch += (0.24 + this.tension * 0.14 - this.band.fall * 0.1 - you.pitch) * k;
    }

    const beat = Math.pow(Math.max(0, Math.sin(s.beatPhase * Math.PI)), 2);
    const still = this.gentle ? 0 : 1;
    let roll = you.roll;
    if (this.ride === "carry") {
      // about two and a half minutes there and back
      this.carried = (this.carried + dt * (0.0045 + s.energy * 0.003) * (1 - this.bullet)) % 1;
      const p = carryPoint(this.carried);
      this.tossV -= 9.8 * dt;
      this.toss = Math.max(0, this.toss + this.tossV * dt);
      if (this.toss === 0) this.tossV = 0;
      camera.position.set(p.x, 2.42 + this.toss + (Math.sin(t * 1.3) * 0.06 + beat * s.energy * 0.12) * still, p.z);
      roll += (Math.sin(t * 0.7) * 0.07 + Math.sin(t * 1.9) * 0.025) * still;
      this.crowd.you({ x: p.x, z: p.z, room: 0.95, lift: this.toss < 0.6 ? 1 : 0.4 });
    } else {
      const bob = beat * (0.02 + s.energy * 0.05) * still;
      const eye = 1.68 - this.crowd.crouch * 0.5 * still - you.down * 1.1;
      camera.position.set(you.x, eye + you.y + bob, you.z);
      roll += you.down * 0.5 + Math.sin(t * 0.8) * 0.012 * still;
      this.crowd.you({ x: you.x, z: you.z, room: 1 - you.down * 0.4, lift: you.down });
    }

    let pitch = you.pitch + you.down * 0.7;
    // Pulled up through the Band and set down in another world.
    if (this.suck >= 0) {
      this.suck += dt / 2.4;
      const u = Math.min(1, this.suck), up = Math.pow(Math.sin(u * Math.PI), 1.4);
      camera.position.lerp(this.band.group.position, up * 0.9);
      pitch += (1.35 - pitch) * up;
      roll += u * (1 - u) * 1.6;
      if (u >= 1) this.suck = -1;
    }
    this.shake = this.gentle ? 0 : (wild ? s.kick * (0.02 + this.rage * 0.035) : 0) + this.band.impact * 0.22;
    camera.position.x += (Math.random() - 0.5) * this.shake;
    camera.position.y += (Math.random() - 0.5) * this.shake;
    // Coming in from the cameras, glide down to your own eyes.
    this.riding = Math.min(1, this.riding + dt / (this.gentle ? 0.01 : 1.6));
    camera.rotation.order = "YXZ";
    camera.rotation.set(pitch, you.yaw, roll);
    if (this.riding < 1) {
      const k = this.riding * this.riding * (3 - 2 * this.riding);
      const to = camera.quaternion.clone();
      camera.position.lerpVectors(this.camFrom, camera.position, k);
      camera.quaternion.slerpQuaternions(this.camQ, to, k);
    }
    const tall = camera.aspect < 0.8 ? 14 : 0; // phones held upright need to see more up and down
    camera.fov = (this.ride === "carry" ? 76 : 70) + tall - this.punch * 9 * still - this.tension * 7 * still + you.y * 5 * still;
    camera.updateProjectionMatrix();
    if (this.bullet > 0 && s.section !== "build") this.bullet = 0;
  }

  /** The director's cameras: slow dolly within a shot, punch-in on the drop. */
  private watchCamera(s: ShowState, dt: number): void {
    const t = this.time, sec = s.section, e = s.energy, k = s.kick, calm = this.ambient || this.gentle;
    const sh = this.current;
    const since = t - this.shotStart;
    this.riding = 0;
    this.camera.position.copy(sh.pos).addScaledVector(sh.drift, Math.min(since, 30) * (calm ? 0.8 : 2));
    if (sh === SHOTS.drone) {
      const a = since * 0.06;
      this.camera.position.set(Math.sin(a) * 70, 30, Math.cos(a) * 70);
    }
    const among = sh === SHOTS.pit || sh === SHOTS.crowd;
    this.crowd.you(among ? { x: this.camera.position.x, z: this.camera.position.z, room: 0.9, lift: 0 } : null);
    this.punch *= Math.pow(0.5, dt / 0.6);
    this.shake = calm ? 0 : (sec === "drop" ? k * 0.1 : 0) + this.band.impact * 0.3;
    this.camera.position.x += (Math.random() - 0.5) * this.shake;
    this.camera.position.y += (Math.random() - 0.5) * this.shake;
    const tall = this.camera.aspect < 0.8 ? 14 : 0;
    this.camera.fov = sh.fov + tall - this.punch * (calm ? 3 : 10) - this.tension * (calm ? 3 : 9);
    this.kickNudge *= Math.pow(0.5, dt / 0.12);
    this.look.copy(sh.look);
    this.fwd.subVectors(this.look, this.camera.position).normalize();
    this.camera.position.addScaledVector(this.fwd, (calm ? 0.08 : sec === "drop" ? 0.5 : 0.25) * this.kickNudge);
    if (sh === SHOTS.pit && !calm) {
      const bob = Math.pow(Math.max(0, Math.sin(s.beatPhase * Math.PI)), 2) * (0.04 + e * 0.1) * (sec === "drop" ? 2 : 1);
      this.camera.position.y += bob - this.crowd.crouch * 0.6;
    }
    // bullet-time: orbit around the stage while everything hangs in the air
    if (this.bullet > 0.01 && !calm) {
      this.bulletAngle += dt * 0.5 * this.bullet;
      const off = this.camera.position.clone().sub(this.look);
      off.applyAxisAngle(UP, this.bulletAngle);
      this.camera.position.copy(this.look).add(off);
    } else this.bulletAngle = 0;
    if (this.bullet > 0 && sec !== "build") this.bullet = 0;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
    this.camFrom.copy(this.camera.position);
    this.camQ.copy(this.camera.quaternion);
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
    this.band.dispose();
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
