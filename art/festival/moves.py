"""Every move at the festival. A move is a loop measured in beats: STEP frames a beat, so at 24 frames a second it plays at 120 BPM
in Blender, and in Festi at whatever tempo the song has. The kick lands on whole beats.

Each function gets t (beats, one value a frame) and describes the body: hips, spine, head, where the hands and feet are.
hL/hR = hand from the shoulder (out, forward, up). fL/fR = foot (out, forward, up)."""
import numpy as np

STEP = 12
W = 2 * np.pi
sin, cos, clip = np.sin, np.cos, np.clip


def on(t, k=1.6): return (0.5 + 0.5 * cos(W * t)) ** k            # 1 on the beat
def off(t, k=1.6): return (0.5 - 0.5 * cos(W * t)) ** k           # 1 between beats
def lr(t): return cos(np.pi * t)                                  # +1 on even beats, -1 on odd
def tri(x): return np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
def pulse(p, a, b, c, d): return tri((p - a) / (b - a)) * (1 - tri((p - c) / (d - c)))
def slow(t, n, ph=0.0, beats=8): return sin(W * t * n / beats + ph)  # n whole waves in the loop, so it still joins up
def step2(t): return np.where(np.floor(t) % 2 == 0, 1.0, -1.0)


def hop(t, h=0.24, contact=0.36):
    """A jump on every beat: feet leave after the crouch and land on the next kick."""
    p = t % 1.0; u = clip((p - contact) / (1 - contact), 0, 1); air = 4 * u * (1 - u) * h
    dip = np.where(p < contact, sin(np.pi * p / contact), 0.0)
    return air, dip, u


def lag(v, T, k=0.35, d=0.5):
    """Follow-through: hands, head and coat arrive a little late and run slightly past. Loops cleanly."""
    v = np.broadcast_to(np.asarray(v, float), (T,)).copy()
    if np.ptp(v) < 1e-6: return v
    x, u = v[0], 0.0; out = v.copy()
    for turn in range(4):
        for i in range(T): u = u * d + (v[i] - x) * k; x += u; out[i] = x
    return out


def both(**k): return {f"{n[:-1]}{s}" if n.endswith("_") else n: v for n, v in k.items() for s in ("LR" if n.endswith("_") else "L")}


# ------------------------------------------------------------------ dancers: sharp, together

def still(t): b = slow(t, 2); return dict(hip=(0.03, 0, -0.02 + 0.004 * b), roll=0.04, bend=0.03 + 0.012 * b, side=-0.05, hp=0.16, fL=(0.15, 0.05, 0), fR=(0.17, -0.05, 0), hL=(0.10, 0.06, -0.49 + 0.004 * b), hR=(0.10, 0.06, -0.49 + 0.004 * b), wL=(0.25, 0, 0), wR=(0.25, 0, 0))


def bounce(t):
    s, d = lr(t), on(t); return dict(hip=(0.075 * s, 0.02 * d, -0.055 - 0.105 * d), roll=0.07 * s, yaw=0.10 * s, pitch=0.05 + 0.05 * d, bend=0.10 + 0.13 * d, twist=-0.34 * s, side=-0.10 * s, hp=0.10 + 0.22 * d, hy=0.2 * s,
        hL=(0.16 + 0.05 * s, 0.26 + 0.13 * s, -0.20 + 0.14 * s - 0.09 * d), hR=(0.16 - 0.05 * s, 0.26 - 0.13 * s, -0.20 - 0.14 * s - 0.09 * d), eL=(0.9, -0.3, -0.5), eR=(0.9, -0.3, -0.5), wL=(0.35, 0, 0), wR=(0.35, 0, 0),
        fL=(0.21, 0.03, 0), fR=(0.21, 0.03, 0), fpL=0.35 * clip(-s, 0, 1) * off(t), fpR=0.35 * clip(s, 0, 1) * off(t))


def stomp(t):
    p = t % 1; k = step2(t); up = pulse(p, 0.25, 0.62, 0.70, 0.98); L, R = up * (k < 0), up * (k > 0); d = on(t, 2.6)
    return dict(hip=(0.06 * lr(t), 0, -0.10 - 0.07 * d + 0.05 * up), roll=0.10 * lr(t), pitch=0.10 + 0.08 * d, bend=0.16 + 0.22 * d - 0.12 * up, twist=0.30 * k * up, hp=0.05 + 0.28 * d,
        hL=(0.16, 0.20 + 0.25 * R, -0.16 + 0.62 * R - 0.20 * d), hR=(0.16, 0.20 + 0.25 * L, -0.16 + 0.62 * L - 0.20 * d), eL=(1, -0.1, -0.5), eR=(1, -0.1, -0.5), wL=(0.5, 0, 0), wR=(0.5, 0, 0),
        fL=(0.23, 0.10 * L, 0.36 * L), fR=(0.23, 0.10 * R, 0.36 * R), fpL=0.35 * L, fpR=0.35 * R, tails=(0.2 * d, 0.1 + 0.2 * up, 0.15 * d))


def headbang(t):
    d = on(t, 1.3); return dict(hip=(0.03 * lr(t), -0.10 - 0.05 * d, -0.17 - 0.09 * d), pitch=0.28 + 0.26 * d, bend=0.18 + 0.38 * d, twist=0.12 * lr(t), hp=-0.25 + 0.95 * d, hy=0.18 * slow(t, 2),
        hL=(0.22, 0.10 + 0.10 * d, -0.42 + 0.03 * d), hR=(0.22, 0.10 + 0.10 * d, -0.42 + 0.03 * d), wL=(0.5, 0, 0), wR=(0.5, 0, 0), fL=(0.24, 0.17, 0), fR=(0.24, -0.17, 0), fyR=0.35)


def wave(t):
    a = W * t / 4; u, d = sin(a), on(t); return dict(hip=(0.10 * u, 0, -0.05 - 0.05 * d), roll=0.12 * u, twist=0.28 * cos(a), side=0.24 * u, hp=0.05 + 0.08 * d, hr=-0.15 * u, hy=0.3 * u,
        hL=(0.38 + 0.08 * u, 0.12, 0.02 + 0.40 * u), hR=(0.38 - 0.08 * u, 0.12, 0.02 - 0.40 * u), eL=(0.3, -0.5, -0.9), eR=(0.3, -0.5, -0.9), wL=(0, 0.5 * cos(a), 0), wR=(0, -0.5 * cos(a), 0), fL=(0.20, 0, 0), fR=(0.20, 0, 0), fpL=0.3 * clip(-u, 0, 1), fpR=0.3 * clip(u, 0, 1))


def reach(t):
    s, d = slow(t, 2), on(t); return dict(hip=(0.04 * s, 0.05, -0.02 - 0.05 * d), pitch=-0.08, bend=-0.20 + 0.04 * d, side=0.10 * s, hp=-0.38, hr=0.1 * s, hL=(0.10 - 0.05 * s, 0.14 + 0.05 * s, 0.48), hR=(0.10 + 0.05 * s, 0.14 - 0.05 * s, 0.50), eL=(0.9, -0.1, 0), eR=(0.9, -0.1, 0), wL=(-0.3, 0.2 * s, 0), wR=(-0.3, 0.2 * s, 0), fL=(0.16, 0.10, 0), fR=(0.16, -0.10, 0), fpR=0.35)


def robot(t):
    """Eight held shapes, one a beat, snapped between."""
    r = np.random.default_rng(11); n = 8; q = np.floor(t).astype(int) % n; e = tri((t % 1) / 0.28)
    def seq(lo, hi): v = r.uniform(lo, hi, n); return v[q - 1] + (v[q] - v[q - 1]) * e
    return dict(hip=(seq(-0.07, 0.07), 0, seq(-0.14, -0.03)), yaw=seq(-0.25, 0.25), twist=seq(-0.4, 0.4), side=seq(-0.12, 0.12), bend=seq(0.0, 0.18), hy=seq(-0.6, 0.6), hp=seq(-0.1, 0.25),
        hL=(seq(0.12, 0.40), seq(0.05, 0.36), seq(-0.35, 0.36)), hR=(seq(0.12, 0.40), seq(0.05, 0.36), seq(-0.35, 0.36)), eL=(1, -0.2, seq(-0.8, 0.8)), eR=(1, -0.2, seq(-0.8, 0.8)), wL=(seq(-0.7, 0.7), 0, 0), wR=(seq(-0.7, 0.7), 0, 0), fL=(0.21, 0.05, 0), fR=(0.21, -0.05, 0))


def circle(t):
    """The low prowl round a ring."""
    p = t % 1; k = step2(t); up = pulse(p, 0.1, 0.45, 0.6, 0.95); L, R = up * (k < 0), up * (k > 0); u = slow(t, 2)
    return dict(hip=(0.05 * lr(t), 0, -0.20 - 0.05 * on(t)), pitch=0.28, bend=0.26, twist=0.24 * lr(t), roll=0.06 * lr(t), side=0.14, hp=-0.28, hy=0.5, hL=(0.42, 0.18 + 0.1 * u, -0.05 + 0.14 * u), hR=(0.40, 0.10 - 0.1 * u, -0.16 - 0.12 * u), eL=(0.4, -0.6, -0.8), eR=(0.4, -0.6, -0.8),
        fL=(0.22 - 0.05 * lr(t), 0.10 * lr(t + 0.5), 0.17 * L), fR=(0.22 + 0.05 * lr(t), -0.10 * lr(t + 0.5), 0.17 * R), fpL=0.4 * L, fpR=0.4 * R)


def jump(t):
    air, dip, u = hop(t, 0.34); fl = np.where(u > 0, sin(np.pi * u), 0); return dict(hip=(0, 0, air - 0.03 - 0.20 * dip), pitch=0.02 + 0.12 * dip, bend=0.02 + 0.18 * dip - 0.10 * fl, hp=-0.12 + 0.25 * dip,
        hL=(0.13 + 0.05 * dip, 0.16, 0.44 - 0.16 * dip), hR=(0.13 + 0.05 * dip, 0.16, 0.44 - 0.16 * dip), eL=(1, 0, -0.2), eR=(1, 0, -0.2), wL=(0.4, 0, 0), wR=(0.4, 0, 0), fL=(0.17, -0.10 * fl, air * 1.0 + 0.10 * fl), fR=(0.17, -0.06 * fl, air * 1.0 + 0.06 * fl), fpL=0.7 * fl, fpR=0.6 * fl, tails=(0.5 * fl, 0.4 * fl, 0.5 * fl))


def float_(t):
    s, c = slow(t, 1), slow(t, 1, 1.6); return dict(hip=(0, 0, 0.9 + 0.12 * s), pitch=-0.35 + 0.08 * c, roll=0.10 * c, bend=-0.22, side=0.12 * s, hp=-0.45, hL=(0.42, 0.02 + 0.08 * c, 0.10 + 0.10 * s), hR=(0.42, 0.02 - 0.08 * c, 0.06 + 0.10 * c), eL=(0.2, -0.8, -0.6), eR=(0.2, -0.8, -0.6), wL=(-0.4, 0.2 * s, 0), wR=(-0.4, 0.2 * c, 0),
        fL=(0.13, -0.16 + 0.05 * s, 0.86 + 0.12 * s), fR=(0.12, -0.30 + 0.05 * c, 0.98 + 0.12 * s), fpL=0.9, fpR=1.0, tails=(0.3, 0.3, 0.45 + 0.1 * s))


def kneel(t):
    s = slow(t, 2); return dict(hip=(0, 0.10, -0.50), pitch=0.10, bend=0.34 + 0.10 * s, hp=0.42 + 0.10 * s, side=0.05 * s, hL=(0.10, 0.30, -0.28), hR=(0.13, 0.22, -0.34), fL=(0.16, 0.36, 0), fR=(0.14, -0.40, 0.03), fpR=1.0, tails=(0.2, 0.15, 0.2))


# ------------------------------------------------------------------ the artist: one hand has the microphone, the rest is his

def a_stand(t):
    b, s = slow(t, 2), slow(t, 1); return dict(hip=(0.05, 0, -0.03 + 0.005 * b), roll=0.06, side=-0.08, bend=0.06 + 0.015 * b, twist=0.10 * s, hp=0.10 + 0.05 * slow(t, 3), hy=0.22 * s, micR=1.0, eR=(0.35, 0.0, -1.0), hL=(0.12, 0.05, -0.48), wL=(0.2, 0, 0), fL=(0.17, 0.10, 0), fR=(0.17, -0.06, 0), fyR=0.35)


def a_rage(t):
    """The bounce: knees, back leg pumping, free hand cutting down on the kick."""
    s, d = lr(t), on(t); f = off(t, 1.2); return dict(hip=(0.07 * s, 0.05 * d, -0.09 - 0.13 * d), roll=0.08 * s, yaw=0.16 * s, pitch=0.12 + 0.10 * d, bend=0.16 + 0.20 * d, twist=-0.24 * s, hp=-0.10 + 0.26 * d, hy=0.22 * slow(t, 1), micR=1.0, eR=(0.9, 0.1, -0.35),
        hL=(0.26 + 0.06 * slow(t, 1), 0.28 + 0.06 * d, 0.24 - 0.44 * d + 0.08 * slow(t, 2)), eL=(0.9, -0.2, -0.4), wL=(0.5 * d - 0.1, 0, 0), fL=(0.20, 0.14, 0.10 * f * (s < 0)), fR=(0.22, -0.16, 0.12 * f * (s > 0)), fpL=0.35 * f * (s < 0), fpR=0.25 + 0.4 * f * (s > 0), tails=(0.15 + 0.2 * d, 0.12 + 0.18 * f, 0.2 + 0.25 * d))


def a_stomp(t):
    p = t % 1; k = step2(t); up = pulse(p, 0.22, 0.60, 0.70, 0.98); L, R = up * (k < 0), up * (k > 0); d = on(t, 2.4)
    return dict(hip=(0.07 * lr(t), 0.04 * d, -0.10 - 0.09 * d + 0.05 * up), roll=0.11 * lr(t), yaw=0.12 * lr(t), pitch=0.14 + 0.10 * d, bend=0.20 + 0.22 * d, hp=-0.08 + 0.30 * d, micR=1.0, eR=(0.9, 0.0, -0.4),
        hL=(0.34, 0.12 + 0.18 * d, 0.30 - 0.52 * d), eL=(0.8, -0.4, -0.3), wL=(0.5, 0, 0), fL=(0.24, 0.14 * L, 0.42 * L), fR=(0.24, 0.12 * R, 0.42 * R), fpL=0.4 * L, fpR=0.4 * R, tails=(0.35 * up + 0.15, 0.4 * up, 0.35 * d + 0.1))


def a_bang(t):
    d = on(t, 1.2); s = slow(t, 1); return dict(hip=(0.05 * s, -0.12 - 0.05 * d, -0.20 - 0.10 * d), pitch=0.34 + 0.28 * d, yaw=0.25 * s, bend=0.22 + 0.36 * d, hp=-0.30 + 0.80 * d, hy=0.15 * slow(t, 2), micR=1.0, eR=(1, 0.0, -0.2),
        hL=(0.44, -0.10 - 0.08 * d, -0.10 + 0.20 * d), eL=(0.2, -0.9, -0.3), wL=(0.3, 0, 0), fL=(0.25, 0.22, 0), fR=(0.26, -0.22, 0), fpR=0.4, fyR=0.45, tails=(0.2, 0.25, 0.55 * d + 0.15))


def a_jump(t):
    air, dip, u = hop(t, 0.42, 0.34); fl = np.where(u > 0, sin(np.pi * u), 0); return dict(hip=(0, 0, air - 0.04 - 0.24 * dip), pitch=0.05 + 0.16 * dip, bend=0.05 + 0.20 * dip - 0.08 * fl, hp=0.05 + 0.2 * dip, yaw=0.16 * slow(t, 1), micR=1.0, eR=(1, 0, 0),
        hL=(0.24, 0.18, 0.40 - 0.30 * dip), eL=(1, -0.1, -0.2), wL=(0.5, 0, 0), fL=(0.18, 0.05 * fl, air + 0.16 * fl), fR=(0.19, -0.22 * fl, air + 0.20 * fl), fpL=0.4 * fl, fpR=0.95 * fl, tails=(0.7 * fl, 0.55 * fl, 0.8 * fl))


def a_preach(t):
    """Verses: stepping side to side, the free hand telling the story."""
    s, a = lr(t / 2), W * t / 8; d = on(t); return dict(hip=(0.11 * s, 0, -0.05 - 0.05 * d), roll=0.07 * s, yaw=0.20 * s, twist=0.10 * sin(a * 2), pitch=0.06, bend=0.10 + 0.05 * d, side=-0.06 * s, hp=0.02 + 0.10 * d, hy=0.25 * sin(a), micR=1.0, eR=(0.4, 0.1, -1.0),
        hL=(0.20 + 0.10 * sin(a * 3), 0.34 + 0.08 * cos(a * 2), -0.06 + 0.16 * sin(a * 4) - 0.06 * d), eL=(0.8, -0.3, -0.7), wL=(-0.3 + 0.4 * sin(a * 4 + 0.8), 0.3 * sin(a * 3), 0.5), fL=(0.22, 0.08, 0.05 * clip(-s, 0, 1) * off(t)), fR=(0.22, -0.05, 0.05 * clip(s, 0, 1) * off(t)), fpR=0.35 * clip(s, 0, 1), fpL=0.35 * clip(-s, 0, 1), tails=(0.1, 0.12 + 0.05 * s, 0.12))


def a_lean(t):
    """Front foot up, out over the crowd, calling them in."""
    d, s = on(t), slow(t, 1); c = clip(slow(t, 2), 0, 1); return dict(hip=(0.03, 0.22, -0.12 - 0.05 * d), pitch=0.38 + 0.06 * d, bend=0.20 + 0.06 * d, yaw=0.12 * s, hp=-0.45 + 0.10 * d, hy=0.35 * s, micR=1.0, eR=(1, -0.1, -0.3),
        hL=(0.30, 0.40 - 0.14 * c * off(t), 0.10 - 0.05 * c), eL=(0.7, -0.4, -0.7), wL=(-0.2 - 0.9 * c * on(t), 0, 1.2), fL=(0.16, 0.48, 0.10), fR=(0.18, -0.26, 0), fpR=0.55, fyR=0.4, tails=(0.05, 0.1, 0.35))


def a_spread(t):
    """Arms open, head back, letting them sing it."""
    s, b = slow(t, 1), slow(t, 2); return dict(hip=(0.02 * s, 0.05, -0.01), pitch=-0.06, bend=-0.24 - 0.03 * b, side=0.05 * s, hp=-0.42 + 0.05 * b, hr=0.08 * s, hL=(0.50, 0.03, 0.12 + 0.05 * b), hR=(0.50, 0.03, 0.12 - 0.05 * b), eL=(0, -0.5, -1), eR=(0, -0.5, -1), wL=(-0.25, 0, 0), wR=(0.2, 0, 0), fL=(0.19, 0.05, 0), fR=(0.19, -0.05, 0), tails=(0.05, 0.16, 0.15 + 0.03 * b))


def a_conduct(t):
    """Builds: lifting the whole field with one arm, a beat at a time, then holding it there."""
    u = (0.5 - 0.5 * cos(W * t / 8)); d = on(t); return dict(hip=(0, 0.04, -0.16 + 0.14 * u - 0.05 * d), pitch=0.20 - 0.22 * u, bend=0.16 - 0.24 * u, hp=0.05 - 0.35 * u, micR=1.0, eR=(0.9, 0, -0.4), hL=(0.26 + 0.06 * d, 0.30 - 0.12 * u, -0.22 + 0.70 * u - 0.07 * d), eL=(0.9, -0.2, -0.4), wL=(-0.5 + 0.3 * d, 0, 0.4), fL=(0.22, 0.12, 0), fR=(0.22, -0.12, 0), fpR=0.3, twist=0.15 * slow(t, 1), tails=(0.1, 0.14, 0.15 + 0.1 * d))


def a_low(t):
    """Down on the lip of the stage, talking to the front row."""
    s, d = slow(t, 1), on(t); return dict(hip=(0.02, -0.06, -0.50 - 0.02 * d), pitch=0.30, bend=0.28 + 0.05 * d, yaw=0.15 * s, hp=-0.30 + 0.08 * d, hy=0.4 * s, micR=1.0, eR=(1, 0.1, -0.2), hL=(0.14, 0.40, -0.10 + 0.05 * slow(t, 3)), eL=(1, -0.2, -0.2), wL=(-0.3 + 0.4 * slow(t, 4), 0, 0.8), fL=(0.24, 0.16, 0), fR=(0.22, -0.20, 0), fpR=0.85, fpL=0.1, tails=(0.3, 0.3, 0.1))


def _gait(t, stride, lift, lean, arms, pump, run):
    """Two beats a cycle. The feet slide back at exactly the speed the ground goes by: see TRAVEL."""
    P = {}
    for n, ph in (("L", 0.0), ("R", 0.5)):
        c = (t / 2 + ph) % 1; st = 0.40 if run else 0.60
        u = clip((c - st) / (1 - st), 0, 1); y = np.where(c < st, 0.5 - c / st, -0.5 + tri(u)); up = np.where(c < st, 0, sin(np.pi * u))
        P[f"f{n}"] = (0.10, y * stride * (st if run else st), lift * up + (0.07 * up if run else 0)); P[f"fp{n}"] = np.where(c < st, 0.7 * tri((c / st - 0.62) / 0.38), (1.0 - 1.2 * u) * (1 if run else 0.7)); P[f"fy{n}"] = 0.05
    a = cos(W * t / 2); bob = cos(W * t)
    P.update(hip=(0.03 * sin(W * t / 2), 0, (-0.09 if run else -0.045) - (0.035 if run else 0.018) * bob), roll=0.05 * sin(W * t / 2), yaw=-0.12 * a, pitch=lean, bend=0.06 + lean * 0.4, twist=0.26 * a, hp=-lean * 0.9, micR=1.0 - pump, eR=(0.7, -0.3, -0.5), eL=(0.5, -0.8, -0.3),
        hL=(0.12, 0.08 - arms * a, -0.36 + (0.22 if run else 0.0) + 0.10 * np.abs(a) * run), hR=(0.12, 0.08 + arms * a, -0.36 + (0.22 if run else 0.0) + 0.10 * np.abs(a) * run), wL=(0.3, 0, 0), wR=(0.3, 0, 0), tails=(0.1 + 0.1 * bob, 0.10, (0.75 if run else 0.25) + 0.10 * bob)); return P


def a_walk(t): return _gait(t, 1.30, 0.10, 0.06, 0.20, 0.0, 0)
def a_run(t): return _gait(t, 2.60, 0.24, 0.26, 0.26, 0.0, 1)
def a_singwalk(t):
    """Crossing the stage without stopping the verse: walking on the beat, the free hand telling them all about it."""
    P = _gait(t, 1.30, 0.12, 0.05, 0.16, 0.0, 0); g, d = pulse(t % 8, 0.6, 1.4, 3.0, 3.9), on(t, 1.4); q = pulse(t % 8, 4.4, 5.2, 7.0, 7.8)
    a = P["hL"]; P["hL"] = tuple(x * (1 - g - q) + y * g + z * q for x, y, z in zip(a, (0.24, 0.40 + 0.06 * d, 0.16 - 0.16 * d), (0.38, 0.12, 0.44 - 0.05 * d))); P["eL"] = (0.8, -0.4, -0.5); P["wL"] = (0.2 + 0.4 * d * g, 0, 0)
    P["hp"] = -0.04 + 0.12 * d - 0.14 * q; P["hy"] = 0.45 * slow(t, 1); P["bend"] = 0.08 + 0.08 * d; return P
def d_walk(t):
    """Dancers changing places: they walk it on the beat, shoulders going."""
    P = _gait(t, 1.30, 0.16, 0.05, 0.24, 1.0, 0); d, s = on(t, 1.4), lr(t); P["hL"] = (0.24, 0.24 + 0.12 * s, -0.02 + 0.22 * s - 0.10 * d); P["hR"] = (0.24, 0.24 - 0.12 * s, -0.02 - 0.22 * s - 0.10 * d); P["eL"] = P["eR"] = (1, -0.2, -0.4); P["bend"] = 0.10 + 0.10 * d; P["hp"] = 0.02 + 0.14 * d; P["twist"] = 0.30 * cos(W * t / 2); return P
def d_run(t): return _gait(t, 2.60, 0.24, 0.24, 0.28, 1.0, 1)


# ------------------------------------------------------------------ the crowd: nobody quite the same

def c_idle(t): s, b = slow(t, 1), slow(t, 2); return dict(hip=(0.05 * s, 0, -0.02), roll=0.05 * s, side=-0.06 * s, bend=0.04 + 0.01 * b, hp=-0.10 + 0.04 * b, hy=0.25 * slow(t, 1, 1.0), hL=(0.10, 0.10, -0.47), hR=(0.12, 0.05, -0.49), fL=(0.13, 0.03, 0), fR=(0.14, -0.03, 0))
def c_nod(t): d, s = on(t), lr(t / 2); return dict(hip=(0.06 * s, 0, -0.03 - 0.04 * d), roll=0.06 * s, side=-0.07 * s, bend=0.05 + 0.06 * d, hp=-0.10 + 0.26 * d, hL=(0.13, 0.20, -0.36 + 0.03 * d), hR=(0.13, 0.17, -0.38 + 0.03 * d), wL=(0.3, 0, 0), wR=(0.3, 0, 0), fL=(0.15, 0.03, 0), fR=(0.15, -0.03, 0), fpR=0.3 * off(t))
def c_bounce(t): d, s = on(t), lr(t); return dict(hip=(0.05 * s, 0, -0.03 - 0.09 * d), roll=0.06 * s, twist=0.20 * s, bend=0.08 + 0.10 * d, hp=-0.12 + 0.24 * d, hL=(0.16, 0.24 + 0.08 * s, -0.14 - 0.06 * d), hR=(0.16, 0.24 - 0.08 * s, -0.12 - 0.06 * d), eL=(0.9, -0.3, -0.6), eR=(0.9, -0.3, -0.6), wL=(0.4, 0, 0), wR=(0.4, 0, 0), fL=(0.16, 0.04, 0), fR=(0.16, -0.04, 0), fpL=0.35 * off(t), fpR=0.35 * off(t))
def c_fist(t): d = on(t); return dict(hip=(0.03 * lr(t), 0, -0.03 - 0.07 * d), pitch=0.04, bend=0.02 + 0.10 * d, twist=0.22, side=-0.08, hp=-0.20 + 0.16 * d, hR=(0.12, 0.20 + 0.14 * d, 0.46 - 0.20 * d), eR=(0.9, -0.2, -0.3), wR=(0.6 * d, 0, 0), hL=(0.13, 0.16, -0.38), wL=(0.3, 0, 0), fL=(0.15, 0.09, 0), fR=(0.16, -0.09, 0), fpR=0.35 * off(t))


def c_jump(t):
    air, dip, u = hop(t, 0.27); fl = np.where(u > 0, sin(np.pi * u), 0); w = 0.04 * slow(t, 1); return dict(hip=(w, 0, air - 0.03 - 0.15 * dip), bend=0.02 + 0.12 * dip - 0.06 * fl, pitch=0.03 + 0.05 * dip, twist=0.10 * slow(t, 1), hp=-0.24 + 0.16 * dip, hL=(0.14, 0.12, 0.46 - 0.10 * dip), hR=(0.12, 0.16, 0.48 - 0.12 * dip), eL=(1, 0, -0.2), eR=(1, 0, -0.2), wL=(0.2, 0.15 * slow(t, 4), 0), wR=(0.3, 0, 0), fL=(0.12, -0.06 * fl, air + 0.05 * fl), fR=(0.12, -0.09 * fl, air + 0.07 * fl), fpL=0.65 * fl, fpR=0.7 * fl)


def c_jump2(t):
    air, dip, u = hop(t, 0.22); fl = np.where(u > 0, sin(np.pi * u), 0); d = on(t); return dict(hip=(0, 0, air - 0.04 - 0.16 * dip), bend=0.10 + 0.14 * dip, pitch=0.08, hp=-0.15 + 0.35 * dip, twist=0.16 * lr(t / 2), hL=(0.16, 0.20, -0.18 + 0.10 * fl), hR=(0.14, 0.24 + 0.10 * d, 0.40 - 0.24 * d), eL=(1, -0.2, -0.5), eR=(1, -0.1, -0.3), wL=(0.4, 0, 0), wR=(0.5, 0, 0), fL=(0.14, 0.05, air + 0.08 * fl), fR=(0.14, -0.10, air + 0.04 * fl), fpL=0.55 * fl, fpR=0.7 * fl)


def c_bang(t): d = on(t, 1.2); return dict(hip=(0, -0.06, -0.08 - 0.08 * d), pitch=0.16 + 0.16 * d, bend=0.12 + 0.26 * d, hp=-0.25 + 0.75 * d, hy=0.12 * slow(t, 2), hL=(0.18, 0.22, -0.28 + 0.05 * d), hR=(0.18, 0.22, -0.28 + 0.05 * d), wL=(0.5, 0, 0), wR=(0.5, 0, 0), fL=(0.17, 0.13, 0), fR=(0.17, -0.13, 0))
def c_clap(t): d = on(t, 2.0); return dict(hip=(0.04 * lr(t), 0, -0.02 - 0.04 * d), bend=-0.05, hp=-0.28, hL=(-0.10 + 0.24 * (1 - d), 0.18, 0.42), hR=(-0.10 + 0.24 * (1 - d), 0.18, 0.42), eL=(1, 0, -0.1), eR=(1, 0, -0.1), wL=(-0.3, 0, 0), wR=(-0.3, 0, 0), fL=(0.14, 0.03, 0), fR=(0.14, -0.03, 0), fpL=0.25 * off(t))
def c_phone(t): s = slow(t, 1); return dict(hip=(0.03 * s, 0, -0.02 - 0.015 * on(t)), roll=0.03 * s, bend=-0.03, hp=-0.22, hR=(0.03 + 0.03 * s, 0.30, 0.36), eR=(0.9, 0, -0.7), wR=(-0.25, 0, 0), hL=(0.12, 0.12, -0.45), fL=(0.13, 0.03, 0), fR=(0.14, -0.03, 0))
def c_sway(t): a = W * t / 4; u = sin(a); return dict(hip=(0.10 * u, 0, -0.03), roll=0.10 * u, side=0.16 * u, hp=-0.20, hr=-0.10 * u, hL=(0.13 + 0.20 * u, 0.10, 0.46), hR=(0.13 - 0.20 * u, 0.10, 0.46), eL=(1, 0, 0), eR=(1, 0, 0), wL=(-0.1, 0.35 * cos(a), 0), wR=(-0.1, -0.35 * cos(a), 0), fL=(0.17, 0, 0), fR=(0.17, 0, 0), fpL=0.3 * clip(-u, 0, 1), fpR=0.3 * clip(u, 0, 1))


def c_mosh(t):
    p = t % 1; k = step2(t); up = pulse(p, 0.1, 0.4, 0.6, 0.95); L, R = up * (k < 0), up * (k > 0); d = on(t); u = slow(t, 3)
    return dict(hip=(0.12 * lr(t), 0.06 * u, -0.13 - 0.08 * d), roll=0.16 * lr(t), yaw=0.35 * lr(t), pitch=0.24, bend=0.18 + 0.14 * d, twist=-0.40 * lr(t), hp=-0.05 + 0.2 * d, hL=(0.22, 0.34 + 0.12 * lr(t), 0.02 + 0.12 * lr(t)), hR=(0.22, 0.34 - 0.12 * lr(t), 0.02 - 0.12 * lr(t)), eL=(1, -0.1, 0.0), eR=(1, -0.1, 0.0), wL=(0.5, 0, 0), wR=(0.5, 0, 0), fL=(0.24, 0.12, 0.16 * L), fR=(0.24, -0.12, 0.16 * R), fpL=0.4 * L, fpR=0.4 * R)


def c_low(t): b = slow(t, 4); return dict(hip=(0, -0.10, -0.48 + 0.012 * b), pitch=0.42, bend=0.32, hp=-0.55, hL=(0.10, 0.30, -0.30), hR=(0.10, 0.30, -0.30), wL=(0.3, 0, 0), wR=(0.3, 0, 0), fL=(0.17, 0.10, 0), fR=(0.17, -0.12, 0), fpR=0.75, fpL=0.15)
def c_cheer(t): s, d = slow(t, 2), on(t); return dict(hip=(0.03 * s, 0, -0.02 - 0.03 * d), bend=-0.12, hp=-0.34, side=0.06 * s, hL=(0.22 + 0.04 * s, 0.08, 0.44), hR=(0.22 - 0.04 * s, 0.08, 0.44), eL=(0.8, -0.3, -0.3), eR=(0.8, -0.3, -0.3), wL=(-0.2, 0.3 * slow(t, 4), 0), wR=(-0.2, 0.3 * slow(t, 4, 1.0), 0), fL=(0.15, 0.03, 0), fR=(0.15, -0.03, 0), fpL=0.3 * d, fpR=0.3 * d)
def c_point(t): d = on(t); return dict(hip=(0.04 * lr(t / 2), 0, -0.03 - 0.05 * d), pitch=0.05, bend=0.03 + 0.05 * d, twist=0.30, hp=-0.20 + 0.10 * d, hR=(0.10, 0.46 - 0.05 * off(t), 0.22 + 0.06 * d), eR=(0.7, -0.2, -0.7), hL=(0.14, 0.22, -0.30), eL=(0.8, -0.4, -0.5), wL=(0.4, 0, 0), fL=(0.15, 0.10, 0), fR=(0.16, -0.10, 0), fpR=0.3 * off(t))
def c_hold(t): s = slow(t, 2); return dict(hip=(0, 0.02, 0.0), bend=-0.06, hp=-0.40, hL=(0.05, 0.10, 0.51 + 0.01 * s), hR=(0.05, 0.12, 0.51 - 0.01 * s), eL=(1, 0, 0), eR=(1, 0, 0), wL=(-1.1, 0, 0), wR=(-1.1, 0, 0), fL=(0.15, 0.06, 0), fR=(0.15, -0.06, 0), fpL=0.2, fpR=0.2)


def c_surf(t):
    """On their back on everybody's hands. Lies along -y once Festi tips the body over."""
    s, c = slow(t, 2), slow(t, 3, 0.7); return dict(hip=(0, 0, 0), bend=-0.12 + 0.06 * s, side=0.10 * s, hp=0.18, hy=0.3 * c, hL=(0.40, 0.18 + 0.1 * c, 0.24 + 0.1 * s), hR=(0.38, 0.20 - 0.1 * s, 0.28 + 0.1 * c), eL=(0.6, -0.5, -0.4), eR=(0.6, -0.5, -0.4), wL=(-0.2, 0.3 * s, 0), wR=(-0.2, 0.3 * c, 0), fL=(0.17, 0.16 + 0.12 * s, 0.12), fR=(0.17, 0.10 + 0.12 * c, 0.04), fpL=0.6, fpR=0.6)


# ------------------------------------------------------------------ the artist loses it

def a_fists(t):
    """Beating his own head with both hands, bent double."""
    d, o = on(t, 1.8), off(t, 1.2); k = lr(t / 2); return dict(hip=(0.05 * k, -0.08, -0.15 - 0.09 * d), pitch=0.22 + 0.16 * d, bend=0.24 + 0.26 * d, yaw=0.18 * k, roll=0.06 * k, hp=0.05 + 0.42 * d, hy=0.2 * slow(t, 3),
        faceL=(1.0, 0.15 + 0.13 * o, 0.01 + 0.06 * o, 0.17 + 0.16 * o), faceR=(1.0, 0.15 + 0.13 * o, 0.01 + 0.06 * o, 0.17 + 0.16 * o), eL=(1, 0.1, 0.1), eR=(1, 0.1, 0.1), wL=(0.9, 0, 0), wR=(0.9, 0, 0), fL=(0.23, 0.14, 0.07 * o * (k > 0)), fR=(0.24, -0.16, 0.07 * o * (k < 0)), fpR=0.35, tails=(0.2, 0.25, 0.5 * d + 0.1))


def a_wall(t):
    """Hands flat on the wall in front, forehead into it every beat."""
    d = on(t, 2.6); w = 0.5 - 0.5 * cos(W * t); return dict(hip=(0.02 * lr(t), 0.02 * d - 0.05 * w, -0.13 - 0.03 * w), pitch=0.10 + 0.20 * d - 0.05 * w, bend=0.06 + 0.24 * d - 0.14 * w, hp=0.02 + 0.40 * d - 0.42 * w, twist=0.08 * slow(t, 2),
        hL=(0.12, 0.44 - 0.10 * d, 0.14), hR=(0.12, 0.44 - 0.10 * d, 0.18), eL=(1, -0.2, -0.4), eR=(1, -0.2, -0.4), wL=(-1.2, 0, 0), wR=(-1.2, 0, 0), fL=(0.20, 0.16, 0), fR=(0.22, -0.26, 0), fpR=0.5, tails=(0.1, 0.15, 0.3))


def a_scream(t):
    """Doubled over the microphone, then thrown back."""
    u = pulse(t % 8, 0.0, 1.0, 5.0, 6.5); sh = 0.03 * sin(W * t * 4) * u; d = on(t); return dict(hip=(sh, -0.06 * u, -0.10 - 0.14 * u - 0.03 * d), pitch=0.08 + 0.34 * u, bend=0.02 + 0.42 * u, hp=-0.20 + 0.28 * u + sh, micR=1.0, eR=(1, 0, 0.1 * u), hL=(0.34, -0.10 + 0.30 * u, 0.10 - 0.36 * u + sh), eL=(0.4, -0.8, -0.3), wL=(0.9 * u, 0, 0), fL=(0.25, 0.14, 0), fR=(0.25, -0.14, 0), fpR=0.35, tails=(0.2, 0.25, 0.4 * u + 0.1))


# ------------------------------------------------------------------ 18+: off until somebody turns it on in Settings

def _drag(t):  # to the mouth, hold, away, breathe out at the sky
    return pulse(t, 0.4, 1.6, 2.8, 3.8), pulse(t, 4.0, 5.0, 6.8, 7.8)
def x_smoke(t):
    m, o = _drag(t); s = slow(t, 1); return dict(hip=(0.04 * s, 0, -0.03 - 0.015 * on(t)), roll=0.05 * s, side=-0.07, bend=0.05 - 0.13 * o, hp=0.06 * m - 0.42 * o, hy=0.15 * s, hR=(0.15, 0.20, -0.30), faceR=(m, 0.06, 0.205, 0.0), eR=(0.7, -0.1, -0.7), wR=(0.25, 0, 0), hL=(0.12, 0.08, -0.46), fL=(0.15, 0.06, 0), fR=(0.16, -0.04, 0), fyR=0.3)
def x_drink(t):
    m = pulse(t, 0.6, 2.0, 5.0, 6.4); s = slow(t, 1); return dict(hip=(0.06 * s, 0.03 * slow(t, 2), -0.03 - 0.03 * on(t)), roll=0.08 * s, side=-0.09 * s, bend=0.05 - 0.20 * m, hp=0.02 - 0.42 * m, hR=(0.20, 0.27, -0.16 + 0.05 * lr(t / 2)), faceR=(m, 0.07, 0.185, 0.05), eR=(1.0, 0.0, 0.1 * m), wR=(0.1 - 0.6 * m, 0, 0), hL=(0.24, 0.05, -0.38), eL=(0.4, -0.7, -0.5), fL=(0.17, 0.05, 0), fR=(0.18, -0.05, 0))
def x_line(t):
    """Off the lid of a flight case, along it, then up and wired."""
    u = pulse(t, 0.3, 1.2, 3.4, 4.0); jit = 0.012 * sin(W * t * 3) * (1 - u); return dict(hip=(0.10 * u * (tri((t - 1.2) / 2.2) - 0.5) + jit, -0.20 * u, -0.05 - 0.16 * u), pitch=0.04 + 0.72 * u, bend=0.02 + 0.50 * u - 0.10 * pulse(t, 4.0, 4.4, 5.5, 6.5), hp=-0.05 + 0.10 * u - 0.35 * pulse(t, 4.0, 4.4, 5.5, 6.5), hy=0.35 * sin(W * t) * (1 - u) * pulse(t, 5, 5.5, 7, 7.8),
        faceR=(np.maximum(u, pulse(t, 4.6, 5.0, 6.0, 6.6)), 0.05, 0.175, 0.03), hR=(0.14, 0.20, -0.34), eR=(1, 0, -0.1), hL=(0.18, 0.32, -0.34), eL=(0.9, -0.3, 0.2), wL=(-0.6 * u, 0, 0), fL=(0.17, 0.10, 0), fR=(0.18, -0.12, 0), fpR=0.3 * u)
def x_needle(t):
    """Down on one knee with an arm out, then it lands: everything lets go."""
    u, n = pulse(t, 0.3, 1.2, 3.0, 3.8), tri((t - 3.2) / 2.0) * (1 - tri((t - 7.2) / 0.8)); return dict(hip=(0.03 * n, 0.06, -0.50 - 0.02 * n), pitch=0.10 + 0.06 * n, bend=0.32 + 0.22 * n, side=0.12 * n, hp=0.42 - 0.95 * n, hr=0.35 * n, hL=(0.06, 0.37, -0.24 - 0.08 * n), eL=(0.8, -0.2, -0.8), wL=(0.5 * (1 - n), 0, 1.4), hR=(-0.17 + 0.32 * (1 - u), 0.30 - 0.05 * n, -0.22 - 0.16 * n), eR=(1, -0.1, 0.1), wR=(0.3, 0, 0), fL=(0.16, 0.36, 0), fR=(0.14, -0.40, 0.03), fpR=1.0, tails=(0.2, 0.15, 0.2))
def x_gone(t):
    """Swaying on their feet, somewhere else."""
    s, c = slow(t, 1), slow(t, 1, 1.3); return dict(hip=(0.10 * s, 0.05 * c, -0.10 + 0.03 * slow(t, 2)), roll=0.12 * s, yaw=0.15 * c, pitch=0.10 + 0.05 * c, bend=0.30 + 0.06 * s, side=0.12 * c, hp=0.40 + 0.22 * s, hr=0.22 * c, hL=(0.10 + 0.04 * s, 0.10, -0.48), hR=(0.12 - 0.04 * s, 0.14, -0.46), wL=(0.4, 0, 0), wR=(0.4, 0, 0), fL=(0.16, 0.08, 0), fR=(0.17, -0.08, 0))


# ------------------------------------------------------------------ the stage invasion

def i_climb(t):
    """Hauling themselves over the lip of the stage. One pass."""
    p = t / 4; push, over = tri(p / 0.45), tri((p - 0.45) / 0.55); return dict(hip=(0, -0.25 * (1 - over), -0.55 * (1 - push) - 0.30 * push * (1 - over) - 0.05), pitch=0.45 * push * (1 - over) + 0.15, bend=0.30 * (1 - over) + 0.06, hp=-0.45 * (1 - over), hL=(0.16, 0.30, 0.30 - 0.72 * push + 0.30 * over), hR=(0.16, 0.30, 0.30 - 0.72 * push + 0.30 * over), eL=(0.9, -0.4, 0.2), eR=(0.9, -0.4, 0.2), wL=(-0.9 * (1 - over), 0, 0), wR=(-0.9 * (1 - over), 0, 0), fL=(0.18, 0.30 * push * (1 - over) + 0.05, 0.36 * push * (1 - over)), fR=(0.15, -0.35 * (1 - over), 0.10 * push * (1 - over)), fpR=0.8 * (1 - over))


# ------------------------------------------------------------------ studied from real rage shows, then done our own way

def a_march(t):
    """The drop. Knees up to the hips, stamping, the free arm thrown at the floor on every kick; then bent double, and back up for the next one."""
    p = t % 1; k = step2(t); fold = pulse(t % 8, 5.5, 6.2, 7.1, 7.95); go = 1 - fold; up = pulse(p, 0.16, 0.56, 0.70, 0.985) * go; L, R = up * (k < 0), up * (k > 0); d = on(t, 2.0) * go
    return dict(hip=(0.07 * lr(t) * go, 0.03 * d - 0.14 * fold, -0.05 - 0.10 * d + 0.03 * up - 0.17 * fold), roll=0.09 * (R - L), yaw=0.16 * lr(t) * go, pitch=0.02 + 0.14 * d - 0.08 * up + 0.60 * fold, bend=0.06 + 0.18 * d + 0.46 * fold, twist=0.20 * (L - R), hp=-0.04 + 0.20 * d + 0.10 * fold,
        micR=1.0, eR=(1.0, 0.1, 0.05), hL=(0.22 + 0.24 * d + 0.08 * fold, 0.30 - 0.30 * d - 0.50 * fold, 0.10 - 0.42 * d - 0.05 * fold), eL=(0.8, -0.5, -0.2), wL=(0.5 * (1 - d), 0, 0),
        fL=(0.17 + 0.08 * fold, 0.32 * L + 0.10 * fold, 0.52 * L), fR=(0.17 + 0.08 * fold, 0.32 * R - 0.12 * fold, 0.52 * R), fpL=0.45 * L, fpR=0.45 * R, tails=(0.6 * up + 0.1, 0.35 * up + 0.1, 0.45 * d + 0.4 * fold + 0.1))


def a_fold(t):
    """Folded at the waist, screaming at the floor, swinging side to side with the free arm whipping up behind."""
    d, s = on(t, 1.4), slow(t, 2); return dict(hip=(0.10 * s, -0.17 - 0.03 * d, -0.15 - 0.09 * d), pitch=0.66 + 0.14 * d, yaw=0.28 * s, roll=0.06 * s, bend=0.44 + 0.16 * d, twist=0.18 * s, hp=-0.12 + 0.30 * d, hr=0.10 * s, micR=1.0, eR=(1, 0.0, 0.25),
        hL=(0.36 + 0.06 * s, -0.24 - 0.12 * d, -0.06 + 0.20 * d), eL=(0.5, -0.8, 0.2), wL=(0.3, 0, 0), fL=(0.27, 0.16, 0.05 * off(t) * (s > 0) * np.abs(s)), fR=(0.28, -0.16, 0.05 * off(t) * (s < 0) * np.abs(s)), fpR=0.35, tails=(0.3, 0.3, 0.6 * d + 0.3))


def a_fling(t):
    """Winds the free arm up across the body and hurls it away, every other beat."""
    g = on(t / 2, 1.5); d = on(t); return dict(hip=(0.09 * g - 0.04, 0.04 * g, -0.07 - 0.09 * d), roll=0.10 * g - 0.03, yaw=-0.30 + 0.62 * g, pitch=0.08 + 0.10 * d, bend=0.12 + 0.18 * g, twist=-0.26 + 0.46 * g, side=-0.10 * g, hp=-0.06 + 0.22 * d, hy=0.25 - 0.4 * g, micR=1.0, eR=(1, 0.0, -0.1),
        hL=(0.04 + 0.46 * g, 0.32 - 0.34 * g, 0.20 - 0.50 * g), eL=(0.8, -0.3, -0.4), wL=(0.9 - 1.1 * g, 0, 0), fL=(0.24, 0.12, 0.06 * off(t / 2)), fR=(0.23, -0.14, 0), fpL=0.3 * (1 - g), fpR=0.25 + 0.2 * g, tails=(0.15 + 0.3 * g, 0.15 + 0.3 * g, 0.2 + 0.2 * d))


def a_strut(t):
    """Nothing to prove: leaning back, shoulders rolling, one lazy step for every two beats."""
    s, d = cos(W * t / 4), on(t); L, R = clip(-s, 0, 1) * off(t, 1.0), clip(s, 0, 1) * off(t, 1.0); return dict(hip=(0.10 * s, 0.05, -0.05 - 0.04 * d), roll=0.11 * s, yaw=0.32 * slow(t, 1), pitch=-0.09, bend=-0.03 + 0.05 * d, side=-0.13 * s, twist=-0.20 * s, hp=0.10 + 0.08 * d, hr=0.10 * s, micR=1.0, eR=(0.6, 0.0, -1.0),
        hL=(0.13 + 0.03 * s, -0.02 + 0.13 * s, -0.47), eL=(0.4, -0.8, -0.3), wL=(0.2, 0, 0), fL=(0.20, 0.08 + 0.06 * L, 0.08 * L), fR=(0.20, -0.06 + 0.06 * R, 0.08 * R), fpL=0.4 * L, fpR=0.4 * R, tails=(0.1, 0.12 + 0.06 * s, 0.15))


def a_skip(t):
    """Up off the ground on every beat with one knee high and both arms thrown out."""
    air, dip, u = hop(t, 0.26, 0.32); fl = np.where(u > 0, sin(np.pi * u), 0); k = step2(t); L, R = fl * (k < 0), fl * (k > 0)
    return dict(hip=(0.05 * lr(t), 0, air - 0.04 - 0.20 * dip), roll=0.10 * (R - L), yaw=0.30 * slow(t, 1), pitch=0.02 + 0.10 * dip, bend=-0.02 + 0.18 * dip - 0.10 * fl, hp=-0.16 + 0.24 * dip, hL=(0.42 - 0.12 * dip, 0.06 + 0.10 * dip, 0.28 - 0.34 * dip), hR=(0.42 - 0.12 * dip, 0.08 + 0.10 * dip, 0.24 - 0.30 * dip), eL=(0.5, -0.4, -0.6), eR=(0.5, -0.4, -0.6), wL=(-0.2, 0, 0), wR=(0.3, 0, 0),
        fL=(0.16, 0.28 * L - 0.16 * R, air + 0.40 * L + 0.05 * R), fR=(0.16, 0.28 * R - 0.16 * L, air + 0.40 * R + 0.05 * L), fpL=0.4 * L + 0.8 * R, fpR=0.4 * R + 0.8 * L, tails=(0.7 * fl, 0.5 * fl, 0.7 * fl))


def a_sky(t):
    """Legs wide, rocking from one to the other, the free arm up at the sky and held there."""
    r, d = slow(t, 2), on(t); return dict(hip=(0.11 * r, 0.03, -0.17 - 0.05 * d), roll=-0.10 * r, yaw=-0.22, pitch=-0.02, bend=-0.10 + 0.03 * d, side=-0.10 + 0.05 * r, twist=0.12, hp=-0.26 + 0.08 * d, hr=0.08 * r, micR=1.0, eR=(0.9, 0, -0.5), hL=(0.33, 0.17 + 0.03 * d, 0.52 + 0.02 * d), eL=(0.7, -0.3, -0.5), wL=(0.05, 0, 0), fL=(0.36, 0.14, 0), fR=(0.34, -0.14, 0), fpR=0.25 * clip(r, 0, 1), fpL=0.25 * clip(-r, 0, 1), fyL=0.35, fyR=0.4, tails=(0.15, 0.25, 0.2 + 0.1 * d))


def a_edge(t):
    """Bent right over the lip of the stage, dragging a hand along everybody's hands in the front row."""
    s, d = slow(t, 1), on(t); q = slow(t, 2, 0.6); return dict(hip=(0.10 * s, -0.26, -0.24 - 0.03 * d), pitch=0.86 + 0.04 * d, yaw=0.22 * s, roll=0.05 * s, bend=0.50 + 0.05 * d, twist=0.14 * s, hp=-0.62 + 0.10 * d, hy=0.25 * s, micR=1.0, eR=(1, -0.1, 0.3),
        hL=(0.20 + 0.22 * q, 0.46 + 0.03 * d, 0.20 + 0.04 * q), eL=(1, -0.3, 0.2), wL=(-0.3 + 0.2 * slow(t, 4), 0.4 * q, 0), fL=(0.25, 0.18, 0), fR=(0.24, -0.16, 0), fpR=0.5, tails=(0.25, 0.25, 0.75 + 0.1 * d))


def c_chop(t):
    """Arm out at the stage, hand flat, chopping every beat with the whole field."""
    d = on(t, 1.3); return dict(hip=(0.04 * lr(t), 0, -0.03 - 0.07 * d), pitch=0.06 + 0.04 * d, bend=0.03 + 0.10 * d, twist=0.24, hp=-0.16 + 0.14 * d, hR=(0.08, 0.36 + 0.10 * d, 0.42 - 0.38 * d), eR=(0.8, -0.2, -0.6), wR=(-0.3 + 0.7 * d, 0, 0), hL=(0.16, 0.24, -0.22 - 0.04 * d), eL=(0.9, -0.3, -0.5), wL=(0.4, 0, 0), fL=(0.16, 0.10, 0), fR=(0.17, -0.10, 0), fpR=0.4 * off(t), fpL=0.2 * off(t))
def c_reach(t):
    """Crushed against the barrier with both arms out, trying to touch them."""
    s, q = slow(t, 2), slow(t, 3, 0.9); return dict(hip=(0.05 * s, 0.10, -0.01 - 0.03 * on(t)), pitch=0.20, bend=0.02, side=0.08 * s, twist=0.16 * q, hp=-0.42, hL=(0.04 + 0.05 * s, 0.42 + 0.05 * q, 0.28 + 0.07 * s), hR=(0.04 - 0.05 * s, 0.42 - 0.05 * q, 0.28 - 0.07 * s), eL=(0.8, -0.2, -0.6), eR=(0.8, -0.2, -0.6), wL=(-0.3 + 0.3 * slow(t, 5), 0, 0), wR=(-0.3 - 0.3 * slow(t, 5), 0, 0), fL=(0.14, -0.02, 0), fR=(0.15, -0.16, 0), fpL=0.6, fpR=0.7)


def a_fly(t):
    """Off the ground, held up by nothing: chest to the sky, arms out, legs trailing."""
    s, c, d = slow(t, 1), slow(t, 1, 1.2), on(t); return dict(hip=(0.03 * s, 0, 0.16 + 0.03 * c), roll=0.05 * s, yaw=0.10 * c, pitch=0.12, bend=-0.30 - 0.04 * c, hp=-0.42 + 0.06 * s, hy=0.18 * s, micR=1.0, eR=(1, 0.0, -0.2), hL=(0.50, -0.02 + 0.04 * c, 0.20 + 0.10 * s), eL=(0.2, -0.6, -0.8), wL=(-0.35, 0.25 * c, 0),
        fL=(0.09, -0.20 + 0.05 * s, 0.17 + 0.03 * c), fR=(0.10, -0.34 - 0.05 * s, 0.30 - 0.03 * c), fpL=1.0, fpR=1.2, tails=(0.35 + 0.1 * s, 0.35 + 0.1 * c, 0.55 + 0.12 * c))


def d_march(t):
    """The performer's march without the microphone: both arms pump."""
    P = a_march(t); P.pop("micR"); s, d = lr(t), on(t, 2.0); P["hL"] = (0.18, 0.28 + 0.10 * s, 0.06 + 0.30 * s - 0.12 * d); P["hR"] = (0.18, 0.28 - 0.10 * s, 0.06 - 0.30 * s - 0.12 * d); P["eL"] = P["eR"] = (1, -0.2, -0.4); P["wL"] = P["wR"] = (0.5, 0, 0); return P
def d_push(t):
    """A deep lunge one way and both arms shoved the other, changing sides every two beats."""
    s = np.clip(1.6 * cos(W * t / 4), -1, 1); d = on(t, 1.8); return dict(hip=(0.17 * s, 0, -0.17 - 0.07 * d), roll=0.06 * s, yaw=-0.35 * s, pitch=0.08 + 0.05 * d, bend=0.08 + 0.12 * d, twist=-0.35 * s, side=0.10 * s, hp=0.02 + 0.12 * d, hy=-0.3 * s,
        hL=(0.14 - 0.16 * s, 0.34 + 0.14 * d, 0.04 + 0.08 * d), hR=(0.14 + 0.16 * s, 0.34 + 0.14 * d, 0.04 + 0.08 * d), eL=(1, -0.2, -0.3), eR=(1, -0.2, -0.3), wL=(-0.9 * d, 0, 0), wR=(-0.9 * d, 0, 0), fL=(0.34, 0.08, 0), fR=(0.34, -0.08, 0), fpL=0.45 * clip(-s, 0, 1), fpR=0.45 * clip(s, 0, 1), fyL=0.3, fyR=0.3)


# ------------------------------------------------------------------ the crowd and its toys

def c_flare(t):
    """Arm straight up with a flare in it, painting slow circles in the smoke."""
    a = W * t / 8; d = on(t); return dict(hip=(0.05 * sin(a), 0, -0.02 - 0.05 * d), roll=0.05 * sin(a), side=0.08 * sin(a), bend=-0.02 + 0.06 * d, hp=-0.26 + 0.06 * d, hR=(0.08 + 0.13 * sin(a), 0.08 + 0.10 * cos(a), 0.50), eR=(0.9, -0.2, -0.2), wR=(-0.25 + 0.15 * cos(a), 0.3 * sin(a), 0), hL=(0.20, 0.24, 0.02 - 0.10 * d), eL=(0.9, -0.3, -0.5), wL=(0.4, 0, 0), fL=(0.17, 0.06, 0), fR=(0.17, -0.06, 0), fpR=0.35 * off(t), fpL=0.2 * off(t))
def c_foam(t):
    """The big foam hand, pointed at the stage on every kick."""
    d = on(t, 1.5); return dict(hip=(0.05 * lr(t), 0, -0.03 - 0.08 * d), pitch=0.04 + 0.03 * d, bend=0.02 + 0.10 * d, twist=0.26, side=-0.06, hp=-0.20 + 0.16 * d, hR=(0.10 + 0.05 * lr(t), 0.04 + 0.12 * d, 0.51 - 0.07 * d), eR=(0.9, -0.2, -0.2), wR=(-0.30 + 0.40 * d, 0.22 * lr(t), 0), hL=(0.15, 0.22, -0.18 - 0.08 * d), eL=(0.9, -0.3, -0.5), wL=(0.4, 0, 0), fL=(0.16, 0.08, 0), fR=(0.17, -0.08, 0), fpL=0.35 * off(t), fpR=0.35 * off(t))
def c_hammer(t):
    """Up over the head, down on the beat: a hundred blow-up hammers hitting nothing."""
    up = 0.5 + 0.5 * cos(W * (t - 1.2) / 2); return dict(hip=(0.03 * lr(t), -0.03 + 0.04 * up, -0.04 - 0.10 * (1 - up)), pitch=0.12 * (1 - up), bend=-0.08 + 0.26 * (1 - up), twist=0.20 * up, hp=-0.22 + 0.20 * (1 - up), hR=(0.08, 0.40 - 0.44 * up, -0.02 + 0.52 * up), eR=(0.9, -0.1, -0.3), wR=(0.5 - 1.0 * up, 0, 0), hL=(0.16, 0.30, -0.10 + 0.30 * up), eL=(0.9, -0.3, -0.5), wL=(0.4, 0, 0), fL=(0.17, 0.12, 0), fR=(0.17, -0.12, 0), fpR=0.5 * (1 - up))
def c_flag(t):
    """Both hands up on the pole, a big slow figure of eight over everybody's heads."""
    a = W * t / 8; s, e = sin(a), sin(2 * a); d = on(t); return dict(hip=(0.10 * s, 0, -0.04 - 0.04 * d), roll=0.10 * s, side=0.14 * s, twist=0.22 * s, bend=-0.03 + 0.04 * d, hp=-0.24, hR=(0.02 + 0.22 * s, 0.22 + 0.06 * e, 0.42 + 0.05 * e), eR=(0.9, -0.2, -0.4), wR=(-0.35 + 0.15 * e, 0.45 * s, 0), hL=(-0.06 - 0.16 * s, 0.26, 0.22 + 0.05 * e), eL=(0.9, -0.2, -0.5), wL=(0.2, 0, 0), fL=(0.20, 0.05, 0), fR=(0.20, -0.05, 0), fpL=0.3 * clip(-s, 0, 1), fpR=0.3 * clip(s, 0, 1))


# ------------------------------------------------------------------ off the stage: seven ways. One pass each, given from the hips ("air"), over the crowd by the end

LEG = -0.84  # a straight leg, from the hips down


def i_leap(t):
    """Belly first, arms out, legs trailing."""
    u = t / 4; a, o = tri(u / 0.85), pulse(u, 0.0, 0.35, 2, 3); k = 1 - tri(u / 0.4); return dict(air=1, pitch=0.15 + 1.40 * a, bend=0.06 - 0.30 * o, hp=-0.10 - 0.50 * o, hL=(0.16 + 0.34 * o, 0.12, -0.10 + 0.34 * o), hR=(0.16 + 0.34 * o, 0.12, -0.05 + 0.32 * o), eL=(0.5, -0.6, -0.4), eR=(0.5, -0.6, -0.4), wL=(-0.4 * o, 0, 0), wR=(-0.4 * o, 0, 0),
        fL=(0.12, 0.42 * k - 0.12 * o, LEG + 0.30 * k + 0.03), fR=(0.14, -0.34 * k - 0.22 * o, LEG + 0.12 * k + 0.08), fpL=0.9 * o, fpR=0.6 + 0.4 * o)


def i_flip(t):
    """A front flip: throws the arms down, tucks, opens out on their back."""
    u = t / 4; k = pulse(u, 0.10, 0.32, 0.62, 0.92); s, o = tri(u / 0.12), tri((u - 0.62) / 0.30); return dict(air=1, pitch=1.5 * np.pi * (0.35 * np.clip(u, 0, 1) + 0.65 * tri(u)), bend=0.10 + 0.55 * k - 0.15 * o, hp=0.45 * k - 0.20 * o, hL=(0.16 + 0.36 * o, 0.10 + 0.30 * k, 0.42 * (1 - s) - 0.38 * k + 0.12 * o), hR=(0.16 + 0.36 * o, 0.10 + 0.30 * k, 0.42 * (1 - s) - 0.38 * k + 0.12 * o), eL=(0.9, -0.2, -0.4), eR=(0.9, -0.2, -0.4),
        fL=(0.10 + 0.12 * o, 0.06 + 0.30 * k, LEG + 0.50 * k), fR=(0.10 + 0.12 * o, 0.04 + 0.30 * k, LEG + 0.52 * k), fpL=0.7, fpR=0.7)


def i_back(t):
    """Back to the crowd, arms out like a cross, and lets go."""
    u = t / 4; a, o = tri(u / 0.95) ** 1.25, tri(u / 0.18); return dict(air=1, pitch=-0.5 * np.pi * a, bend=-0.16 * a, hp=-0.30 * a, hL=(0.14 + 0.36 * o, 0.0, -0.45 + 0.48 * o), hR=(0.14 + 0.36 * o, 0.0, -0.45 + 0.48 * o), eL=(0.2, -0.7, -0.7), eR=(0.2, -0.7, -0.7), wL=(-0.3 * o, 0, 0), wR=(-0.3 * o, 0, 0),
        fL=(0.09, 0.02 + 0.10 * a, LEG), fR=(0.10, 0.02 + 0.22 * a, LEG + 0.06 * a), fpL=0.5 * a, fpR=0.6 * a)


def i_cannon(t):
    """A cannonball: knees up under the chin and hugged, all the way down."""
    u = t / 4; k, o = pulse(u, 0.05, 0.28, 0.80, 1.0), tri((u - 0.80) / 0.20); return dict(air=1, pitch=0.25 * pulse(u, 0, 0.2, 0.3, 0.6) - 0.5 * np.pi * tri((u - 0.30) / 0.68), bend=0.50 * k, hp=0.35 * k - 0.15 * o, hL=(0.10 - 0.08 * k + 0.34 * o, 0.16 + 0.26 * k, 0.40 * (1 - tri(u / 0.2)) - 0.26 * k), hR=(0.10 - 0.08 * k + 0.34 * o, 0.16 + 0.26 * k, 0.40 * (1 - tri(u / 0.2)) - 0.26 * k), eL=(1, -0.2, -0.3), eR=(1, -0.2, -0.3),
        fL=(0.09 + 0.06 * o, 0.05 + 0.30 * k, LEG + 0.54 * k), fR=(0.09 + 0.06 * o, 0.05 + 0.30 * k, LEG + 0.54 * k), fpL=0.4, fpR=0.4)


def i_cork(t):
    """A corkscrew: goes out flat and turns right round on the way."""
    u = t / 4; a, w = tri(u / 0.45), pulse(u, 0.10, 0.30, 0.72, 0.95); o = tri((u - 0.75) / 0.25); return dict(air=1, pitch=0.12 + (0.5 * np.pi - 0.12) * a, turn=2 * np.pi * tri((u - 0.08) / 0.84), bend=-0.10 * o, hp=-0.15 - 0.25 * o, hL=(0.16 - 0.10 * w + 0.32 * o, 0.10 + 0.14 * w, 0.20 - 0.24 * w), hR=(0.16 - 0.10 * w + 0.32 * o, 0.10 + 0.14 * w, 0.20 - 0.24 * w), eL=(1, -0.2, -0.4), eR=(1, -0.2, -0.4),
        fL=(0.07 + 0.08 * o, 0.03, LEG + 0.01), fR=(0.07 + 0.08 * o, -0.04 - 0.10 * o, LEG + 0.03), fpL=0.9, fpR=0.9)


def i_walk(t):
    """Keeps on running when the stage has stopped, arms going like a windmill, and drops on their back."""
    u = t / 4; go = 1 - tri((u - 0.70) / 0.28); a = 2 * np.pi * 2.5 * u; o = 1 - go; return dict(air=1, pitch=0.10 * go - 0.5 * np.pi * tri((u - 0.55) / 0.43), bend=0.08, twist=0.25 * sin(a) * go, hp=-0.10 - 0.15 * o, hL=(0.22 + 0.26 * o, 0.40 * sin(a) * go, 0.40 * cos(a) * go + 0.05), hR=(0.22 + 0.26 * o, -0.40 * sin(a) * go, -0.40 * cos(a) * go + 0.05), eL=(0.8, -0.4, -0.3), eR=(0.8, -0.4, -0.3),
        fL=(0.10, (0.36 * sin(a) + 0.08) * go + 0.05 * o, LEG + (0.20 + 0.16 * cos(a)) * go), fR=(0.10, (-0.36 * sin(a) + 0.08) * go + 0.12 * o, LEG + (0.20 - 0.16 * cos(a)) * go + 0.05 * o), fpL=0.4, fpR=0.4)


def i_wheel(t):
    """A star, turning over sideways like a wheel, then flat on their front."""
    u = t / 4; w, o = tri(u / 0.20), tri((u - 0.66) / 0.32); return dict(air=1, pitch=0.10 + (0.5 * np.pi - 0.10) * o, roll=2 * np.pi * tri((u - 0.02) / 0.74), bend=-0.12 * o, hp=-0.35 * o, hL=(0.14 + 0.30 * w, 0.02, -0.30 + 0.62 * w), hR=(0.14 + 0.30 * w, 0.02, -0.30 + 0.62 * w), eL=(0.4, -0.6, -0.4), eR=(0.4, -0.6, -0.4),
        fL=(0.11 + 0.36 * w - 0.26 * o, 0.02, LEG + 0.13 * w - 0.10 * o), fR=(0.11 + 0.36 * w - 0.26 * o, -0.02 - 0.12 * o, LEG + 0.13 * w - 0.06 * o), fpL=0.7, fpR=0.7)


def a_surf(t):
    """The performer on everybody's hands, on their back, still singing. Tipped over by Festi like c.surf."""
    s, c, d = slow(t, 1), slow(t, 2, 0.7), on(t); return dict(hip=(0.04 * s, 0, 0.03 * c), roll=0.06 * s, pitch=-0.04 * c, bend=-0.10 + 0.05 * d, hp=0.10 + 0.05 * c, micR=1.0, eR=(1, 0.0, -0.2), hL=(0.30 + 0.12 * s, 0.34 + 0.12 * d, 0.16 + 0.10 * c), eL=(0.7, -0.5, -0.3), wL=(-0.3 + 0.4 * d, 0, 0),
        fL=(0.16 + 0.05 * s, 0.10 + 0.10 * c, 0.05 + 0.05 * c), fR=(0.17 - 0.05 * s, 0.22 - 0.10 * c, 0.12 - 0.05 * c), fpL=0.6, fpR=0.6, tails=(0.3, 0.3, -0.2))


# ------------------------------------------------------------------ one for every song: moves that belong to a song and to no other on its album
# the left arm leads, because the performer's right hand has the microphone in it

def s_lasso(t):
    """Wide and low like somebody on a bull, one arm turning a rope overhead."""
    a, d = W * t / 2, on(t); return dict(hip=(0.05 * lr(t), -0.05 + 0.08 * d, -0.17 - 0.08 * d), pitch=0.10 - 0.10 * d, bend=-0.06 + 0.14 * d, twist=0.10 * sin(a), hp=0.05 + 0.10 * d, hL=(0.10 + 0.17 * cos(a), 0.04 + 0.17 * sin(a), 0.47), eL=(0.9, -0.3, -0.3), wL=(-0.3 * sin(a), 0.4 * cos(a), 0), hR=(0.08, 0.34, -0.26 - 0.08 * d), eR=(0.9, -0.3, -0.3), wR=(0.4, 0, 0), fL=(0.36, 0.04, 0), fR=(0.36, 0.04, 0), fyL=0.5, fyR=0.5, tails=(0.3 * d, 0.4, 0.3))


def s_mill(t):
    """Winds a whole arm round like a propeller, body thrown after it."""
    a, d = W * t / 2, on(t); s = sin(a); return dict(hip=(0.06 * s, 0.05 * cos(a), -0.12 - 0.07 * d), pitch=0.12 + 0.14 * s, bend=0.10 + 0.16 * s, twist=0.32 * cos(a), side=-0.10, hp=0.02 + 0.14 * d, hL=(0.17, 0.44 * s, 0.04 + 0.44 * cos(a)), eL=(0.9, -0.2, -0.3), hR=(0.17, -0.40 * s, 0.02 - 0.40 * cos(a)), eR=(0.9, -0.2, -0.3), fL=(0.24, 0.22, 0), fR=(0.24, -0.24, 0), fpR=0.5 * clip(s, 0, 1), fpL=0.35 * clip(-s, 0, 1), tails=(0.2, 0.2, 0.3))


def s_box(t):
    """Jab, cross, jab, cross: a straight punch on every beat."""
    d, k = on(t, 2.2), step2(t + 0.5); L, R = d * (k > 0), d * (k < 0); b = off(t); return dict(hip=(0.05 * (R - L), 0.05 * d, -0.12 - 0.04 * d + 0.03 * b), yaw=0.16 - 0.10 * (L - R), pitch=0.10, bend=0.14, twist=-0.45 * (L - R), hp=-0.04, hy=0.10, hL=(0.01, 0.17 + 0.34 * L, 0.05 + 0.02 * L), hR=(0.01, 0.17 + 0.34 * R, 0.05 + 0.02 * R), eL=(0.8, -0.2, -0.9), eR=(0.8, -0.2, -0.9), wL=(0, 0, 1.0 * L), wR=(0, 0, 1.0 * R), fL=(0.20, 0.17, 0.03 * b), fR=(0.21, -0.19, 0.03 * b), fpR=0.35 + 0.35 * R, fpL=0.25 * b)


def s_kick(t):
    """A high straight kick on every beat, one leg then the other."""
    d, k = on(t, 1.7), step2(t + 0.5); L, R = d * (k > 0), d * (k < 0); return dict(hip=(0.07 * (R - L), -0.05 * d, -0.06 + 0.03 * d), pitch=-0.16 * d, bend=0.14 + 0.18 * d, twist=0.30 * (L - R), hp=0.05 + 0.10 * d, hL=(0.24, 0.10 + 0.34 * R - 0.24 * L, -0.12 + 0.16 * d), hR=(0.24, 0.10 + 0.34 * L - 0.24 * R, -0.12 + 0.16 * d), eL=(0.8, -0.5, -0.3), eR=(0.8, -0.5, -0.3), wL=(0.4, 0, 0), wR=(0.4, 0, 0),
        fL=(0.13, 0.66 * L - 0.05, 0.62 * L), fR=(0.13, 0.66 * R - 0.05, 0.62 * R), fpL=-0.5 * L, fpR=-0.5 * R, tails=(0.9 * L, 0.9 * R, 0.2))


def s_glide(t):
    """Slides from side to side as if the floor were ice; only the arms float."""
    x, v, d = 0.30 * slow(t, 1), cos(W * t / 8), on(t); return dict(hip=(x, 0, -0.07 - 0.02 * d), roll=-0.10 * v, side=0.14 * v, twist=-0.20 * v, bend=0.02, hp=-0.02, hy=0.35 * v, hL=(0.30 + 0.12 * v, 0.14, -0.22 + 0.22 * v), hR=(0.30 - 0.12 * v, 0.14, -0.22 - 0.22 * v), eL=(0.6, -0.5, -0.6), eR=(0.6, -0.5, -0.6), wL=(-0.5 * v, 0.2, 0), wR=(0.5 * v, 0.2, 0), fL=(0.17 + x, 0.03, 0), fR=(0.17 - x, -0.03, 0), fpL=0.45 * clip(-v, 0, 1) * (0.5 + 0.5 * off(t)), fpR=0.45 * clip(v, 0, 1) * (0.5 + 0.5 * off(t)), tails=(0.15, 0.2 - 0.2 * v, 0.2))


def s_shake(t):
    """Current running through them: everything trembles, and lets go on the fourth beat."""
    p = t % 4; go = 1 - pulse(p, 3.0, 3.25, 3.6, 3.98); q, r, d = sin(W * 3 * t) * go, cos(W * 3 * t) * go, on(t); hit = 1 - go; return dict(hip=(0.030 * q, 0, -0.13 + 0.015 * r - 0.08 * hit), pitch=-0.14 + 0.34 * hit, roll=0.05 * q, twist=0.10 * q, bend=-0.08 + 0.30 * hit, hp=-0.30 + 0.60 * hit, hy=0.16 * q, hL=(0.30 + 0.03 * q, 0.10, -0.30 + 0.05 * r + 0.10 * hit), hR=(0.30 - 0.03 * q, 0.10, -0.30 - 0.05 * r + 0.10 * hit), eL=(0.6, -0.6, -0.3), eR=(0.6, -0.6, -0.3), wL=(0.6 * q, 0.5 * r, 0), wR=(-0.6 * q, 0.5 * r, 0), fL=(0.22, 0.03, 0), fR=(0.22, -0.03, 0), fpL=0.10 * (1 + q) * go, fpR=0.10 * (1 - q) * go)


def s_bow(t):
    """All the way down with the arms out, then up, opening to the sky."""
    p = t % 8; a, b = pulse(p, 0.2, 2.0, 3.2, 5.0), pulse(p, 4.2, 6.0, 7.0, 7.98); return dict(hip=(0, -0.24 * a, -0.10 * a - 0.02), pitch=1.05 * a - 0.06 * b, bend=0.35 * a - 0.22 * b + 0.03, hp=0.30 * a - 0.45 * b, hL=(0.14 + 0.34 * np.maximum(a, 0.7 * b), 0.06 - 0.10 * a, -0.44 + 0.52 * a + 0.88 * b), hR=(0.14 + 0.34 * np.maximum(a, 0.7 * b), 0.06 - 0.10 * a, -0.44 + 0.52 * a + 0.88 * b), eL=(0.4, -0.6, -0.5), eR=(0.4, -0.6, -0.5), wL=(-0.2 * b, 0, 0), wR=(-0.2 * b, 0, 0), fL=(0.12, 0.05, 0), fR=(0.13, -0.10, 0), fpL=0.35 * b, fpR=0.35 * b, tails=(0.3 * a, 0.3 * a, 0.8 * a))


def s_crawl(t):
    """Down by the floor on bent knees, reaching along it one hand after the other."""
    s, d = lr(t), on(t); L, R = clip(s, 0, 1), clip(-s, 0, 1); return dict(hip=(0.13 * s, -0.10, -0.40 - 0.05 * d), pitch=0.52, roll=0.06 * s, yaw=-0.16 * s, bend=0.34, twist=-0.28 * s, hp=-0.62, hy=0.18 * s, hL=(0.16, 0.18 + 0.26 * L, -0.26 - 0.06 * L), hR=(0.16, 0.18 + 0.26 * R, -0.26 - 0.06 * R), eL=(1, -0.3, 0.2), eR=(1, -0.3, 0.2), wL=(-0.9 * L, 0, 0), wR=(-0.9 * R, 0, 0), fL=(0.33, 0.06, 0), fR=(0.33, 0.06, 0), fpL=0.6 * R + 0.15, fpR=0.6 * L + 0.15, fyL=0.55, fyR=0.55, tails=(0.3, 0.4, 0.6))


SHAPES = [dict(x=-0.08, z=-0.10, tw=0.35, hy=0.6, hL=(0.36, 0.16, 0.36), hR=(0.10, 0.12, -0.30), sd=-0.12), dict(x=0.09, z=-0.16, tw=-0.30, hy=-0.5, hL=(-0.04, 0.34, 0.04), hR=(0.40, 0.10, -0.10), sd=0.10), dict(x=0.0, z=-0.26, tw=0.0, hy=0.0, hL=(0.10, 0.36, -0.30), hR=(0.10, 0.36, -0.30), sd=0.0), dict(x=0.05, z=-0.05, tw=0.20, hy=0.3, hL=(0.10, 0.02, 0.49), hR=(0.22, -0.04, -0.12), sd=-0.16)]
def s_lock(t):
    """Four shapes, two beats each, hit and held like a photograph."""
    n = len(SHAPES); k = np.floor(t / 2).astype(int) % n; u = tri((t % 2) / 0.30); pick = lambda key, c=None: np.array([(s[key] if c is None else s[key][c]) for s in SHAPES], float); mix = lambda v: v[(k - 1) % n] * (1 - u) + v[k] * u; jolt = np.exp(-((t % 2) - 0.32) ** 2 / 0.02) * 0.03
    return dict(hip=(mix(pick("x")), 0, mix(pick("z")) - jolt), side=mix(pick("sd")), twist=mix(pick("tw")), yaw=0.4 * mix(pick("tw")), bend=0.06 - 0.35 * mix(pick("z")), hy=mix(pick("hy")), hp=0.04 + jolt * 3, hL=tuple(mix(pick("hL", c)) for c in range(3)), hR=tuple(mix(pick("hR", c)) for c in range(3)), eL=(0.9, -0.3, -0.4), eR=(0.9, -0.3, -0.4), fL=(0.25, 0.08, 0), fR=(0.25, -0.08, 0), fyL=0.35, fyR=0.35)


def s_roof(t):
    """Both palms flat against something overhead, shoving it up on every beat."""
    d = on(t, 1.4); s = lr(t / 2); return dict(hip=(0.07 * s, 0, -0.17 + 0.12 * d), roll=0.05 * s, bend=0.10 - 0.16 * d, hp=-0.10 - 0.20 * d, hL=(0.13 + 0.03 * d, 0.10, 0.20 + 0.31 * d), hR=(0.13 + 0.03 * d, 0.10, 0.20 + 0.31 * d), eL=(1, 0.1, -0.5), eR=(1, 0.1, -0.5), wL=(-1.1, 0, 0), wR=(-1.1, 0, 0), fL=(0.24, 0.02, 0), fR=(0.24, 0.02, 0), fpL=0.40 * d, fpR=0.40 * d, fyL=0.3, fyR=0.3, tails=(0.2 * d, 0.2, 0.1))


def s_slam(t):
    """Three bounces, then down on the floor with a fist, and thrown back up off it."""
    p = t % 8; a = pulse(p, 3.35, 4.0, 5.6, 6.5); up = pulse(p, 6.1, 6.7, 6.9, 7.6); go = 1 - a; d = on(t) * go; return dict(hip=(0.05 * lr(t) * go, -0.12 * a, -0.05 - 0.10 * d - 0.42 * a + 0.16 * up), pitch=0.05 + 0.55 * a - 0.10 * up, bend=0.08 + 0.10 * d + 0.34 * a - 0.15 * up, twist=-0.25 * a, hp=0.05 + 0.15 * d - 0.25 * a - 0.25 * up, hL=(0.16 + 0.20 * up, 0.24 + 0.10 * a - 0.10 * up, -0.16 - 0.10 * d - 0.28 * a + 0.58 * up), hR=(0.16 + 0.20 * up + 0.10 * a, 0.24 - 0.40 * a - 0.10 * up, -0.16 - 0.10 * d + 0.20 * a + 0.58 * up), eL=(0.9, -0.3, -0.3), eR=(0.9, -0.5, 0.1), wL=(0.3, 0, 0), wR=(0.3, 0, 0), fL=(0.22, 0.24 * a, 0.12 * up), fR=(0.22, -0.34 * a, 0.12 * up), fpL=0.6 * up, fpR=0.9 * a + 0.6 * up, tails=(0.3 * a + 0.4 * up, 0.3 * a + 0.4 * up, 0.5 * a + 0.3 * up))


def s_spin(t):
    """Right round on one jump, lands it, holds it, and does it again."""
    p = t % 4; a = 2 * np.pi * tri((p - 0.5) / 1.4); air = np.where((p > 0.55) & (p < 1.85), sin(np.pi * clip((p - 0.55) / 1.3, 0, 1)), 0); w = pulse(p, 0.3, 0.7, 1.7, 2.1); o = pulse(p, 1.9, 2.3, 3.3, 3.95); d = on(t) * (1 - w); c, s, r = cos(a), sin(a), 0.13 + 0.12 * (1 - w)
    return dict(yaw=a, round=a, hip=(0, 0, 0.14 * air - 0.05 - 0.10 * d - 0.05 * o), bend=0.05 + 0.10 * d - 0.05 * w, hp=0.05 - 0.10 * o, hL=(0.14 - 0.08 * w + 0.34 * o, 0.18 + 0.04 * w - 0.10 * o, -0.10 + 0.10 * w + 0.16 * o), hR=(0.14 - 0.08 * w + 0.34 * o, 0.18 + 0.04 * w - 0.10 * o, -0.10 + 0.10 * w + 0.16 * o), eL=(0.9, -0.3, -0.4), eR=(0.9, -0.3, -0.4), fL=(r * c, -r * s, 0.16 * air), fR=(r * c, r * s, 0.16 * air), fyL=a + 0.15, fyR=-a + 0.15, fpL=0.7 * air, fpR=0.7 * air, tails=(0.9 * w, 0.9 * w, 0.8 * w))


def s_tide(t):
    """The whole body bends over like grass, one way and then the other, arms last."""
    s, c = sin(W * t / 4), sin(W * t / 4 - 0.7); d = on(t); return dict(hip=(0.16 * s, 0, -0.09 - 0.04 * d - 0.03 * np.abs(s)), roll=0.10 * s, side=0.36 * s, bend=-0.03, twist=0.10 * c, hp=-0.14, hr=-0.16 * s, hL=(0.10 + 0.26 * c, 0.08, 0.44 - 0.05 * np.abs(c)), hR=(0.10 - 0.26 * c, 0.08, 0.44 - 0.05 * np.abs(c)), eL=(0.8, -0.3, -0.4), eR=(0.8, -0.3, -0.4), wL=(0, 0.5 * c, 0), wR=(0, -0.5 * c, 0), fL=(0.27, 0.02, 0), fR=(0.27, 0.02, 0), fpL=0.5 * clip(-s, 0, 1), fpR=0.5 * clip(s, 0, 1), tails=(0.2, 0.2 + 0.2 * s, 0.1))


def s_pump(t):
    """One fist, twice a beat, straight up; everything else driving it."""
    q, d = 0.5 + 0.5 * cos(W * 2 * t), on(t); s = lr(t / 2); return dict(hip=(0.06 * s, 0.06, -0.12 - 0.06 * d), pitch=0.18, yaw=-0.25, bend=0.10 + 0.08 * d, twist=0.15, hp=-0.28 + 0.12 * d, hL=(0.08, 0.16 - 0.05 * q, 0.28 + 0.23 * q), eL=(0.9, 0.1, -0.5), wL=(0.2, 0, 0), hR=(0.22, -0.20 - 0.08 * d, -0.26), eR=(0.6, -0.8, 0.0), fL=(0.20, 0.26, 0), fR=(0.22, -0.24, 0), fpR=0.55 + 0.15 * d, fpL=0.12 * off(t), tails=(0.2, 0.2, 0.4 + 0.2 * d))


def s_skank(t):
    """Two steps and a kick back, arms cutting across the other way."""
    d, k = on(t, 1.5), step2(t + 0.5); L, R = d * (k > 0), d * (k < 0); s = L - R; return dict(hip=(-0.05 * s, 0.03, -0.10 + 0.06 * d), roll=0.10 * s, pitch=0.20, bend=0.14 + 0.10 * d, twist=0.50 * s, hp=-0.02 + 0.14 * d, hL=(0.22 - 0.26 * L, 0.32, -0.08 + 0.10 * R), hR=(0.22 - 0.26 * R, 0.32, -0.08 + 0.10 * L), eL=(1, -0.2, 0.0), eR=(1, -0.2, 0.0), wL=(0.4, 0, 0), wR=(0.4, 0, 0), fL=(0.15 - 0.12 * L, -0.44 * L + 0.14 * R, 0.44 * L), fR=(0.15 - 0.12 * R, -0.44 * R + 0.14 * L, 0.44 * R), fpL=1.0 * L, fpR=1.0 * R, tails=(0.6 * d, 0.6 * d, 0.5 * d))


def s_wings(t):
    """Big slow wings, up on the toes at the top of every stroke."""
    a = W * t / 4; u, v = 0.5 - 0.5 * cos(a), sin(a); return dict(hip=(0, 0.02 * v, -0.11 + 0.13 * u), pitch=0.04 - 0.08 * u, bend=0.14 - 0.26 * u, hp=0.02 - 0.34 * u, hL=(0.50 - 0.14 * np.abs(2 * u - 1), 0.05, -0.34 + 0.78 * u), hR=(0.50 - 0.14 * np.abs(2 * u - 1), 0.05, -0.34 + 0.78 * u), eL=(0.4, -0.5, -0.7), eR=(0.4, -0.5, -0.7), wL=(0.75 * v, 0, 0), wR=(0.75 * v, 0, 0), fL=(0.11, 0.02, 0), fR=(0.11, -0.02, 0), fpL=0.75 * u, fpR=0.75 * u, tails=(0.10 + 0.3 * u, 0.10 + 0.3 * u, 0.2 * u))


def s_climb(t):
    """Hand over hand up a rope that isn't there."""
    q = cos(np.pi * t); g = np.sign(q) * np.abs(q) ** 0.7; L, R = 0.5 + 0.5 * g, 0.5 - 0.5 * g; d = on(t); return dict(hip=(-0.05 * g, 0.02, -0.12 - 0.06 * d), roll=-0.06 * g, side=0.14 * g, twist=0.18 * g, bend=0.04 + 0.06 * d, hp=-0.30 + 0.10 * d, hL=(0.02, 0.20 + 0.05 * R, 0.02 + 0.47 * L), hR=(0.02, 0.20 + 0.05 * L, 0.02 + 0.47 * R), eL=(1, -0.1, -0.4), eR=(1, -0.1, -0.4), wL=(0.5, 0, 0), wR=(0.5, 0, 0), fL=(0.18, 0.12 * R, 0.24 * R), fR=(0.18, 0.12 * L, 0.24 * L), fpL=0.3 * R, fpR=0.3 * L)


def s_tilt(t):
    """Straight as a plank and further over than anybody should be able to go, then back."""
    p = t % 8; a = 0.62 * pulse(p, 0.4, 3.0, 4.6, 6.6); d = on(t) * (1 - pulse(p, 0.2, 0.8, 6.2, 7.4)); q = a / 0.62; return dict(hip=(0, 0.95 * sin(a) * 0.93, 0.95 * cos(a) - 0.95 - 0.02 - 0.07 * d), pitch=a, bend=0.03 + 0.08 * d - 0.05 * q, hp=-0.55 * q + 0.10 * d, hL=(0.11, 0.05 - 0.10 * q, -0.48), hR=(0.11, 0.05 - 0.10 * q, -0.48), eL=(0.5, -0.8, -0.3), eR=(0.5, -0.8, -0.3), wL=(0.2 - 0.5 * q, 0, 0), wR=(0.2 - 0.5 * q, 0, 0), fL=(0.12, 0.02, 0), fR=(0.12, -0.02, 0), tails=(0.05, 0.05, 0.5 * q))


SIGNATURES = [("lasso", s_lasso, 8), ("mill", s_mill, 4), ("box", s_box, 4), ("kick", s_kick, 4), ("glide", s_glide, 8), ("shake", s_shake, 4), ("bow", s_bow, 8), ("crawl", s_crawl, 4), ("lock", s_lock, 8), ("roof", s_roof, 4), ("slam", s_slam, 8), ("spin", s_spin, 4), ("tide", s_tide, 4), ("pump", s_pump, 4), ("skank", s_skank, 4), ("wings", s_wings, 4), ("climb", s_climb, 4), ("tilt", s_tilt, 8)]


def sung(fn):
    """The same move by somebody with a microphone in the right hand."""
    def f(t):
        P = fn(t); [P.pop(k, None) for k in ("hR", "wR")]; P["micR"] = 1.0; P["eR"] = (1, 0.0, -0.1); P["hy"] = P.get("hy", 0.0) * 0.5; return P
    f.__doc__ = fn.__doc__; return f


# name in Festi, function, beats in the loop
MOVES = [
    ("still", still, 8), ("bounce", bounce, 4), ("stomp", stomp, 4), ("headbang", headbang, 8), ("wave", wave, 4), ("reach", reach, 8), ("robot", robot, 8), ("circle", circle, 8), ("jump", jump, 4), ("float", float_, 8), ("kneel", kneel, 8), ("run", d_run, 2),
    ("a.stand", a_stand, 8), ("a.rage", a_rage, 8), ("a.stomp", a_stomp, 4), ("a.bang", a_bang, 8), ("a.jump", a_jump, 8), ("a.preach", a_preach, 8), ("a.lean", a_lean, 8), ("a.spread", a_spread, 8), ("a.conduct", a_conduct, 8), ("a.low", a_low, 8), ("a.walk", a_walk, 2), ("a.run", a_run, 2),
    ("c.idle", c_idle, 8), ("c.nod", c_nod, 4), ("c.bounce", c_bounce, 4), ("c.fist", c_fist, 4), ("c.jump", c_jump, 8), ("c.jump2", c_jump2, 4), ("c.bang", c_bang, 8), ("c.clap", c_clap, 4), ("c.phone", c_phone, 8), ("c.sway", c_sway, 4), ("c.mosh", c_mosh, 8), ("c.low", c_low, 8), ("c.cheer", c_cheer, 8), ("c.point", c_point, 4), ("c.hold", c_hold, 8), ("c.surf", c_surf, 8),
    ("a.fists", a_fists, 8), ("a.wall", a_wall, 4), ("a.scream", a_scream, 8), ("i.leap", i_leap, 4), ("i.climb", i_climb, 4),
    ("a.march", a_march, 8), ("a.fold", a_fold, 8), ("a.fling", a_fling, 8), ("a.strut", a_strut, 8), ("a.skip", a_skip, 8), ("a.sky", a_sky, 8), ("a.edge", a_edge, 8), ("c.chop", c_chop, 4), ("c.reach", c_reach, 8),
    ("a.singwalk", a_singwalk, 8), ("walk", d_walk, 2), ("a.fly", a_fly, 8), ("march", d_march, 8), ("push", d_push, 4), ("c.flare", c_flare, 8), ("c.foam", c_foam, 4), ("c.hammer", c_hammer, 4), ("c.flag", c_flag, 8),
    ("x.smoke", x_smoke, 8), ("x.drink", x_drink, 8), ("x.line", x_line, 8), ("x.needle", x_needle, 8), ("x.gone", x_gone, 8),
    ("i.flip", i_flip, 4), ("i.back", i_back, 4), ("i.cannon", i_cannon, 4), ("i.cork", i_cork, 4), ("i.walk", i_walk, 4), ("i.wheel", i_wheel, 4), ("a.surf", a_surf, 8),
] + SIGNATURES + [(f"a.{n}", sung(f), b) for n, f, b in SIGNATURES]
ONCE = {"i.leap", "i.climb", "i.flip", "i.back", "i.cannon", "i.cork", "i.walk", "i.wheel"}  # played through, not looped
# metres of ground covered by one loop of each gait: a foot on the ground must not slide
TRAVEL = {"a.walk": 1.30, "a.run": 2.60, "run": 2.60, "a.singwalk": 5.20, "walk": 1.30}
LATE = ("hL", "hR", "wL", "wR", "tails")  # what follows through
SHARP = {"robot", "lock", "a.lock", "box", "a.box", "pump", "a.pump"}


def frames(fn, beats, name=""):
    T = beats * STEP; t = np.arange(T) / STEP; P = fn(t)
    if name not in SHARP and name not in ONCE and not name.endswith(("walk", "run")):
        for k in LATE:
            if k in P: P[k] = tuple(lag(c, T) for c in P[k])
        for k in ("hp", "hy", "twist"):
            if k in P: P[k] = lag(P[k], T, 0.5, 0.35)
    return P, T
