"""One skeleton for everybody at the festival, and the maths that turns a described pose into bone positions.

Blender axes: x = the person's left, -y = the way they face, z = up. Metres. Rest pose: arms 45 degrees out."""
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector

A = math.sin(math.radians(45))
SH, EL, WR = 0.285, 0.255, 0.17  # upper arm, forearm, hand


def _arm(side):
    s = Vector((side * 0.19, 0.0, 1.435)); d = Vector((side * A, 0.0, -A))
    return s, s + d * SH, s + d * (SH + EL), s + d * (SH + EL + WR)


def _bones():
    b = [("hips", None, (0, 0, 0.95), (0, 0, 1.06)), ("spine", "hips", (0, 0, 1.06), (0, 0, 1.22)), ("chest", "spine", (0, 0, 1.22), (0, 0, 1.47)),
         ("neck", "chest", (0, 0.012, 1.47), (0, 0, 1.56)), ("head", "neck", (0, 0, 1.56), (0, 0, 1.80))]
    for n, side in (("L", 1), ("R", -1)):
        s, e, w, t = _arm(side)
        b += [(f"clav.{n}", "chest", (side * 0.025, -0.01, 1.43), s), (f"arm.{n}", f"clav.{n}", s, e), (f"fore.{n}", f"arm.{n}", e, w), (f"hand.{n}", f"fore.{n}", w, t)]
    for n, side in (("L", 1), ("R", -1)):
        x = side * 0.092
        b += [(f"thigh.{n}", "hips", (x, 0, 0.92), (x, -0.012, 0.50)), (f"shin.{n}", f"thigh.{n}", (x, -0.012, 0.50), (x, 0.012, 0.085)),
              (f"foot.{n}", f"shin.{n}", (x, 0.012, 0.085), (x, -0.125, 0.03)), (f"toe.{n}", f"foot.{n}", (x, -0.125, 0.03), (x, -0.19, 0.025))]
    # the tails of the artist's coat
    b += [("tail.L", "hips", (0.15, 0.02, 1.0), (0.17, 0.03, 0.45)), ("tail.R", "hips", (-0.15, 0.02, 1.0), (-0.17, 0.03, 0.45)), ("tail.B", "hips", (0, 0.12, 1.0), (0, 0.15, 0.45))]
    return [(n, p, Vector(h), Vector(t)) for n, p, h, t in b]


BONES = _bones()
NAMES = [b[0] for b in BONES]
HEAD = {b[0]: np.array(b[2]) for b in BONES}
TAIL = {b[0]: np.array(b[3]) for b in BONES}
PARENT = {b[0]: b[1] for b in BONES}


def armature(name="Rig"):
    data = bpy.data.armatures.new(name); ob = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for n, p, h, t in BONES:
        e = data.edit_bones.new(n); e.head, e.tail = h, t
        if p: e.parent = data.edit_bones[p]
        e.use_deform = not n.startswith("tail")
    bpy.ops.object.mode_set(mode="OBJECT"); ob.select_set(False)
    data.display_type = "STICK"
    return ob


# ------------------------------------------------------------------ pose maths, over all frames at once

def rx(a): return _r(a, 0)
def ry(a): return _r(a, 1)
def rz(a): return _r(a, 2)


def _r(a, axis):
    a = np.atleast_1d(np.asarray(a, float)); c, s = np.cos(a), np.sin(a); m = np.zeros((len(a), 3, 3)); m[:, axis, axis] = 1
    i, j = (axis + 1) % 3, (axis + 2) % 3
    m[:, i, i] = c; m[:, j, j] = c; m[:, i, j] = -s; m[:, j, i] = s
    return m


def v3x(v, T): return np.stack([np.broadcast_to(np.asarray(c, float), (T,)) for c in v], -1)
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def mv(m, v): return np.einsum("tij,tj->ti", m, np.broadcast_to(v, (m.shape[0], 3)))


def basis(d, pole):
    """Frame with its first axis along d and its second as near the pole as it can be."""
    d = unit(d); p = unit(pole - d * np.sum(pole * d, -1, keepdims=True)); return np.stack([d, p, np.cross(d, p)], -1)


def two_bone(start, target, pole, l1, l2):
    """Where the middle joint goes so that the end reaches the target, bending toward the pole."""
    v = target - start; dist = np.linalg.norm(v, axis=-1, keepdims=True); d = v / np.maximum(dist, 1e-6)
    L = np.clip(dist, abs(l1 - l2) + 0.02, (l1 + l2) * 0.998)
    ca = np.clip((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1); sa = np.sqrt(1 - ca * ca)
    side = unit(pole - d * np.sum(pole * d, -1, keepdims=True))
    mid = start + d * ca * l1 + side * sa * l1
    return mid, start + d * L


# from the wrist to the head of the microphone in the right hand, at rest
MIC = np.array([-A * 0.068, -0.128, -A * 0.068])


def mic_key(P, n, T): return np.broadcast_to(np.asarray(P[f"mic{n}"], float), (T,))[:, None] if f"mic{n}" in P else None


def solve(P, T):
    """P: the described pose (see moves.py), every value an array of T frames. Returns {bone: (rotation Tx3x3, head Tx3)}, both in the armature's space."""
    out = {}
    z = np.zeros(T)
    g = lambda k, d=0.0: np.broadcast_to(np.asarray(P.get(k, d), float), (T,))
    v3 = lambda k, d: np.stack([np.broadcast_to(np.asarray(c, float), (T,)) for c in P.get(k, d)], -1)
    hp = HEAD["hips"] + v3("hip", (0, 0, 0))
    R = rz(g("yaw")) @ rx(g("pitch")) @ ry(g("roll")) @ rz(g("turn"))
    out["hips"] = (R, hp)

    def child(n, local):
        PR, PH = out[PARENT[n]]; out[n] = (PR @ local, PH + mv(PR, HEAD[n] - HEAD[PARENT[n]]))
    bend = lambda k: rz(g("twist") * k) @ rx(g("bend") * k) @ ry(g("side") * k)
    child("spine", bend(0.45)); child("chest", bend(0.55))
    hd = lambda k: rz(g("hy") * k) @ rx(g("hp") * k) @ ry(g("hr") * k)
    child("neck", hd(0.4)); child("head", hd(0.6))
    CR, CH = out["chest"]
    for n, side in (("L", 1), ("R", -1)):
        rest_dir = TAIL[f"arm.{n}"] - HEAD[f"arm.{n}"]
        want = v3(f"h{n}", (0.12, 0.05, -0.5))            # hand from the shoulder: out, forward, up; in the chest's frame
        t_local = np.stack([side * want[:, 0], -want[:, 1], want[:, 2]], -1)
        up = np.clip((want[:, 2] + 0.15) / 0.65, 0, 1); shrug = up * 0.42 + g(f"shrug", 0.0)
        child(f"clav.{n}", ry(-side * shrug) @ rz(side * np.clip(want[:, 1], -0.3, 0.6) * -0.25))
        KR, KH = out[f"clav.{n}"]; start = KH + mv(KR, HEAD[f"arm.{n}"] - HEAD[f"clav.{n}"])
        target = CH + mv(CR, HEAD[f"arm.{n}"] - HEAD["chest"]) + mv(CR, t_local)
        # a hand that belongs to the head: the microphone, a cigarette, a fist. (how much, then where the wrist is: out, forward, up from the neck)
        for key, home in ((f"mic{n}", (0.05, 0.215, -0.02)), (f"face{n}", None)):
            if key not in P: continue
            if home is None: f4 = v3x(P[key], T); much, at = f4[:, :1], f4[:, 1:]
            else: much, at = g(key)[:, None], np.broadcast_to(np.array(home), (T, 3))
            HR, HH = out["head"]; target = target * (1 - much) + (HH + mv(HR, np.stack([side * at[:, 0], -at[:, 1], at[:, 2]], -1))) * much
        pole = v3(f"e{n}", (0.55, -0.35, -0.75)); pole = mv(CR, np.stack([side * pole[:, 0], -pole[:, 1], pole[:, 2]], -1))
        fix = mic_key(P, n, T)
        for again in range(6 if fix is not None else 1):
            mid, end = two_bone(start, target, pole, SH, EL)
            # the elbow is a hinge: both halves share the plane it bends in
            n_rest = np.array([[side * A, 0.0, A]]); axis = np.cross(mid - start, end - mid); weak = np.linalg.norm(axis, axis=-1, keepdims=True) < 1e-4
            axis = np.where(weak, np.cross(mid - start, pole), axis)
            B0 = basis(np.array([rest_dir]), n_rest * -side)
            U = basis(mid - start, axis) @ np.transpose(B0, (0, 2, 1)); F = basis(end - mid, axis) @ np.transpose(B0, (0, 2, 1))
            out[f"arm.{n}"] = (U, start); out[f"fore.{n}"] = (F, mid)
            w = v3(f"w{n}", (0.0, 0.0, 0.0))                  # wrist: curl, wave, turn
            d0 = unit(np.array([rest_dir])); about = lambda ax, a: _about(ax, a)
            out[f"hand.{n}"] = (F @ about(d0[0], w[:, 2]) @ about(np.array([0, side, 0.0]), w[:, 0]) @ about(np.cross(d0[0], [0, 1, 0]), w[:, 1]), end)
            if fix is not None:  # bring the microphone itself, not the wrist, to the mouth
                ball = end + mv(out[f"hand.{n}"][0], MIC * np.array([side * -1.0, 1, 1])); HR, HH = out["head"]
                target = target + (HH + mv(HR, np.array([side * 0.012, -0.150, 0.062])) - ball) * fix * 0.8
    HR, HH = out["hips"]
    for n, side in (("L", 1), ("R", -1)):
        f = v3(f"f{n}", (0.13, 0, 0)); foot = np.stack([side * f[:, 0], -f[:, 1], HEAD["foot.L"][2] + f[:, 2]], -1)
        fy, fp = g(f"fy{n}", 0.12) * side, g(f"fp{n}")
        start = HH + mv(HR, HEAD[f"thigh.{n}"] - HEAD["hips"])
        FR = rz(fy) @ rx(fp)
        if "air" in P:  # nothing to stand on: the feet go where the hips go, and are given from the hips
            foot = HH + mv(HR, np.stack([side * f[:, 0], -f[:, 1], f[:, 2]], -1)); FR = HR @ FR; pole = mv(HR, np.array([side * 0.12, -1.0, 0.15]))
        else:
            # going up on the toes lifts the ankle
            foot[:, 2] += np.sin(np.clip(fp, 0, 1.2)) * 0.11
            w = g("round"); pole = mv(rz(w + (fy - w) * 0.8 + (g("yaw") - w) * 0.35), np.array([side * 0.12, -1.0, 0.15])) + 0
        l1 = np.linalg.norm(TAIL[f"thigh.{n}"] - HEAD[f"thigh.{n}"]); l2 = np.linalg.norm(TAIL[f"shin.{n}"] - HEAD[f"shin.{n}"])
        mid, end = two_bone(start, foot, pole, l1, l2)
        P0 = np.array([[0.0, -1.0, 0.0]])
        for b, a, c in ((f"thigh.{n}", start, mid), (f"shin.{n}", mid, end)):
            B0 = basis(np.array([TAIL[b] - HEAD[b]]), P0); out[b] = (basis(c - a, pole) @ np.transpose(B0, (0, 2, 1)), a)
        out[f"foot.{n}"] = (FR, end)
        out[f"toe.{n}"] = (FR @ rx(-np.clip(fp, 0, 1.0)), end + mv(FR, HEAD[f"toe.{n}"] - HEAD[f"foot.{n}"]))
    t = v3("tails", (0, 0, 0))
    child("tail.L", rx(t[:, 0]) @ ry(-t[:, 1])); child("tail.R", rx(t[:, 0]) @ ry(t[:, 1])); child("tail.B", rx(-t[:, 2]))
    return out


def _about(axis, a):
    k = np.asarray(axis, float); k = k / np.linalg.norm(k); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    a = np.asarray(a)[:, None, None]; return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * (K @ K)


def action(rig, name, frames, first=1):
    """Write solved frames onto the armature as an ordinary Blender action, one key a frame."""
    T = len(frames["hips"][1]); act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data_create(); rig.animation_data.action = act
    rest = {n: np.array(rig.data.bones[n].matrix_local.to_3x3()) for n in NAMES}
    world = {n: frames[n][0] @ rest[n] for n in NAMES}
    times = np.arange(first, first + T, dtype=float)
    for n in NAMES:
        p = PARENT[n]
        # what the bone would be if only its parent had moved
        base = frames[p][0] @ rest[n] if p else np.broadcast_to(rest[n], (T, 3, 3))
        local = np.transpose(base, (0, 2, 1)) @ world[n]
        q = np.array([Matrix(m).to_quaternion() for m in local])
        for i in range(1, T):
            if np.dot(q[i], q[i - 1]) < 0: q[i] = -q[i]
        at = frames[p][1] + mv(frames[p][0], HEAD[n] - HEAD[p]) if p else np.broadcast_to(HEAD[n], (T, 3))
        loc = mv(np.transpose(base, (0, 2, 1)), frames[n][1] - at)
        rig.pose.bones[n].rotation_mode = "QUATERNION"
        paths = [("rotation_quaternion", q)] + ([("location", loc)] if np.abs(loc).max() > 1e-4 else [])
        for prop, vals in paths:
            for c in range(vals.shape[1]):
                f = act.fcurve_ensure_for_datablock(rig, f'pose.bones["{n}"].{prop}', index=c, group_name=n)
                f.keyframe_points.add(T); co = np.empty(T * 2); co[0::2] = times; co[1::2] = vals[:, c]
                f.keyframe_points.foreach_set("co", co); f.keyframe_points.foreach_set("interpolation", np.ones(T, dtype=np.int32)); f.update()
    act.use_frame_range = True; act.frame_start = first; act.frame_end = first + T; act.use_cyclic = True
    return act
