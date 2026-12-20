/* Mockup festival background: a simulated show at 124 BPM (no audio needed).
   Sections loop: build (8 bars) -> DROP (8 bars) -> break (4 bars).
   Usage: <canvas id="fest"></canvas> then Fest.start({ canvas, dim, palette }).
   Exposes Fest.state = { beat, bar, section, energy, kick } for the page to use. */
(function () {
  const BPM = 124, BEAT = 60 / BPM;
  const SECTIONS = [["build", 8], ["drop", 8], ["break", 4]];
  const LOOP = SECTIONS.reduce((a, s) => a + s[1], 0);
  const state = { beat: 0, bar: 0, section: "build", energy: 0.4, kick: 0, playing: true, toDrop: 0 };
  let cvs, ctx, W, H, dpr, opts, t0 = performance.now(), paused = 0, pausedAt = 0;
  let crowd = [], confetti = [], sparks = [], lastBeat = -1, lastSection = "";

  function palette() { return opts.palette || ["#7a4dff", "#ff4fa3", "#ffb45e"]; }
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, opts.lite ? 1 : 1.5);
    W = cvs.clientWidth; H = cvs.clientHeight;
    cvs.width = W * dpr; cvs.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    crowd = [];
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const n = Math.ceil(W / (14 + r * 6)) + 4;
      for (let i = 0; i < n; i++) crowd.push({
        x: (i / n) * (W + 60) - 30 + (Math.random() - .5) * 12, row: r,
        s: 0.55 + r * 0.22 + Math.random() * 0.12, ph: Math.random() * Math.PI * 2,
        hands: Math.random() < .55, lag: Math.random() * .12,
      });
    }
  }
  function sectionAt(bar) {
    let b = bar % LOOP;
    for (const [name, len] of SECTIONS) { if (b < len) return { name, into: b, len }; b -= len; }
  }
  function burst(n, y) {
    const p = palette();
    for (let i = 0; i < n; i++) confetti.push({
      x: Math.random() * W, y: y ?? -10, vx: (Math.random() - .5) * 60, vy: 40 + Math.random() * 120,
      r: Math.random() * Math.PI, vr: (Math.random() - .5) * 8, c: p[i % p.length], life: 6,
    });
  }
  function pyro() {
    for (const fx of [.12, .3, .7, .88]) for (let i = 0; i < 40; i++) sparks.push({
      x: W * fx, y: H * .62, vx: (Math.random() - .5) * 90, vy: -260 - Math.random() * 260, life: 1 + Math.random() * .6,
    });
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = 1 / 60;
    const t = state.playing ? (now - t0 - paused) / 1000 : (pausedAt - t0 - paused) / 1000;
    const beatF = t / BEAT, beatI = Math.floor(beatF), phase = beatF - beatI;
    const bar = Math.floor(beatI / 4), sec = sectionAt(bar);
    state.beat = beatI; state.bar = bar; state.section = sec.name;
    state.toDrop = sec.name === "build" ? (sec.len - sec.into) : 0;
    const buildRamp = sec.name === "build" ? (sec.into + (beatI % 4 + phase) / 4) / sec.len : 0;
    const targetE = !state.playing ? .15 : sec.name === "drop" ? 1 : sec.name === "build" ? .35 + buildRamp * .45 : .25;
    state.energy += (targetE - state.energy) * .05;
    const kickOn = state.playing && (sec.name !== "break" || beatI % 2 === 0) && !(sec.name === "build" && sec.into === sec.len - 1 && beatI % 4 >= 2);
    state.kick = kickOn ? Math.pow(1 - phase, 3) : state.kick * .9;
    if (state.playing && beatI !== lastBeat) {
      lastBeat = beatI;
      if (sec.name !== lastSection && sec.name === "drop") { burst(opts.lite ? 60 : 160); pyro(); }
      lastSection = sec.name;
    }
    draw(t, phase, sec, buildRamp);
    for (const el of document.querySelectorAll("[data-live]")) {
      el.style.setProperty("--kick", state.kick.toFixed(3));
      el.style.setProperty("--energy", state.energy.toFixed(3));
    }
    window.dispatchEvent(new CustomEvent("fest", { detail: state }));
  }

  function draw(t, phase, sec, ramp) {
    const [c1, c2, c3] = palette(), e = state.energy, k = state.kick;
    const blackout = sec.name === "build" && sec.into === sec.len - 1 && state.beat % 4 >= 2;
    // sky
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#07050d"); g.addColorStop(.55, mix(c1, "#07050d", .78)); g.addColorStop(1, "#0b0814");
    ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stars
    ctx.fillStyle = "rgba(255,255,255,.5)";
    for (let i = 0; i < 70; i++) { const x = (i * 97.3) % W, y = (i * 53.7) % (H * .4); ctx.globalAlpha = .2 + .3 * Math.sin(t + i); ctx.fillRect(x, y, 1.2, 1.2); }
    ctx.globalAlpha = 1;
    const stageY = H * .62, cx = W / 2, sw = Math.min(W * .62, 980);
    // LED wall
    const lw = sw * .56, lh = H * .26, lx = cx - lw / 2, ly = stageY - lh - H * .08;
    const lg = ctx.createLinearGradient(lx, ly, lx + lw, ly + lh);
    lg.addColorStop(0, c1); lg.addColorStop(.5 + .3 * Math.sin(t * .6), c2); lg.addColorStop(1, c3);
    ctx.globalAlpha = blackout ? .08 : .35 + e * .55; ctx.fillStyle = lg; ctx.fillRect(lx, ly, lw, lh);
    // LED dots
    ctx.globalAlpha = .25; ctx.fillStyle = "#000";
    for (let y = ly; y < ly + lh; y += 6) ctx.fillRect(lx, y, lw, 2);
    for (let x = lx; x < lx + lw; x += 6) ctx.fillRect(x, ly, 2, lh);
    // waveform on wall
    ctx.globalAlpha = blackout ? 0 : .8; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const x = lx + (i / 60) * lw; const y = ly + lh / 2 + Math.sin(i * .5 + t * 6) * lh * .3 * e * (.4 + k); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); ctx.globalAlpha = 1;
    // truss
    ctx.strokeStyle = "#2a2536"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx - sw / 2, stageY); ctx.lineTo(cx - sw / 2, ly - 40); ctx.lineTo(cx + sw / 2, ly - 40); ctx.lineTo(cx + sw / 2, stageY); ctx.stroke();
    ctx.fillStyle = "#120f1a"; ctx.fillRect(cx - sw / 2 - 20, stageY, sw + 40, 18);
    // beams
    ctx.globalCompositeOperation = "lighter";
    const nb = opts.lite ? 6 : 10;
    for (let i = 0; i < nb; i++) {
      const bx = cx - sw / 2 + (i + .5) * (sw / nb), by = ly - 40;
      let ang;
      if (sec.name === "drop") ang = Math.sin(t * 2.2 + i * .7) * .7;
      else if (sec.name === "build") ang = (i - nb / 2 + .5) / nb * (1.4 - ramp * 1.3);
      else ang = Math.sin(t * .4 + i) * .35;
      const len = H * 1.1, wid = 40 + e * 60;
      const a = blackout ? 0 : (.05 + e * .16) * (sec.name === "drop" ? .7 + k * .6 : 1);
      const col = i % 2 ? c2 : c1;
      const bg = ctx.createLinearGradient(bx, by, bx, by + len);
      bg.addColorStop(0, rgba(col, a * 2.2)); bg.addColorStop(1, rgba(col, 0));
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.PI + ang);
      ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.lineTo(wid, len); ctx.lineTo(-wid, len); ctx.fill();
      ctx.restore();
    }
    // lasers (drop only)
    if (sec.name === "drop" && !opts.lite) {
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 14; i++) {
        const a = -Math.PI / 2 + (i - 6.5) * .14 + Math.sin(t * 1.5) * .3;
        ctx.strokeStyle = rgba(c3, .25 + k * .5);
        ctx.beginPath(); ctx.moveTo(cx, ly - 40); ctx.lineTo(cx + Math.cos(a + Math.PI) * W, ly - 40 - Math.sin(a + Math.PI) * W * .2 + H * .5); ctx.stroke();
      }
    }
    // floor glow
    const fg = ctx.createRadialGradient(cx, stageY + 40, 10, cx, stageY + 40, W * .6);
    fg.addColorStop(0, rgba(c2, .12 + k * .22 * e)); fg.addColorStop(1, rgba(c2, 0));
    ctx.fillStyle = fg; ctx.fillRect(0, stageY - 100, W, H);
    ctx.globalCompositeOperation = "source-over";
    // sparks (pyro)
    ctx.fillStyle = "#ffcf7a";
    sparks = sparks.filter((s) => (s.life -= dt) > 0);
    for (const s of sparks) { s.vy += 420 * dt; s.x += s.vx * dt; s.y += s.vy * dt; ctx.globalAlpha = Math.min(1, s.life); ctx.fillRect(s.x, s.y, 2.5, 2.5); }
    ctx.globalAlpha = 1;
    // crowd
    for (const p of crowd) {
      const y0 = H - 10 - (4 - p.row) * H * .045 - p.row * 2;
      const bob = state.playing ? Math.pow(Math.max(0, Math.sin((phase - p.lag) * Math.PI)), 2) * (4 + e * 10) * p.s : 0;
      const jump = sec.name === "drop" ? k * 10 * p.s : 0;
      const y = y0 - bob - jump, s = p.s * 1.3;
      ctx.fillStyle = mix("#05040a", c1, .08 + p.row * .03);
      ctx.beginPath(); ctx.arc(p.x, y - 22 * s, 6 * s, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.roundRect(p.x - 9 * s, y - 15 * s, 18 * s, 40 * s, 6 * s); ctx.fill();
      const up = sec.name === "drop" || (sec.name === "build" && ramp > .5);
      if (p.hands && up) {
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 3 * s;
        const sway = Math.sin(t * 4 + p.ph) * 4;
        ctx.beginPath(); ctx.moveTo(p.x - 6 * s, y - 12 * s); ctx.lineTo(p.x - 10 * s + sway, y - 38 * s);
        ctx.moveTo(p.x + 6 * s, y - 12 * s); ctx.lineTo(p.x + 10 * s + sway, y - 38 * s); ctx.stroke();
      }
    }
    // confetti
    confetti = confetti.filter((c) => (c.life -= dt) > 0 && c.y < H + 20);
    for (const c of confetti) {
      c.x += (c.vx + Math.sin(t * 3 + c.r) * 30) * dt; c.y += c.vy * dt * .6; c.r += c.vr * dt;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = c.c; ctx.fillRect(-4, -2, 8, 4); ctx.restore();
    }
    // haze + dim layer for UI readability
    if (opts.dim) { ctx.fillStyle = `rgba(6,5,10,${opts.dim})`; ctx.fillRect(0, 0, W, H); }
  }

  function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function rgba(c, a) { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; }
  function mix(a, b, w) { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(v * w + y[i] * (1 - w))).join(",")})`; }

  window.Fest = {
    state,
    start(o) {
      opts = Object.assign({ dim: 0, lite: false }, o); cvs = o.canvas; ctx = cvs.getContext("2d");
      addEventListener("resize", resize); resize(); requestAnimationFrame(frame);
    },
    setDim(d) { opts.dim = d; },
    setPalette(p) { opts.palette = p; },
    toggle() {
      state.playing = !state.playing;
      if (state.playing) paused += performance.now() - pausedAt; else pausedAt = performance.now();
      return state.playing;
    },
  };
})();
