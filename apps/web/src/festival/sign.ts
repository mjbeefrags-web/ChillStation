/** The sign on top of the rig: the album's name in heavy letters, every one its own colour, each outlined in light bulbs that run with the beat. */
import * as THREE from "three";

const COLOURS = ["#ff3a2f", "#ffb21a", "#22c96b", "#1d9bff", "#ff5cab", "#ffe14d", "#8a5cff"], H = 256, TALL = 5.4, WIDEST = 34, DEPTH = 7;

export class Sign {
  readonly group = new THREE.Group();
  private text = "";
  private mats: THREE.ShaderMaterial[] = [];
  private u = { uB: { value: 0 }, uKick: { value: 0 }, uLevel: { value: 1 }, uWide: { value: 1 } };
  constructor() { this.group.position.set(0, 25.6, 0.9); this.group.visible = false; }

  say(text: string): void { if (text !== this.text) { this.text = text; this.draw(); } }
  /** Once the font is in. */
  refresh(): void { if (this.text) this.draw(); }

  private draw(): void {
    this.clear();
    const paint = document.createElement("canvas"), c = paint.getContext("2d"); if (!c) return;
    const font = `900 ${H * 0.86}px "Anybody", Impact, system-ui, sans-serif`; c.font = font;
    const letters = [...this.text], gap = H * 0.06, widths = letters.map((l) => (l === " " ? H * 0.3 : c.measureText(l).width)), wide = Math.ceil(widths.reduce((a, b) => a + b + gap, 0) + H * 0.3);
    const canvas = () => { const k = document.createElement("canvas"); k.width = wide; k.height = H; const g = k.getContext("2d")!; g.font = font; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineCap = "round"; return { k, g }; };
    const face = canvas(), bulbs = canvas(); let x = H * 0.15, n = 0;
    letters.forEach((l, i) => {
      if (l !== " ") {
        const y = H * 0.53 + (n % 2 ? 1 : -1) * H * 0.02;
        face.g.fillStyle = face.g.strokeStyle = COLOURS[n++ % COLOURS.length]; face.g.lineWidth = 12; face.g.strokeText(l, x, y); face.g.fillText(l, x, y);
        bulbs.g.strokeStyle = "#fff"; bulbs.g.lineWidth = 9; bulbs.g.setLineDash([0, 21]); bulbs.g.strokeText(l, x, y);
      }
      x += widths[i] + gap;
    });
    const map = new THREE.CanvasTexture(face.k), lamps = new THREE.CanvasTexture(bulbs.k), w = Math.min(WIDEST, (wide / H) * TALL), geo = new THREE.PlaneGeometry(w, (w * H) / wide); this.u.uWide.value = w;
    for (let k = 0; k < DEPTH; k++) {
      const front = k === DEPTH - 1, mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...this.u, tFace: { value: map }, tBulbs: { value: lamps }, uFront: { value: front ? 1 : 0 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform sampler2D tFace, tBulbs; uniform float uB, uKick, uLevel, uFront, uWide; varying vec2 vUv;
          void main() { vec4 f = texture2D(tFace, vUv); if (f.a < 0.5) discard; float lamp = texture2D(tBulbs, vUv).a * uFront, run = 0.45 + 0.55 * step(0.5, fract(vUv.x * uWide * 0.35 + vUv.y * 1.5 - uB));
            gl_FragColor = vec4((f.rgb * mix(0.14, 0.50 + uKick * 0.22, uFront) + vec3(1.0, 0.86, 0.60) * lamp * run * 1.7) * uLevel, 1.0); }` });
      const m = new THREE.Mesh(geo, mat); m.position.z = (k - DEPTH + 1) * 0.13; m.layers.enable(1); this.group.add(m); this.mats.push(mat);
    }
  }

  update(o: { beat: number; kick: number; level: number }): void { this.u.uB.value = o.beat; this.u.uKick.value = o.kick; this.u.uLevel.value = Math.max(0.05, o.level); }

  private clear(): void {
    const [m] = this.mats; if (m) { (m.uniforms.tFace.value as THREE.Texture).dispose(); (m.uniforms.tBulbs.value as THREE.Texture).dispose(); }
    for (const o of this.group.children) { (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); }
    this.group.clear(); this.mats = [];
  }
  dispose(): void { this.clear(); }
}
