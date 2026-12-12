"""
Original score for the ChillStation campaign — fully synthesised, no sampled or
licensed material. Produces public/audio/bed.wav (42s, 44.1kHz stereo).

Design: a dark, building cinematic electronic bed at ~82 BPM. A deep sub-bass
hook-hit lands at ~0.93s (Scene 1's bass drop), a minor pad swells underneath,
kick + hats drive from the mid, and risers/impacts mark each scene boundary,
peaking at the logo reveal (~34s) then tailing out.

Run:  python scripts/make_audio.py
"""
import math
import os
import wave

import numpy as np

SR = 44100
DUR = 42.0
N = int(SR * DUR)
t = np.linspace(0, DUR, N, endpoint=False)
BPM = 82.0
BEAT = 60.0 / BPM

mix_l = np.zeros(N)
mix_r = np.zeros(N)

# scene boundaries (seconds) to mark with impacts/risers
SCENES = [0.933, 4.0, 9.0, 18.0, 26.0, 34.0]


def idx(ts):
    return int(ts * SR)


def add(buf, start, sig):
    a = idx(start)
    b = min(N, a + len(sig))
    if a < 0:
        sig = sig[-a:]
        a = 0
    buf[a:b] += sig[: b - a]


def env_exp(length, attack=0.004, decay=0.5):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    a = np.clip(tt / max(attack, 1e-4), 0, 1)
    d = np.exp(-tt / decay)
    return a * d


def note(freq, length, amp=0.3, attack=0.004, decay=0.5, detune=0.0):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    sig = np.sin(2 * np.pi * freq * tt)
    if detune:
        sig = 0.6 * sig + 0.4 * np.sin(2 * np.pi * freq * (1 + detune) * tt)
    # a touch of 2nd harmonic for body
    sig = 0.85 * sig + 0.15 * np.sin(2 * np.pi * 2 * freq * tt)
    return amp * sig * env_exp(length, attack, decay)


def kick(length=0.32, amp=0.9):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    f = 120 * np.exp(-tt * 24) + 46
    sig = np.sin(2 * np.pi * f * tt)
    env = np.exp(-tt / 0.14)
    click = np.exp(-tt / 0.004) * 0.4
    return amp * (sig * env + click)


def noise_burst(length, amp=0.25, hp=False, decay=0.05):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    sig = np.random.default_rng(int(length * 1000) + (1 if hp else 0)).standard_normal(n)
    env = np.exp(-tt / decay)
    return amp * sig * env


def riser(length=1.0, amp=0.3):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    rng = np.random.default_rng(7)
    sig = rng.standard_normal(n)
    # rising amplitude + rising pitch shimmer
    env = (tt / length) ** 2
    shimmer = np.sin(2 * np.pi * (400 + 2500 * (tt / length)) * tt) * 0.3
    return amp * (sig * 0.5 + shimmer) * env


def boom(length=2.2, amp=0.8, base=44):
    n = int(length * SR)
    tt = np.linspace(0, length, n, endpoint=False)
    f = base * np.exp(-tt * 1.2) + base * 0.6
    sig = np.sin(2 * np.pi * f * tt)
    env = np.exp(-tt / 0.9)
    return amp * sig * env


# --- Pad chord progression (minor, cinematic): Am - F - C - G over C major ---
# section chords as frequency sets (low-mid voicings)
CHORDS = [
    [110.0, 164.81, 220.0, 329.63],  # Am
    [87.31, 174.61, 261.63, 349.23],  # F
    [130.81, 196.0, 261.63, 392.0],   # C
    [98.0, 196.0, 246.94, 392.0],     # G
]
# roots for the sub bass
SUB_ROOTS = [55.0, 43.65, 65.41, 49.0]

# lay pads across the whole piece, 1 chord per 4 beats, swelling
pad_l = np.zeros(N)
pad_r = np.zeros(N)
bars = int(DUR / (BEAT * 4)) + 1
for bar in range(bars):
    start = bar * BEAT * 4
    chord = CHORDS[bar % 4]
    length = BEAT * 4 + 0.6
    # swell grows over the piece
    grow = 0.1 + 0.22 * min(1.0, start / 30.0)
    for j, fr in enumerate(chord):
        sig = note(fr, length, amp=grow * (0.9 - j * 0.12), attack=0.5, decay=length * 0.6, detune=0.004)
        add(pad_l, start, sig)
        add(pad_r, start, note(fr, length, amp=grow * (0.9 - j * 0.12), attack=0.5, decay=length * 0.6, detune=-0.004))

mix_l += pad_l
mix_r += pad_r

# --- sub bass pulse per beat, entering after the hook hit ---
total_beats = int(DUR / BEAT)
for i in range(total_beats):
    bt = i * BEAT
    if bt < 0.9:
        continue
    bar = int(bt / (BEAT * 4)) % 4
    root = SUB_ROOTS[bar]
    amp = 0.33 if bt >= 9 else 0.22
    sig = note(root, BEAT * 0.95, amp=amp, attack=0.01, decay=BEAT * 0.7)
    add(mix_l, bt, sig)
    add(mix_r, bt, sig)

# --- the hook hit at 0.933s: big boom + sub + noise swell ---
add(mix_l, 0.933, boom(2.4, amp=0.85))
add(mix_r, 0.933, boom(2.4, amp=0.85))
add(mix_l, 0.4, riser(0.55, amp=0.25))
add(mix_r, 0.4, riser(0.55, amp=0.25))

# --- kick from scene 3 (9s) to the finale, on the beat; hats on the 8ths ---
for i in range(total_beats):
    bt = i * BEAT
    if 8.5 <= bt < 34.5:
        k = kick(amp=0.55 if bt < 18 else 0.72)
        add(mix_l, bt, k)
        add(mix_r, bt, k)
    if 9.0 <= bt < 34.0:
        for h in (0.5,):
            hb = noise_burst(0.06, amp=0.07, hp=True, decay=0.03)
            add(mix_l, bt + h * BEAT, hb)
            add(mix_r, bt + h * BEAT, hb)

# --- scene-boundary risers + impacts ---
for s in SCENES:
    if s < 0.95:
        continue
    add(mix_l, s - 1.0, riser(1.0, amp=0.28))
    add(mix_r, s - 1.0, riser(1.0, amp=0.28))
    add(mix_l, s, boom(1.8, amp=0.6))
    add(mix_r, s, boom(1.8, amp=0.6))
    add(mix_l, s, noise_burst(0.4, amp=0.18, decay=0.12))
    add(mix_r, s, noise_burst(0.4, amp=0.18, decay=0.12))

# --- finale logo stinger at 34s + sustained chord to the end ---
add(mix_l, 34.0, boom(3.0, amp=0.95, base=50))
add(mix_r, 34.0, boom(3.0, amp=0.95, base=50))
for fr in [130.81, 196.0, 261.63, 392.0, 523.25]:
    add(mix_l, 34.0, note(fr, 8.0, amp=0.12, attack=0.2, decay=6.0, detune=0.004))
    add(mix_r, 34.0, note(fr, 8.0, amp=0.12, attack=0.2, decay=6.0, detune=-0.004))

# --- simple stereo slap-delay on a copy for space ---
delay = int(0.22 * SR)
fb = np.zeros(N)
fb[delay:] += mix_l[:-delay] * 0.25
mix_r += fb
fb2 = np.zeros(N)
fb2[int(0.33 * SR):] += mix_r[: -int(0.33 * SR)] * 0.2
mix_l += fb2

# --- master: gentle fade in/out, soft limiter, normalise ---
fade_in = int(0.15 * SR)
fade_out = int(1.6 * SR)
for buf in (mix_l, mix_r):
    buf[:fade_in] *= np.linspace(0, 1, fade_in)
    buf[-fade_out:] *= np.linspace(1, 0, fade_out)

stereo = np.stack([mix_l, mix_r], axis=1)
# soft clip
stereo = np.tanh(stereo * 0.9)
peak = np.max(np.abs(stereo))
if peak > 0:
    stereo = stereo / peak * 0.95

pcm = (stereo * 32767).astype(np.int16)

out_dir = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.abspath(os.path.join(out_dir, "bed.wav"))
with wave.open(out_path, "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())

print(f"wrote {out_path}  ({DUR:.1f}s, {SR}Hz stereo, {os.path.getsize(out_path)//1024} KB)")
