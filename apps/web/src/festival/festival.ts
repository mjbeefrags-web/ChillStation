/**
 * The festival: builds the world and directs the show.
 *
 *   Three ways to be there: in the pit (you move), carried (hands-free), or watching (cameras).
 *
 *   ShowSource (the song's beats, now) ──ShowState──►  Festival.update()  ◄── ShowRunner (the song's cues)
 *        direct():   turns the cues that hold right now into light, screens, sky, dancers, crowd, fire
 *        rig/cameras/choreo: where each lamp, lens and dancer is on this beat (pure, tested)
 *        cosmos/screens/setpieces/dancers/wild: the things themselves
 *        post:       bloom, the picture effects, lens (fringe, vignette, grain)
 *   A song with no show file yet is played by ear (show/improvise.ts).
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { TheBand } from "./band";
import { Body, carryPoint, NO_INPUT, PIT } from "./body";
import { CONCEPT } from "../show/concepts";
import { improvise } from "../show/improvise";
import type { Cue as ShowCue, FormationId, LightId, LiveLook, MoveId, ScreenId, ShotId, SkyId, Treatment } from "../show/plan";
import type { Frame, ShowRunner } from "../show/runner";
import { type TransitionKind } from "../show/transitions";
import type { Feeling } from "../show/feeling";
import { stepsFor } from "../show/steps";
import { autoTreatment } from "../show/treatment";
import { moment, view, type View } from "./cameras";
import { edge, performs, MARK, SLAB, VICE } from "./choreo";
import { CREWS, roam, TURN } from "./roam";
import { Cutter, cutStyle, ember, fieldPulse, landing } from "./cuts";
import { Cosmos } from "./cosmos";
import { Crowd, FIELD_LAYER } from "./crowd";
import { Company } from "./dancers";
import { setFor, signFor, type SetChoice, type SetId } from "./sets";
import { Sign } from "./sign";
import { buildStage, type StageBuild, Confetti, floorWash, Haze, Lasers, MovingHeads, Sky, softTexture, Strobes, type Palette } from "./fixtures";
import { FlameJets, lensPass, WetDeck } from "./look";
import { co2, Fireworks, gerb, Particles, pyro } from "./particles";
import { Psyche } from "./psyche";
import { FlashGuard } from "./flashguard";
import { feltKick, HALF_TIME, lamp, realTime, searchSpot } from "./rig";
import { Screens } from "./screens";
import { SetPieces } from "./setpieces";
import { Swarm } from "./swarm";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { Word } from "./setlist";
import type { Section, ShowState } from "./types";
import { Wild } from "./wild";

const WHITE = new THREE.Color(1, 0.97, 0.92);
const LASER = new THREE.Color(0x39ff88);

export type Quality = "ultra" | "high" | "medium" | "low";
/** pit: you walk, jump and push. carry: the crowd takes you round. watch: the director's cameras. */
export type Ride = "pit" | "carry" | "watch";
/** Things you should feel as well as see: phones buzz on these. */
export type Feel = "land" | "hit" | "drop" | "slam" | "fall";
export type Shot = "auto" | ShotId;
export type Cue = "pyro" | "fireworks" | "confetti" | "lasers" | "blackout" | "co2" | "drop" | "blackhole" | "dive" | "plunge";
/** What it is lit in when it is rage, and when it opens. Mixed into the album's own colours, never instead of them. */
const HOT = { a: new THREE.Color("#ff2415"), b: new THREE.Color("#ff5a12"), c: new THREE.Color("#ff8a35") }, BLISS = { a: new THREE.Color("#ffa52e"), b: new THREE.Color("#ff4f93"), c: new THREE.Color("#22c7cf") };

export const WORLDS: Record<string, [string, string, string]> = {
  "Main Stage": ["#7a4dff", "#ff3d9a", "#ffb347"],
  "Neon Rave": ["#00e5ff", "#39ff88", "#e8ff3d"],
  Inferno: ["#ff3d1f", "#ff9d00", "#ffe066"],
  "Ice Palace": ["#3d7bff", "#9fe8ff", "#ffffff"],
  Sunset: ["#ff5e62", "#ff9966", "#ffd86b"],
};

// wet: reflection texture width for the glossy stage floor (0 = matte floor)
// swarm: side of the GPU particle texture (side² motes of light; 0 = off)
// screen: width of the picture on the back screen. feed: width of the live camera's picture.
const TIERS: Record<Quality, { crowd: number; heads: number; particles: number; confetti: number; bloom: boolean; dpr: number; haze: number; wet: number; lens: boolean; swarm: number; dancers: number; screen: number; feed: number; /** How far off (metres) people are still drawn in full, then in half detail. */ near: [number, number]; people: 0 | 1 }> = {
  ultra: { crowd: 7000, heads: 28, particles: 16000, confetti: 2000, bloom: true, dpr: 2, haze: 14, wet: 1024, lens: true, swarm: 256, dancers: 18, screen: 1024, feed: 640, near: [9, 26], people: 0 },
  high: { crowd: 4400, heads: 22, particles: 12000, confetti: 1400, bloom: true, dpr: 1.5, haze: 10, wet: 768, lens: true, swarm: 160, dancers: 16, screen: 768, feed: 512, near: [6, 17], people: 0 },
  medium: { crowd: 2600, heads: 16, particles: 8000, confetti: 900, bloom: true, dpr: 1, haze: 8, wet: 512, lens: true, swarm: 96, dancers: 12, screen: 512, feed: 384, near: [4.5, 12], people: 0 },
  low: { crowd: 1000, heads: 10, particles: 4000, confetti: 500, bloom: false, dpr: 0.75, haze: 4, wet: 0, lens: false, swarm: 0, dancers: 8, screen: 320, feed: 192, near: [2.6, 9], people: 1 },
};

const UP = new THREE.Vector3(0, 1, 0);
/** The angles the cameras on stage cut between for the screens. */
const FEED: ShotId[] = ["stage", "long", "orbit", "rail", "stage", "fisheye"];
/** Ideas that happen above the stage: the ring gets out of their way. */
const HIGH = ["giant", "rebirth", "ascension", "afterworld", "void", "collapse", "infinite"] as const;
const NOBODY: Frame = { fired: [], state: {}, active: [] };

export interface FestivalOptions { quality?: Quality; world?: string; photosafe?: boolean; ride?: Ride; gentle?: boolean }

export class Festival {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
  private composer: EffectComposer;
  private guard = new FlashGuard();
  private bloom: UnrealBloomPass;
  private pal: Palette = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color() };
  private palTarget: Palette = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color() };
  private artTex: THREE.Texture | null = null;
  private artToken = 0;
  private tier: (typeof TIERS)[Quality];
  private stage!: StageBuild;
  private screens!: Screens;
  private cosmos!: Cosmos;
  private company!: Company;
  /** The moves that belong to this song, and how it feels right now: 0..1 each, both at once when it is both. */
  private steps = stepsFor(0); private feeling: Feeling = "calm"; private fury = 0; private bliss = 0; private tint = new THREE.Color();
  /** What the ribbon says for a moment, in place of the words. */
  private card: { words: Word[]; left: number } | null = null; private moteIn = 0;
  private pieces!: SetPieces;
  private wild!: Wild;
  private psyche!: Psyche;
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
  private sign = new Sign();
  /** Which stage is up; how far the giant head and the hands are out of the tunnel; the jaw. */
  private set: SetId = "ribcage"; private rise = 0; private hands = 0; private jaw = 0;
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
  /** The song's show file, or null to play by ear. */
  show: ShowRunner | null = null;
  /** The cues in force this frame. */
  now: Frame = NOBODY;
  /** Every frame, after the cues are worked out: live sound and the control desk listen here. */
  onFrame: ((f: Frame) => void) | null = null;
  treatment: Treatment = autoTreatment("festi", 8);
  private ownColours = false;
  private drops = 0;
  private flood = 0;
  private darkFor = 0;
  private soloFor = 0;
  private lastFrame = performance.now();
  private holdFor = 0;
  private beatNow = 0;
  private bar = 2;
  private light: LightId = "low";
  private lightLevel = 0.5;
  private aims: { pan: number; tilt: number; inten: number; white: number }[] = [];
  private waveAt = -1;
  private voidness = 0;
  private swarm: Swarm | null = null;
  private groundMat!: THREE.MeshStandardMaterial;
  /** 0..1 bullet-time: the last beat before a drop freezes while the camera drifts round. */
  private bullet = 0;
  private bulletAngle = 0;
  private frozenBeat = 0;
  /** The set pieces, skies and picture effects (Settings). Off: a very good ordinary stage. */
  surreal = true;
  /** 0..1 flash of attention on an ad-lib: beams snap to centre stage, LED stutters. */
  private accent = 0;
  private lastAccent = -9;
  /** 18+: smoking, drinking and drugs, on stage and off, and what they do to the picture. Off unless somebody turns it on. */
  vice = false;
  /** 0..1 how far gone the performer is, and seconds of smoke left to let out. */
  private high = 0; private puffIn = 0;
  /** The crew a camera is following, and where it has got to; when the next smoke is due. */
  private crewNo = 0; private crewSpot = { x: -7, z: 2.4 }; private smokeIn = 0;
  /** A knock from something hard being hit. */
  private jolt = 0;
  /** Words round the Band. */
  lyrics = true;
  private look = new THREE.Vector3();
  private fwd = new THREE.Vector3(); private where = new THREE.Vector3();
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
  private colorStep = 0;
  private cutId = ""; private viewKey = "";
  /** The join between one camera and the next, and how to go on looking through the old one until it is done. */
  private cutter = new Cutter<string>(); private through: () => View | null = () => null; private before: () => View | null = () => null; private lastView: View | null = null;
  /** 0..1 through the slow burn, 1 when there isn't one. */
  private burn = 1; private burnFor = 9;
  /** Seconds since the last drop landed, and whether this one may blow out. */
  private landed = 99; private blown = false;
  private cutAt = 0;
  private punch = 0;
  private shake = 0;
  private time = 0;
  private lastSection: Section | null = null;
  private slowFrames = 0;
  private progress = 0;
  /** 0..1 build-up tension before a known drop: camera creeps in, haze thickens, strobes speed up. */
  private tension = 0;
  private dpr = 1;
  /** Text describing the last thing the director did, for the lab HUD. */
  lastCue = "";

  constructor(private canvas: HTMLCanvasElement, opts: FestivalOptions = {}) {
    this.photosafe = opts.photosafe ?? true;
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
    this.camera.layers.enable(FIELD_LAYER);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.45, 0.5);
    // a broken pixel must stay one pixel: the blur would spread it over half the picture
    const high = this.bloom.materialHighPassFilter;
    high.fragmentShader = high.fragmentShader.replace("float v = luminance", "if (!(texel.r + texel.g + texel.b >= 0.0 && texel.r + texel.g + texel.b < 60000.0)) texel = vec4(0.0);\n\t\t\tfloat v = luminance");
    this.bloom.enabled = this.tier.bloom;
    this.composer.addPass(this.bloom);
    this.psyche = new Psyche(this.pal);
    this.psyche.calm = this.gentle;
    this.composer.addPass(this.psyche);
    if (this.tier.lens) {
      this.lens = lensPass();
      this.composer.addPass(this.lens);
    }
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.guard);
    this.resize();
  }

  private build(): void {
    const s = this.scene;
    const air = new THREE.HemisphereLight(0x5a4a90, 0x050408, 0.6);
    s.add(air);
    const back = new THREE.DirectionalLight(0xffffff, 0.8);
    back.position.set(0, 20, -30); // rim light from the stage onto the crowd's backs
    s.add(back);
    for (const l of [air, back]) l.layers.enable(1); // layer 1 is what the cameras on stage can see
    this.sky = new Sky(this.pal);
    this.cosmos = new Cosmos(this.pal);
    s.add(this.sky.mesh, this.cosmos.dome, this.cosmos.water);
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x07060b, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    s.add(ground);
    this.wash = floorWash(this.tex);
    s.add(this.wash);
    this.stage = buildStage(this.pal, s.fog as THREE.FogExp2);
    s.add(this.stage.group);
    if (this.tier.wet) {
      this.wet = new WetDeck(this.stage, this.tier.wet);
      s.add(this.wet.mesh);
      this.wet.hide(this.cosmos.dome); // the floor mirrors the stage, not the sky: half the work
    }
    this.flames = new FlameJets(this.stage);
    s.add(this.flames.group);
    this.flames.group.traverse((o) => o.layers.enable(1));
    this.band = new TheBand(this.pal);
    s.add(this.band.group);
    if (typeof document !== "undefined") void document.fonts?.load('900 100px "Anybody"').then(() => { this.band.refresh(); this.sign.refresh(); }).catch(() => {});
    if (this.tier.swarm && this.renderer.capabilities.isWebGL2) {
      this.swarm = new Swarm(this.renderer, this.tier.swarm);
      s.add(this.swarm.points);
    }
    this.screens = new Screens(this.renderer, this.pal, { width: this.tier.screen, feed: this.tier.feed });
    s.add(this.screens.group, this.sign.group);
    this.stage.picture(this.screens.picture);
    this.company = new Company(this.tier.dancers, this.pal, this.tier.people);
    this.company.onSplash = (x, z) => { this.crowd.shove(x, z); this.jolt = 0.8; };
    this.company.onBlow = (where) => { if (where === "wall") this.stage.blow(); this.jolt = where === "wall" ? 1 : 0.5; };
    s.add(this.company.group);
    this.heads = new MovingHeads(this.tier.heads, this.stage);
    s.add(this.heads.group);
    this.heads.group.traverse((o) => o.layers.enable(1));
    this.aims = this.heads.heads.map(() => ({ pan: 0, tilt: 1.4, inten: 0, white: 0 }));
    this.lasers = new Lasers(14, this.stage.trussY - 4);
    s.add(this.lasers.group);
    this.strobes = new Strobes(this.stage);
    s.add(this.strobes.group);
    this.crowd = new Crowd(this.tier.crowd, this.pal, s.fog as THREE.FogExp2, this.tier.near);
    s.add(this.crowd.group);
    this.pieces = new SetPieces(this.pal, this.crowd, this.tier.crowd >= 2600);
    s.add(this.pieces.group);
    this.confetti = new Confetti(this.tier.confetti);
    s.add(this.confetti.mesh);
    this.particles = new Particles(this.tier.particles);
    s.add(this.particles.points);
    this.fireworks = new Fireworks(this.particles);
    this.wild = new Wild(this.pal, this.particles, this.tex);
    s.add(this.wild.group);
    this.haze = new Haze(this.tex, this.tier.haze);
    s.add(this.haze.group);
  }

  /** "show" = each song in the colours of its own show. */
  setWorld(name: string): void {
    this.ownColours = name === "show";
    const w = this.ownColours ? this.treatment.palette : WORLDS[name] ?? WORLDS["Main Stage"];
    this.palTarget.a.set(w[0]);
    this.palTarget.b.set(w[1]);
    this.palTarget.c.set(w[2]);
  }

  /** The stage for this album: its own if it has one, unless somebody chose. */
  setAlbum(album: string | null | undefined, choice: SetChoice = "auto"): void {
    const id = setFor(album, choice), there = id === "summit"; if (there) this.sign.say(signFor(album));
    if (id === this.set) return;
    this.set = id; this.stage.use(id); this.screens.use(id); this.sign.group.visible = there; this.flames.wall = there; this.company.colossal = !there; this.rise = this.hands = 0;
  }

  /** The next song's show. null: nothing analysed yet, so play it by ear in this treatment. */
  play(show: ShowRunner | null, treatment: Treatment = show?.plan.treatment ?? this.treatment): void {
    if (show && this.show) show.adopt(this.show);
    this.show = show;
    if (show) this.steps = show.plan.steps;
    this.treatment = treatment;
    if (this.ownColours) this.setWorld("show");
    this.screens.prepare(treatment.screens);
    this.screens.look(treatment.live as LiveLook);
    this.screens.seed((treatment.universe.length * 0.137) % 1);
  }

  /** Leave one song's world for the next one's. */
  change(kind: TransitionKind): void {
    this.lastCue = `Transition: ${kind}`;
    if (kind === "tunnel") this.psyche.travel();
    else if (kind === "blackout") { this.master = 0; this.darkFor = 1.1; }
    else if (kind === "silence") { this.master = 0; this.darkFor = 0.6; this.soloFor = 2.6; }
    else if (kind === "afterglow") this.holdFor = 6;
    else if (kind === "ember") this.kindle(9);
  }

  /** Black, two red lamps, then fire. */
  private kindle(seconds: number): void { this.burn = 0; this.burnFor = seconds; this.master = 0; this.lastCue = "Slow burn out of the dark"; }

  /**
   * Light the show in the album's colours (CSS colours from tint.ts: main, accent, deep).
   * Stage light must glow, so dark or grey cover colours are pushed bright and saturated.
   */
  setColors(css: string[]): void {
    this.ownColours = false;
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

  /** The album cover, for the screens (null = none). */
  setArt(url: string | null): void {
    const token = ++this.artToken;
    if (!url) { this.screens.art(null); return; }
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(url, (tex) => {
      if (token !== this.artToken) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      this.artTex?.dispose();
      this.artTex = tex;
      this.screens.art(tex);
    }, undefined, () => { if (token === this.artToken) this.screens.art(null); });
  }

  private targetDpr(): number {
    return Math.min(devicePixelRatio, this.tier.dpr);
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
      case "blackhole":
        this.psyche.absorb(this.bar); // four beats, whatever the song
        this.lastCue = "🕳 Black hole";
        break;
      case "dive":
        this.company.dive(Math.round(this.time * 7)); this.lastCue = "Stage dive";
        break;
      case "plunge":
        if (this.company.hero.z < 12 && this.pieces.lift < 0.2) { this.company.plunge(this.steps.jump); this.lastCue = "The singer goes in"; }
        break;
      case "drop":
        this.land(null);
        break;
    }
  }

  /** A new song: nothing has been run back yet. Until its show arrives it is played by ear. */
  newSong(seed: number): void { this.drops = 0; this.level = 0; this.card = null; this.steps = stepsFor(Math.abs(Math.round(seed))); }

  /** How hard this one hits, 0..1. The first drop leaves room for the ones after it. */
  private get rage(): number { return Math.min(1, 0.4 + this.level * 0.2 + (this.drops - 1) * 0.08); }

  /** The first beat of a drop. What it looks like comes from the cues; this is the weight behind it. */
  private land(s: ShowState | null): void {
    this.drops++;
    this.bullet = 0;
    this.darkFor = 0;
    const held = this.psyche.absorbing; this.psyche.release();
    this.master = 1.25 * (this.show?.master ?? 1); // the person at the desk has the last word
    this.punch = 1;
    this.burn = 1; this.landed = 0; this.blown = !held && !this.gentle && this.surreal && this.drops % 2 === 1 && this.canFlash(this.time);
    this.swarm?.explode();
    this.onFeel?.("drop");
    this.lastCue = "Drop";
    // Run back enough times, every drop also brings the fire.
    if (this.level >= 2) this.wall();
    if (s && this.ride === "carry" && !this.gentle) this.tossV = 6 + this.rage * 3.5;
  }

  /** One of the ten big ideas begins. */
  private begin(c: ShowCue): void {
    if (c.kind === "lift" || !this.surreal) return;
    const idea = CONCEPT[c.kind as keyof typeof CONCEPT];
    if (!idea) return;
    this.lastCue = `${idea.name}: ${idea.does}`;
    switch (c.kind) {
      case "portal": this.band.swallow(this.bar * 3); if (!this.gentle && this.ride !== "watch") this.suck = 0; break;
      case "earthquake": if (this.ride !== "watch") this.band.slam(this.bar * 3); this.crowd.shove(PIT.x, PIT.z); break;
      case "collapse": this.gerbTime = 2; this.cosmos.lightning(); break;
      case "rebirth": this.cosmos.supernova(); break;
      case "ritual": for (const z of [16, 26, 36]) for (const x of [-3.2, 3.2]) pyro(this.particles, x, 1.5, z, 0.3); break;
    }
  }

  private wall(): void {
    this.cue("pyro");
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
    const sec = s.section, dt = s.dt;
    const progress = this.progress = s.sectionBars ? Math.min(1, (s.sectionBar + s.barPhase) / s.sectionBars) : 0;
    const start = s.sectionStart || sec !== this.lastSection;
    this.lastSection = sec;
    this.bar = 240 / (s.bpm || 126);
    const f = this.now = this.show ? this.show.update(s.t) : improvise(this.treatment, { section: sec, sectionBar: s.sectionBar, sectionBars: s.sectionBars, beat: s.beat, start, drops: this.drops });
    if (start && sec === "drop" && s.playing) this.land(s);
    if (this.surreal && start && sec === "intro" && s.playing && s.t < 1 && s.sectionBars >= 4 && this.treatment.light === "fire" && this.burn >= 1) this.kindle(Math.min(9, s.sectionBars * this.bar * 0.7));

    // --- one-off cues
    for (const c of f.fired) {
      if (c.lane === "stage") this.begin(c);
      else if (c.lane === "wild") this.happen(c);
      else if (c.lane === "pyro") {
        if (c.kind === "flames") { this.cue("pyro"); if (this.rage > 0.7) this.gerbTime = 1.2; }
        else if (c.kind === "sparks") this.gerbTime = 1.6;
        else this.cue(c.kind as Cue);
      }
    }

    // --- what nobody could plan for: every drop is either a stage invasion or a head through the slab, and in the quiet parts, if you've allowed it…
    if (s.playing && s.onBar && this.surreal) {
      if (sec === "drop" && s.sectionBar === 4) { if (this.drops % 2) this.company.invade(this.drops * 31 + s.bar); else this.rampage(); }
      if (this.vice && s.sectionBar === 2 && (sec === "break" || sec === "intro" || sec === "outro" || (sec === "verse" && s.bar % 2 === 0))) this.indulge(s.bar);
    }

    // --- light. "dark" is the two beats before a drop; the rig also goes out under the void.
    const L = f.state.light, dark = L?.kind === "dark";
    this.light = this.soloFor > 0 ? "single" : (L?.kind as LightId) ?? "low";
    this.lightLevel = L?.level ?? 0.4;
    this.masterTarget = dark ? 0.03 : 0.5 + this.lightLevel * 0.55;
    if (this.show) this.masterTarget *= this.show.master;
    const known = sec === "build" && s.scripted ? s.toDrop : null;
    const lastBeat = sec === "build" && s.sectionBar === s.sectionBars - 1 && s.onBeat && s.beat % 4 === 3;
    if (lastBeat && s.playing) {
      // bullet-time on the very last beat: freeze, drift round, then the drop hits
      if (s.scripted && !this.gentle && this.surreal) { this.bullet = 1; this.frozenBeat = s.beat + s.beatPhase; }
    }
    if (s.onBar) this.colorStep++;

    // --- strobes: only where the light cue is about the kick, and the roll up to a drop everybody can feel coming
    if (sec === "drop" && s.onBeat && (this.light === "pulse" || this.light === "chase" || s.sectionBar === 0) && this.canFlash(this.time)) this.strobe = 0.5 + this.lightLevel * 0.5;
    this.tension += ((known !== null ? Math.max(0, 1 - known / 16) : 0) - this.tension) * (1 - Math.exp(-dt / 0.4));
    if (known !== null && known > 0.5 && known <= 4 && s.onBeat && !dark && this.canFlash(this.time)) this.strobe = 0.35;

    // --- ad-libs: a one-shot answer from the rig (at most one every 1.2 s)
    if (s.accent && this.time - this.lastAccent > 1.2) {
      this.lastAccent = this.time;
      this.accent = 1;
      if (sec === "drop" || sec === "chorus") this.flames.fire(0.55, [2, 3]);
    }

    // --- how it feels
    this.feeling = (f.state.mood?.kind as Feeling) ?? "calm";
    const hot = this.feeling === "rage" || this.feeling === "both" ? 1 : 0, open = this.feeling === "euphoria" || this.feeling === "both" ? 1 : 0;
    this.fury += (hot - this.fury) * (1 - Math.exp(-dt / 0.5)); this.bliss += (open - this.bliss) * (1 - Math.exp(-dt / 0.7));

    // --- the crowd
    const C = f.state.crowd?.kind ?? "bounce", ease = (from: number, to: number, k: number) => from + (to - from) * (1 - Math.exp(-dt / k));
    this.crowd.gesture = this.steps.crowd;
    this.crowd.feel(this.darkFor > 0 || !s.playing ? "wait" : this.company.acting === "a.edge" ? "reach" : C);
    this.crowd.crouch = ease(this.crowd.crouch, C === "down" ? 1 : 0, C === "down" ? 0.5 : 0.08);
    const size = 2.6 + this.rage * 3;
    this.crowd.pit = C === "rise" && progress > 0.35 ? size * Math.min(1, (progress - 0.35) * 2) : C === "down" ? size : C === "pit" ? size * 0.75 : C === "both" ? size * 0.5 : 0;
    this.crowd.churn = C === "pit" ? this.rage : C === "both" ? this.rage * 0.7 : 0;
    this.crowd.lightsOn = ease(this.crowd.lightsOn, C === "lights" ? 1 : 0, 1.2);
    if (this.waveAt >= 0) { this.waveAt += dt / 3.2; if (this.waveAt > 1) this.waveAt = -1; }
    this.crowd.wave = this.waveAt < 0 ? -99 : 74 - this.waveAt * 74;
    if (s.onBeat && s.kick > 0.5) this.kickNudge = Math.min(1, s.kick);
    this.onFrame?.(f);
  }

  /** One of the things nobody planned. */
  private happen(c: ShowCue): void {
    const seed = Math.round(c.t * 10);
    if (c.kind === "surfer") { this.company.surf(seed); this.company.surf(seed + 1); }
    else if (c.kind === "invade") this.company.invade(seed);
    else if (c.kind === "slab") this.rampage();
    else if (c.kind === "fists") this.company.act("a.fists", 12);
    else if (c.kind === "indulge") { if (this.vice) this.indulge(seed); else return; }
    else if (c.kind === "edge") { if (this.company.hero.z < 12 && this.pieces.lift < 0.5) this.company.act("a.edge", 16, edge(seed % 2 ? 1 : -1)); else return; }
    else if (c.kind === "dive") this.company.dive(seed, this.company.leaping ? undefined : this.steps.jump);
    else if (c.kind === "plunge") { if (this.company.hero.z < 14 && this.pieces.lift < 0.3) this.company.plunge(this.steps.jump); else return; }
    else if (c.kind === "title") { const p = this.show?.plan; if (!p?.show) return; const words = `${p.show.no}/${p.show.of}  ${p.title}`.split(" ").filter(Boolean); this.card = { left: c.dur, words: words.map((word) => ({ word, t0: 0, t1: 0 })) }; }
    else if (c.kind === "open") { if (this.surreal && this.burn >= 1) this.kindle(Math.min(9, c.dur)); }
    else if (c.kind === "bow") { this.company.act("a.bow", 16, { x: 0.4, z: 5.7, face: 0 }); this.cue("confetti"); }
    else if (c.kind === "meteor") this.cosmos.comet(seed);
    else if (c.kind === "wave") this.waveAt = 0;
    else if (c.kind === "blackhole") { if (this.surreal) this.psyche.absorb(c.dur); else return; }
    else this.wild.go(c.kind, seed);
    this.lastCue = c.why;
  }

  /** Head to the slab. Out on the runway it's too far to run, so they take it out on themself. */
  private rampage(): void { if (this.company.hero.z < 12 && this.pieces.lift < 0.5) this.company.act("a.wall", 12, SLAB); else this.company.act("a.fists", 12); }

  /** 18+. The performer stops to have something, and the picture goes with them. */
  private indulge(seed: number): void {
    if (this.pieces.lift > 0.2) return; // not up there
    const v = VICE[((seed % VICE.length) + VICE.length) % VICE.length];
    this.company.act(v.move, v.beats, v);
    this.lastCue = "18+ scene";
  }

  /** Smoke from what they're holding, and what they breathe out. */
  private smoke(dt: number, beat: number): void {
    const what = this.company.acting, on = what !== null && what.startsWith("x.");
    const to = on && this.vice ? 1 : 0; this.high = Math.max(0, Math.min(1, this.high + (to ? dt / 6 : -dt / 22)));
    if (!this.vice) this.high = 0;
    this.puffIn -= dt; if (what !== "x.smoke" || this.puffIn > 0) return;
    this.puffIn = 0.07; const p = ((beat % 8) + 8) % 8, out = p > 4.4 && p < 6.6, at = out ? this.company.mouth() : this.company.ember(); if (!at) return;
    const f = this.company.hero.face, r = () => Math.random() - 0.5;
    for (let i = 0; i < (out ? 4 : 1); i++) this.particles.spawn({ x: at.x, y: at.y, z: at.z, vx: out ? Math.sin(f) * 1.5 + r() * 0.6 : r() * 0.1, vy: out ? 1 + r() * 0.5 : 0.5, vz: out ? Math.cos(f) * 1.5 + r() * 0.6 : r() * 0.1, r: 0.05, g: 0.05, b: 0.058, life: out ? 1.8 : 1.2, size: out ? 0.32 : 0.07, gravity: 0.25, drag: 1.6, grow: out ? 1.8 : 1.2 });
  }

  /** Pick a camera yourself, or "auto" to follow the show. */
  setShot(shot: Shot): void { this.shot = shot; }
  /** The camera on air. */
  get onAir(): ShotId { return this.shot !== "auto" ? this.shot : (this.now.state.camera?.kind as ShotId) ?? "foh"; }

  // ------------------------------------------------------------------ frame

  update(s: ShowState): void {
    const dt = Math.min(0.1, s.dt), clock = performance.now(), real = realTime(dt, clock - this.lastFrame);
    this.lastFrame = clock;
    this.time += dt;
    const t = this.time;
    this.direct(s);
    if (this.darkFor > 0) { this.darkFor -= real; this.masterTarget = 0; }
    this.soloFor = Math.max(0, this.soloFor - (this.darkFor > 0 ? 0 : real));
    this.holdFor = Math.max(0, this.holdFor - real);
    if (s.playing && this.darkFor <= 0) this.burn = Math.min(1, this.burn + dt / this.burnFor);
    const fire = ember(this.burn), burning = this.burn < 1;
    if (burning) { this.masterTarget *= fire.level; this.light = "silhouette"; }
    this.landed += dt;
    const hit = this.blown && s.section === "drop" ? landing(this.landed, this.bar, 1) : { white: 0, ink: 0 };
    const f = this.now, big = this.surreal ? 1 : 0;
    this.flood += ((this.light === "silhouette" ? 1 : 0) - this.flood) * (1 - Math.exp(-dt / 0.15));
    this.laserForce = Math.max(0, this.laserForce - dt);
    this.master += (this.masterTarget - this.master) * (1 - Math.exp(-dt / (this.masterTarget < this.master ? 0.05 : 0.35)));
    this.strobe *= Math.pow(0.5, dt / 0.04);
    const e = s.energy, k = feltKick(s.kick, s.beat, s.bpm), M = Math.max(0, this.master);
    const sec = s.section;
    const progress = this.progress;
    const fade = 1 - Math.exp(-dt / (this.fury + this.bliss > 0.1 ? 0.45 : 1.2));
    { // the album's colours, pulled hot by rage and gold by euphoria. When it's both, half the lamps are one and half the other
      const R = this.fury, E = this.bliss, w = this.tint, to = this.palTarget;
      this.pal.a.lerp(w.copy(to.a).lerp(HOT.a, R * 0.55).lerp(BLISS.a, E * (1 - R) * 0.8), fade);
      this.pal.b.lerp(w.copy(to.b).lerp(HOT.b, R * (1 - E) * 0.55).lerp(BLISS.b, E * 0.8), fade);
      this.pal.c.lerp(w.copy(to.c).lerp(HOT.c, R * (1 - E) * 0.4).lerp(BLISS.c, E * 0.65), fade);
    }
    const pal = [this.pal.a, this.pal.b, this.pal.c];

    this.accent *= Math.pow(0.5, dt / 0.15);
    const b = s.beat + s.beatPhase, half = s.bpm > HALF_TIME ? 0.5 : 1, passed = b - this.beatNow, jumped = Math.abs(passed) > 2;
    this.beatNow = b;

    // --- the big ideas running now
    const want: Partial<Record<keyof typeof CONCEPT, number>> = {};
    let rise = 0;
    for (const { cue } of f.active) if (cue.lane === "stage") { if (cue.kind === "lift") rise = cue.level; else if (big) want[cue.kind as keyof typeof CONCEPT] = cue.level; }
    this.pieces.update({ t, dt, beat: b, kick: k, level: M, px: this.canvas.height * 0.9, calm: this.gentle, want, rise, aboard: Math.hypot(this.company.hero.x - MARK.x, this.company.hero.z - MARK.z) < 0.4, screens: this.screens });
    const lifted = rise > 0 || !!want.ascension || !!want.void;
    this.voidness = this.pieces.level.void;
    this.stage.group.rotation.z = this.pieces.rock;

    // --- the sky
    const cosmos = this.cosmos;
    cosmos.sky = big ? (f.state.sky?.kind as SkyId) ?? "night" : "night";
    cosmos.flood = this.pieces.level.afterworld;
    if (cosmos.sky === "storm" && s.onBar && s.bar % 4 === 1 && this.canFlash(t)) cosmos.lightning();
    cosmos.update(t, dt, { beat: b, kick: this.gentle ? k * 0.3 : k, bass: s.bass, level: 0.35 + 0.65 * Math.min(1, M), stars: 1 });

    // --- the screens, and the cameras on stage that feed them
    this.screens.set(burning ? "fire" : (f.state.screen?.kind as ScreenId) ?? "cover");
    const feedAt = Math.floor(b / 8), feedShot = FEED[((feedAt % FEED.length) + FEED.length) % FEED.length], hero = this.company.hero;
    const fv = view(feedShot, { since: (b / 8 - feedAt) * 8 * (60 / (s.bpm || 126)), beat: s.beat, phase: s.beatPhase, energy: e, hero, seed: feedAt, gentle: this.gentle, tall: false, crew: this.company.crew(feedAt) }), fc = this.screens.feedCam;
    fc.position.set(...fv.pos); fc.up.set(0, 1, 0); fc.lookAt(fv.look[0], fv.look[1], fv.look[2]);
    if (fc.fov !== fv.fov) { fc.fov = Math.min(80, fv.fov); fc.updateProjectionMatrix(); }
    this.screens.update({ t, dt, beat: b, kick: k, bass: s.bass, energy: e, vocal: s.vocal, calm: this.gentle,
      bright: Math.min(1.15, M) * (0.55 + (f.state.screen?.level ?? 0.5) * 0.55) * (1 - this.voidness * 0.97) * (1 + this.accent * 0.25) * (1 + this.flood * 0.35) * (1 - Math.min(1, this.pieces.lift / 5) * 0.62) }, this.scene, true);

    // --- the company
    const [formation, move] = (f.state.dancers?.kind ?? "off:still").split(":") as [FormationId, MoveId];
    this.company.go(formation, jumped);
    // all over the stage, except when the platform wants them: then they are on it in time
    const soon = sec === "build" && s.scripted && s.toDrop !== null && s.toDrop <= 2.2, beatIn = s.sectionBar * 4 + s.beat % 4, round = Math.floor(b / 16) * 2.1;
    const heroAt = lifted || soon || this.pieces.lift > 0.2 || !s.playing ? { x: MARK.x, z: MARK.z } : formation === "ring" ? { x: Math.sin(round) * 2.4, z: 46 + Math.cos(round) * 2.4 } : roam(sec, beatIn, this.drops + s.bar - s.sectionBar);
    const far = Math.hypot(heroAt.x - hero.x, heroAt.z - hero.z), pace = sec === "drop" || lifted || far > 12 ? 5.2 : soon ? 3.4 : sec === "chorus" ? 2.6 : 1.9;
    if (this.pieces.climbing > 0.4 && (this.smokeIn -= dt) <= 0) { // cold smoke pours out from under it
      this.smokeIn = 0.05; const a = Math.random() * Math.PI * 2, r = 2.6;
      for (let i = 0; i < 3; i++) { const w = a + i * 2.1; this.particles.spawn({ x: MARK.x + Math.sin(w) * r, y: this.stage.deckY + 0.2, z: MARK.z + Math.cos(w) * r, vx: Math.sin(w) * 4.5, vy: 0.5 + Math.random(), vz: Math.cos(w) * 4.5, r: 0.05, g: 0.056, b: 0.07, life: 1.9, size: 1.1, gravity: 0.1, drag: 1.7, grow: 2.4 }); }
    }
    this.company.lift = this.pieces.lift;
    this.company.giant = this.pieces.level.giant;
    const solo = this.light === "single" ? 1 : Math.min(0.7, this.pieces.lift / 8);
    this.company.update({ dt, beat: b * half, beats: Math.max(0, Math.min(2, passed)), kick: k, vocal: s.vocal, move, split: this.feeling === "both" ? { hard: this.steps.second, soft: this.steps.soft } : null, heroMove: s.playing ? performs(sec, beatIn, this.rage, this.drops + s.bar - s.sectionBar, this.steps, this.feeling) : "a.stand", heroAt, pace, fly: lifted && this.pieces.lift > 2.5, level: M, flood: this.flood, heat: Math.min(1, this.flames.heat + this.pieces.level.ritual * 0.7),
      strobe: this.strobe, solo, nova: cosmos.glow, snap: jumped });
    this.crowd.carry(this.company.borne);
    this.smoke(dt, b);
    if (this.card && (this.card.left -= dt) <= 0) this.card = null;
    if (big && this.bliss > 0.2 && s.playing && (this.moteIn -= dt) <= 0) { // it hangs in the air over everybody: gold, going up
      this.moteIn = 0.03; const r = Math.random;
      for (let i = 0; i < (this.gentle ? 1 : 3); i++) this.particles.spawn({ x: (r() - 0.5) * 46, y: 0.6 + r() * 3.5, z: 3 + r() * 46, vx: (r() - 0.5) * 0.5, vy: 0.7 + r() * 1.1, vz: (r() - 0.5) * 0.5, r: 0.95 * this.bliss, g: 0.58 * this.bliss, b: 0.2 * this.bliss, life: 4 + r() * 2, size: 0.07 + r() * 0.07, gravity: 0.03, drag: 0.25, grow: 0 });
    }

    // --- moving heads: the light cue says what they're doing, rig.ts says where that points each one
    this.wild.update(t, dt, { level: M, kick: k });
    const n = this.heads.heads.length, ctx = { beat: s.beat, phase: s.beatPhase, kick: k, energy: e, progress, bar: s.bar };
    const slew = 1 - Math.exp(-dt / (this.gentle ? 0.25 : 0.08));
    for (const h of this.heads.heads) {
      const i = h.i, a = this.aims[i], hunting = this.wild.search > 0 && (i === 1 || i === n - 2);
      const q = lamp(hunting ? "search" : this.light, i, n, ctx);
      const aim = hunting ? "crowd" : this.pieces.lift > 1.5 && i % 4 === 1 ? "hero" : q.aim; // a few beams go up with them
      if (aim) {
        const [tx, tz] = aim === "hero" ? [hero.x, hero.z] : searchSpot(i < n / 2 ? 0 : 1, b), y = h.yoke.position;
        const dx = tx - y.x, dy = (aim === "hero" ? hero.y + 1 : 1.6) - y.y, dz = tz - y.z;
        q.pan = Math.atan2(dx, dz); q.tilt = Math.acos(Math.max(-1, Math.min(1, -dy / Math.hypot(dx, dy, dz)))); if (hunting) q.inten = 1.2;
      }
      if (burning) { if (i === 1 || i === n - 2) { q.inten = Math.max(q.inten * fire.rest, fire.lamps * 2.2 / Math.max(0.25, M)); q.white = false; } else q.inten *= fire.rest; }
      if (this.holdFor <= 0) { a.pan += Math.atan2(Math.sin(q.pan - a.pan), Math.cos(q.pan - a.pan)) * slew; a.tilt += (q.tilt - a.tilt) * slew; }
      a.inten += (q.inten * (this.holdFor > 0 ? this.holdFor / 6 : 1) - a.inten) * (1 - Math.exp(-dt / 0.04));
      a.white += ((q.white || hunting ? 1 : 0) - a.white) * slew;
      h.yoke.rotation.order = "YXZ";
      h.yoke.rotation.set(-a.tilt, a.pan * (1 - this.accent * 0.6), 0);
      const col = (h.mat.uniforms.uColor.value as THREE.Color).copy(pal[(i + this.colorStep) % 3]).lerp(WHITE, a.white * 0.85);
      const out = (a.inten + this.accent * 0.3) * (0.55 + this.lightLevel * 0.55) * (1 - this.voidness * (q.aim === "hero" ? 0 : 1));
      h.mat.uniforms.uIntensity.value = out * Math.min(1.2, M) * 0.95;
      h.mat.uniforms.uTime.value = t;
      h.lensMat.color.copy(col).multiplyScalar(0.12 + Math.min(1, out * M));
    }

    // --- lasers: four shapes, all of them over people's heads
    const LC = f.state.laser, shape = this.laserForce > 0 ? "burst" : LC?.kind ?? "off";
    this.laserLevel += ((shape === "off" ? 0 : this.laserForce > 0 ? 1 : 0.35 + (LC?.level ?? 0) * 0.65) - this.laserLevel) * (1 - Math.exp(-dt / 0.15));
    const L = this.laserLevel * M * (1 - this.voidness);
    this.lasers.mat.opacity = Math.min(1, L * (0.55 + 0.35 * k * (shape === "burst" ? 1 : 0.4)));
    this.lasers.mat.color.copy(this.colorStep % 2 ? this.pal.c : LASER);
    const ln = this.lasers.beams.length;
    this.lasers.beams.forEach((beam, i) => {
      const w = i / (ln - 1) - 0.5, a = (i / ln) * Math.PI * 2;
      const [yaw, up] = shape === "sheet" ? [w * 1.9, -0.015 + Math.sin(b * 0.4) * 0.03]
        : shape === "tunnel" ? [Math.cos(a + b * 0.2) * (0.42 - progress * 0.3), -0.12 + Math.sin(a + b * 0.2) * (0.3 - progress * 0.22)]
        : shape === "burst" ? [w * 1.6 + Math.sin(b * 0.78) * 0.35, -0.1 + Math.sin(b * 1.57 + i * 0.45) * 0.13]
        : [w * 1.2 + Math.sin(b * 0.39) * 0.3, -0.1 + Math.sin(b * 0.78) * 0.07];
      beam.rotation.order = "YXZ";
      beam.rotation.set(up, yaw, 0);
      beam.visible = L > 0.01;
    });

    // Strobes, floor wash, haze, sky
    this.strobes.mat.opacity = this.strobe * (1 - this.voidness);
    const wm = this.wash.material as THREE.MeshBasicMaterial;
    wm.color.copy(pal[this.colorStep % 3]);
    wm.opacity = (0.04 + e * 0.07 + k * 0.08 * (sec === "drop" ? 1 : 0.3)) * Math.min(1, M) * (1 - this.voidness);
    this.haze.mat.color.copy(pal[(this.colorStep + 1) % 3]);
    this.haze.mat.opacity = (0.014 + e * 0.012 + this.strobe * 0.025 + this.tension * 0.025 + this.flood * 0.05) * Math.max(0.3, Math.min(1, M));
    this.haze.update(t);
    this.sky.mat.uniforms.uGlow.value = (e * M + (sec === "drop" ? 0.4 : 0)) * (cosmos.sky === "empty" ? 0 : 1);

    // Pyro sparkler fountains along the lip right after a drop
    if (this.gerbTime > 0) {
      this.gerbTime -= dt;
      for (const x of [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45]) gerb(this.particles, x * this.stage.width, this.stage.deckY, this.stage.lipZ + 0.5);
    }

    // Wet stage: glossier under the drop, flames light it up too
    this.wet?.update(t, (0.45 + e * 0.25 + (sec === "drop" ? 0.15 : 0)) * Math.min(1.1, M + this.flames.heat * 0.5));
    this.flames.update(t, dt);
    // The mountain: eyes over the edge in the build, all the way out for the drop, the jaw on the voice
    const there = this.set === "summit", loud = sec === "drop" || sec === "chorus" || this.pieces.level.giant > 0.3, ease = (now: number, to: number, slow: number) => now + (to - now) * (1 - Math.exp(-dt / slow));
    if (s.playing) this.rise = ease(this.rise, there ? (loud ? 1 : sec === "build" ? 0.72 : 0) : 0, loud ? 0.55 : 1.9);
    if (s.playing) this.hands = ease(this.hands, there && loud ? 1 : 0, loud ? 0.8 : 1.4);
    this.jaw = ease(this.jaw, loud ? Math.min(1, s.vocal * 1.1 + k * 0.35) : 0, 0.07);
    if (there) this.sign.update({ beat: b, kick: k, level: Math.min(1.1, M) * (1 - this.voidness * 0.9) });
    this.stage.update({ t, dt, rise: this.rise, hands: this.hands, jaw: this.jaw, map: (loud ? 0.75 : sec === "build" ? 0.6 : 0.3) * (1 - this.voidness), lava: loud ? 1 : sec === "build" ? 0.35 + this.tension * 0.5 : 0.12, beat: b * half, bass: s.bass, kick: k, level: M, heat: Math.min(1, this.flames.heat), flood: this.flood, strobe: this.strobe, fog: (this.scene.fog as THREE.FogExp2).density, dust: this.vice });
    this.band.update({ t, dt, songT: s.t, energy: e, kick: k, sway: Math.sin(s.beat + s.beatPhase), tension: this.tension, level: Math.min(1.15, M + 0.1) * (1 - this.voidness * 0.9), words: this.card ? this.card.words : this.lyrics ? s.words : null, still: this.gentle, away: !this.card && ((there && sec === "drop") || HIGH.some((c) => this.pieces.level[c] > 0.2 || want[c])) }); // on the mountain it makes room for the sign
    if (this.band.impact > 0.98) {
      this.onFeel?.("slam");
      this.crowd.shove(PIT.x, PIT.z);
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; co2(this.particles, PIT.x - 4 + Math.cos(a) * 22, 0.2, 29 + Math.sin(a) * 22); }
    }

    // GPU swarm: drifting motes; a vortex above the stage through the build; burst on the drop
    this.swarm?.update(t, dt * (1 - this.bullet * 0.95), {
      vortex: sec === "build" ? Math.max(progress * progress, this.tension) : 0,
      energy: e, a: this.pal.a, b: this.pal.b,
      alpha: (0.3 + e * 0.45 + (sec === "build" ? progress * 0.3 : 0)) * Math.min(1, M + 0.2),
    });

    // Crowd, particles, confetti (slowed to a crawl in bullet-time)
    const slow = 1 - this.bullet * 0.92;
    const fdt = dt * slow;
    this.crowd.update({
      t, dt, beat: (this.bullet > 0.5 ? this.frozenBeat : b) * half, beats: Math.max(0, Math.min(2, passed)),
      glow: Math.min(1.2, M) * (this.surreal && sec === "drop" && !this.blown && s.sectionBar >= 2 && s.sectionBar < 6 ? fieldPulse(b) : 1) * (0.6 + e * 0.95) * (1 - this.voidness * 0.8) + cosmos.glow * 0.7, flood: this.flood, heat: Math.min(1, this.flames.heat + this.wild.heat * 0.35 + this.pieces.level.ritual * 0.4), strobe: this.strobe, fog: (this.scene.fog as THREE.FogExp2).density * 1.6,
    });
    this.fireworks.update(fdt);
    this.particles.update(fdt);
    this.confetti.update(fdt, t);

    this.crowd.vice = this.vice;
    if (this.crowd.toysUp > 0.4) for (const [x, y, z] of this.crowd.flares) if (Math.random() < dt * 7) this.particles.spawn({ x: x + (Math.random() - 0.5) * 0.3, y, z, vx: 0.5 + Math.random() * 0.5, vy: 1.1 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.4, r: 0.16, g: 0.018, b: 0.012, life: 3.2, size: 0.5, gravity: 0.1, drag: 0.7, grow: 2.2 });
    if (this.ride === "watch") this.watchCamera(s, dt); else { this.psyche.fish = 0; Object.assign(this.psyche.join, { keep: false, ghost: 0, veil: 0, blur: 0 }); this.yourCamera(s, dt); }
    this.crowd.sort(this.camera);

    // --- what happens to the picture
    const P = this.psyche;
    for (const x of ["trails", "kaleido", "melt", "glitch", "vhs", "thermal", "fisheye", "blackhole"] as const) P.want[x] = 0;
    if (big) for (const { cue, u } of f.active) if (cue.lane === "fx") P.want[cue.kind as "trails"] = cue.level * Math.min(1, (1 - u) * 6);
    if (big && !this.gentle) P.want.trails = Math.max(P.want.trails ?? 0, this.bliss * (0.2 - this.fury * 0.08)); // it runs together when it opens
    if (this.high > 0.02) {
      const w = this.high * (0.75 + 0.25 * Math.sin(b * 0.39)), more = (x: "trails" | "melt" | "kaleido", v: number) => { P.want[x] = Math.max(P.want[x] ?? 0, v); };
      more("trails", w * 0.75); more("melt", w * 0.5); if (this.high > 0.7) more("kaleido", (this.high - 0.7) * 0.6);
    }
    { // the hole hangs over the stage: where that is in this shot, or the middle if you are looking the other way
      const at = this.where.set(0, this.set === "summit" ? 12 : 15, -8).project(this.camera), seen = at.z < 1 && Math.abs(at.x) < 0.7 && Math.abs(at.y) < 0.7;
      P.holeAt.set(seen ? at.x * 0.5 + 0.5 : 0.5, seen ? at.y * 0.5 + 0.5 : 0.56);
    }
    P.white = hit.white; P.ink = Math.max(hit.ink, burning ? fire.ink * 0.9 : 0);
    if (burning) P.inkColour.setRGB(1, 0.09, 0.03); else { const h = { h: 0, s: 0, l: 0 }; this.pal.a.getHSL(h); P.inkColour.setHSL(h.h, 1, 0.5); }
    P.tick(dt, t, b, k, real);

    // keep colour in the drop: bloom glows, it does not white out
    this.bloom.strength = 0.45 + e * 0.2 + (sec === "drop" ? k * 0.15 : 0) + this.strobe * 0.15;
    if (this.lens) {
      const lu = this.lens.uniforms;
      lu.uTime.value = t;
      lu.uAberr.value = this.gentle ? 0 : (sec === "drop" ? 0.008 + k * 0.012 : 0.005) + this.punch * 0.03;
      lu.uVignette.value = 0.85 + this.tension * 0.3;
      lu.uGrain.value = 0.02;
      lu.uFlash.value = this.punch > 0.9 && !this.gentle ? (this.punch - 0.9) * 2 : 0;
      lu.uWarm.value = this.flames.heat * 0.12 * M;
    }
    this.guard.enabled = this.photosafe; this.guard.tick(dt);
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

  /** The cameras round the site, cut by the show or picked by hand. Every angle is a function in cameras.ts. */
  private watchCamera(s: ShowState, dt: number): void {
    const { camera } = this, t = this.time, calm = this.gentle, drop = s.section === "drop";
    const cue = this.now.state.camera, shot = this.onAir, id = this.shot === "auto" ? `${cue?.id}${shot}` : shot;
    if (id !== this.cutId) { this.cutId = id; this.cutAt = t; }
    const since = this.shot === "auto" && this.show && cue ? Math.max(0, s.t - cue.t) : t - this.cutAt;
    // something is always going on somewhere, but nothing takes the camera off the performer while they are going up
    const c = this.company, extra = this.shot === "auto" && shot !== "soar" ? moment({ acting: c.acting, invasion: c.invaded, leap: c.leaping, plunge: c.plunging, hero: c.hero, gentle: calm }) : null;
    const seed = cue ? Math.round(cue.t * 3) : 0, key = extra ? extra.id : id, at = t - since;
    // the crew that has just settled is the one that stays longest; if it does leave, go with it
    if (key !== this.viewKey) { this.crewNo = (Math.max(0, Math.floor(this.beatNow / TURN)) + 2) % CREWS; for (let i = 1; i < CREWS && this.pieces.lift > 1 && Math.abs(c.crew(this.crewNo).x) < 4; i++) this.crewNo = (this.crewNo + 1) % CREWS; /* not the one behind the platform while it is up */ this.crewSpot = c.crew(this.crewNo); }
    const q = c.crew(this.crewNo), near = 1 - Math.exp(-dt / 0.5); this.crewSpot.x += (q.x - this.crewSpot.x) * near; this.crewSpot.z += (q.z - this.crewSpot.z) * near;
    // how this camera becomes the next one; until the join is made, keep looking through the old one
    const look = () => view(shot, { since: this.time - at, beat: s.beat, phase: s.beatPhase, energy: s.energy, hero: this.company.hero, seed, gentle: calm, tall: camera.aspect < 0.8, crew: this.crewSpot });
    if (key !== this.viewKey) { this.viewKey = key; this.before = this.through; }
    const now = extra ?? look(), last = this.lastView; this.through = extra ? () => last : look;
    const join = this.cutter.step(key, this.shot !== "auto" || extra || !s.playing ? "cut" : cutStyle({ section: s.section, first: s.sectionBar < 1, energy: s.energy, seed, gentle: calm }), dt);
    const v = join.shot === key ? now : this.before() ?? now; this.lastView = v;
    Object.assign(this.psyche.join, { keep: join.keep, ghost: join.ghost, veil: join.veil, blur: join.blur });
    this.riding = 0;
    this.punch *= Math.pow(0.5, dt / 0.6);
    this.kickNudge *= Math.pow(0.5, dt / 0.12);
    this.psyche.fish = v.fish;
    camera.position.set(...v.pos);
    this.look.set(...v.look);
    this.crowd.you(v.among ? { x: v.pos[0], z: v.pos[2], room: 0.9, lift: 0 } : null);
    // a person is holding it: slow drift, plus a knock on the kick
    this.jolt *= Math.exp(-dt / 0.12);
    const w = v.shake, knock = calm ? 0 : this.jolt * 0.05 + (drop ? s.kick * (0.03 + w * 0.8) : 0) + this.band.impact * 0.3;
    camera.position.x += (Math.sin(t * 1.7) + Math.sin(t * 3.1 + 1) * 0.5) * w + (Math.random() - 0.5) * knock;
    camera.position.y += (Math.sin(t * 2.3 + 2) + Math.sin(t * 4.1) * 0.4) * w * 0.7 + (Math.random() - 0.5) * knock;
    if (v.among && !calm) camera.position.y += Math.pow(Math.max(0, Math.sin(s.beatPhase * Math.PI)), 2) * (0.04 + s.energy * 0.1) * (drop ? 1.6 : 1) - this.crowd.crouch * 0.6;
    this.fwd.subVectors(this.look, camera.position).normalize();
    camera.position.addScaledVector(this.fwd, (calm ? 0.05 : v.fov < 20 ? 0 : 0.22) * this.kickNudge);
    camera.fov = v.fov * (1 - this.punch * (calm ? 0.05 : 0.16) - this.tension * (calm ? 0.05 : 0.12));
    // bullet-time: swing round the stage while everything hangs in the air
    if (this.bullet > 0.01 && !calm) {
      this.bulletAngle += dt * 0.5 * this.bullet;
      const off = camera.position.clone().sub(this.look);
      off.applyAxisAngle(UP, this.bulletAngle);
      camera.position.copy(this.look).add(off);
    } else this.bulletAngle = 0;
    if (this.bullet > 0 && s.section !== "build") this.bullet = 0;
    camera.updateProjectionMatrix();
    camera.lookAt(this.look);
    if (join.swing) camera.rotateY(join.swing);
    camera.rotateZ(v.roll);
    this.camFrom.copy(camera.position);
    this.camQ.copy(camera.quaternion);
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
    this.band.dispose(); this.sign.dispose();
    this.screens.dispose();
    this.company.dispose(); this.crowd.dispose(); this.stage.dispose();
    this.psyche.dispose();
    this.swarm?.dispose();
    this.composer.dispose(); this.guard.dispose();
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
    });
  }
}
