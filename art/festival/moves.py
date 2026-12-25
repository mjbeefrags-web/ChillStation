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

def i_leap(t):
    """Off the edge: run up, arms out, belly first. One pass, not a loop."""
    u = tri(t / 3.0); return dict(hip=(0, 0, 0.02 * (1 - u)), pitch=0.15 + 1.15 * u, bend=0.10 - 0.34 * u, hp=-0.10 - 0.45 * u, hL=(0.14 + 0.36 * u, 0.12, -0.10 + 0.40 * u), hR=(0.14 + 0.36 * u, 0.12, -0.05 + 0.38 * u), eL=(0.5, -0.6, -0.4), eR=(0.5, -0.6, -0.4), wL=(-0.4 * u, 0, 0), wR=(-0.4 * u, 0, 0), fL=(0.13, 0.30 * (1 - u) - 0.70 * u, 0.10 + 0.70 * u), fR=(0.14, -0.30 * (1 - u) - 0.55 * u, 0.12 + 0.62 * u), fpL=0.3 + 0.9 * u, fpR=0.6 + 0.7 * u)
def i_climb(t):
    """Hauling themselves over the lip of the stage. One pass."""
    p = t / 4; push, over = tri(p / 0.45), tri((p - 0.45) / 0.55); return dict(hip=(0, -0.25 * (1 - over), -0.55 * (1 - push) - 0.30 * push * (1 - over) - 0.05), pitch=0.45 * push * (1 - over) + 0.15, bend=0.30 * (1 - over) + 0.06, hp=-0.45 * (1 - over), hL=(0.16, 0.30, 0.30 - 0.72 * push + 0.30 * over), hR=(0.16, 0.30, 0.30 - 0.72 * push + 0.30 * over), eL=(0.9, -0.4, 0.2), eR=(0.9, -0.4, 0.2), wL=(-0.9 * (1 - over), 0, 0), wR=(-0.9 * (1 - over), 0, 0), fL=(0.18, 0.30 * push * (1 - over) + 0.05, 0.36 * push * (1 - over)), fR=(0.15, -0.35 * (1 - over), 0.10 * push * (1 - over)), fpR=0.8 * (1 - over))


# name in Festi, function, beats in the loop
MOVES = [
    ("still", still, 8), ("bounce", bounce, 4), ("stomp", stomp, 4), ("headbang", headbang, 8), ("wave", wave, 4), ("reach", reach, 8), ("robot", robot, 8), ("circle", circle, 8), ("jump", jump, 4), ("float", float_, 8), ("kneel", kneel, 8), ("run", d_run, 2),
    ("a.stand", a_stand, 8), ("a.rage", a_rage, 8), ("a.stomp", a_stomp, 4), ("a.bang", a_bang, 8), ("a.jump", a_jump, 8), ("a.preach", a_preach, 8), ("a.lean", a_lean, 8), ("a.spread", a_spread, 8), ("a.conduct", a_conduct, 8), ("a.low", a_low, 8), ("a.walk", a_walk, 2), ("a.run", a_run, 2),
    ("c.idle", c_idle, 8), ("c.nod", c_nod, 4), ("c.bounce", c_bounce, 4), ("c.fist", c_fist, 4), ("c.jump", c_jump, 8), ("c.jump2", c_jump2, 4), ("c.bang", c_bang, 8), ("c.clap", c_clap, 4), ("c.phone", c_phone, 8), ("c.sway", c_sway, 4), ("c.mosh", c_mosh, 8), ("c.low", c_low, 8), ("c.cheer", c_cheer, 8), ("c.point", c_point, 4), ("c.hold", c_hold, 8), ("c.surf", c_surf, 8),
    ("a.fists", a_fists, 8), ("a.wall", a_wall, 4), ("a.scream", a_scream, 8), ("i.leap", i_leap, 4), ("i.climb", i_climb, 4),
    ("x.smoke", x_smoke, 8), ("x.drink", x_drink, 8), ("x.line", x_line, 8), ("x.needle", x_needle, 8), ("x.gone", x_gone, 8),
]
ONCE = {"i.leap", "i.climb"}  # played through, not looped
# metres of ground covered by one loop of each gait: a foot on the ground must not slide
TRAVEL = {"a.walk": 1.30, "a.run": 2.60, "run": 2.60}
LATE = ("hL", "hR", "wL", "wR", "tails")  # what follows through
SHARP = {"robot"}


def frames(fn, beats, name=""):
    T = beats * STEP; t = np.arange(T) / STEP; P = fn(t)
    if name not in SHARP and name not in ONCE and not name.endswith(("walk", "run")):
        for k in LATE:
            if k in P: P[k] = tuple(lag(c, T) for c in P[k])
        for k in ("hp", "hy", "twist"):
            if k in P: P[k] = lag(P[k], T, 0.5, 0.35)
    return P, T
