"""Everybody and every move in one Blender file, and that file packed small for Festi (apps/web/src/festival/assets/people.pack)."""
import json
import os
import gzip, struct
import bpy
import bmesh
import numpy as np
import moves as M
import people as P
import rig as R
import look as K

HELD = {P.METAL, P.JOINT, P.CUP, P.BOTTLE, P.STRAW, P.NEEDLE, P.PHONE, P.FLARE, P.FOAM, P.HAMMER, P.FLAG}
TOYS = (P.FLARE, P.FOAM, P.HAMMER, P.FLAG)
# who holds what, and how many triangles they get close up, in the middle and far away
CAST = {"artist": ((15000, 3200), {P.METAL, P.JOINT, P.CUP, P.BOTTLE, P.STRAW, P.NEEDLE}), "dancer": ((6500, 1500), set()), "dancer2": ((6500, 1500), set())}
CAST |= {f"fan{i}": ((4600, 850, 170), {P.PHONE, P.JOINT, P.CUP, P.BOTTLE, P.STRAW, P.NEEDLE, *TOYS}) for i in range(1, 7)}
SCALE = 2.4  # metres a stored coordinate of 1 stands for


def value(ob, name): v = np.empty(len(ob.data.vertices)); ob.data.attributes[name].data.foreach_get("value", v); return v


def only(ob, name, keep):
    """A copy with just the vertices whose material passes."""
    c = ob.copy(); c.data = ob.data.copy(); c.name = c.data.name = name; bpy.context.scene.collection.objects.link(c); m = np.rint(value(c, "mat")).astype(int); bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(~np.array([keep(x) for x in m]))[0]], context="VERTS"); bm.to_mesh(c.data); bm.free(); return c


def repaint(lo, full):
    """Thinning a mesh averages its material numbers, and halfway from glove to skin is a bottle. Give every point the material of the nearest original one."""
    from mathutils.kdtree import KDTree
    m = np.rint(value(full, "mat")); kd = KDTree(len(m)); [kd.insert(v.co, v.index) for v in full.data.vertices]; kd.balance()
    lo.data.attributes["mat"].data.foreach_set("value", np.array([m[kd.find(v.co)[1]] for v in lo.data.vertices], np.float32)); return lo


def build(here, cache):
    sc = bpy.context.scene; r = R.armature("Rig"); mat = K.material(); kit = bpy.data.collections.new("Export"); sc.collection.children.link(kit)
    for name, (levels, holds) in CAST.items():
        with bpy.data.libraries.load(os.path.join(cache, name + ".blend")) as (a, b): b.objects = [name]
        full = b.objects[0]; full.name = "full"; sc.collection.objects.link(full); full.modifiers.clear(); full.parent = None
        if name == "artist": [setattr(d, "value", P.TRIM) for d, v in zip(full.data.attributes["mat"].data, full.data.vertices) if round(d.value) == P.METAL and abs(v.co.x) < .12 and .94 < v.co.z < 1.06]  # a buckle isn't a microphone
        if name.startswith("fan"):
            t = P.toys(); [P.skin(o, r, rigid="hand.R") for o in t]; full = P.join([full] + t, "full")
        for k, tris in enumerate(levels):
            body = only(full, "body", lambda m: m not in HELD); lo = repaint(P.thin(body, tris, "lo"), body); bits = [lo]
            for h in sorted(holds):
                if k == 2 and h != P.PHONE and h not in TOYS: continue
                p = only(full, "prop", lambda m: m == h); n = sum(len(q.vertices) - 2 for q in p.data.polygons); want = {0: 170 if name == "artist" else 260 if h in TOYS else 90, 1: 90 if h in TOYS else 40, 2: 18 if h in TOYS else 12}[k]; t = P.thin(p, min(n, want), "held"); repaint(t, p); P.drop(p); bits.append(t)
            o = P.join(bits, f"{name}.{k}") if len(bits) > 1 else lo; o.name = o.data.name = f"{name}.{k}"; P.drop(body)
            for col in list(o.users_collection): col.objects.unlink(o)
            kit.objects.link(o); o.modifiers.clear(); o.modifiers.new("Armature", "ARMATURE").object = r; o.data.materials.clear(); o.data.materials.append(mat); print("LOD", o.name, len(o.data.vertices), sum(len(q.vertices) - 2 for q in o.data.polygons))
        P.drop(full)
    for name, fn, beats in M.MOVES:
        pose, T = M.frames(fn, beats, name); a = R.action(r, name, R.solve(pose, T)); a.use_cyclic = name not in M.ONCE; a["beats"] = beats; print("MOVE", name, T)
    # a line-up to look at when the file is opened: everyone with a rig of their own, moving
    show = bpy.data.collections.new("Line-up"); sc.collection.children.link(show); parts = ["a.rage", "stomp", "bounce", "c.jump", "c.fist", "c.sway", "c.mosh", "c.bang", "c.cheer"]
    for i, (name, mv) in enumerate(zip(CAST, parts)):
        q = r.copy(); q.data = r.data; q.name = f"Rig {name}"; show.objects.link(q); q.location = ((i - 4) * 1.2, 0, 0); act = bpy.data.actions[mv]; q.animation_data_clear(); q.animation_data_create(); q.animation_data.action = act; q.animation_data.action_slot = act.slots[0]
        o = bpy.data.objects.new(f"{name} on show", bpy.data.objects[f"{name}.0"].data); show.objects.link(o); o.parent = q; o.modifiers.new("Armature", "ARMATURE").object = q
    K.studio(cam=(0, -11, 2.2), at=(0, 0, 1.0), lens=36); kit.hide_viewport = kit.hide_render = True; sc.frame_start, sc.frame_end = 1, 96; sc.frame_set(1); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, "festival-people.blend"), compress=True)


# ------------------------------------------------------------------ out to Festi: x stays, Blender's z is up (y there), Blender's -y is toward the crowd (z there)

def swap(v): return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def packed(ob):
    me = ob.data; me.calc_loop_triangles(); n = len(me.vertices); co = np.empty(n * 3); me.vertices.foreach_get("co", co); no = np.empty(n * 3); me.vertices.foreach_get("normal", no); tri = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get("vertices", tri)
    co, no = swap(co.reshape(-1, 3)), swap(no.reshape(-1, 3)); at = {g.index: R.NAMES.index(g.name) for g in ob.vertex_groups if g.name in R.NAMES}; bones = np.zeros((n, 4), np.uint8); w = np.zeros((n, 4))
    for v in me.vertices:
        best = sorted(((g.weight, at[g.group]) for g in v.groups if g.group in at), reverse=True)[:4] or [(1, 0)]
        for k, (a, b) in enumerate(best): bones[v.index, k] = b; w[v.index, k] = a
    w /= w.sum(1, keepdims=True); q = np.floor(w * 255).astype(int); q[:, 0] += 255 - q.sum(1); mat, ao = np.rint(value(ob, "mat")), value(ob, "ao")
    pos = np.zeros((n, 4), np.int16); pos[:, :3] = np.rint(np.clip(co / SCALE, -1, 1) * 32767); nor = np.zeros((n, 4), np.int8); nor[:, :3] = np.rint(no * 127); paint = np.zeros((n, 4), np.uint8); paint[:, 0] = mat; paint[:, 1] = np.rint(np.clip(ao, 0, 1) * 255)
    assert n < 65536; return {"position": pos, "normal": nor, "bone": bones, "weight": q.astype(np.uint8), "paint": paint, "index": tri.astype(np.uint16)}


def sampled(r, act):
    """One row a frame: for every bone, a turn (quaternion) and a shift, so that a point goes to turn * point + shift."""
    a, b = (int(x) for x in act.frame_range); n = b - a; r.animation_data_create(); r.animation_data.action = act; r.animation_data.action_slot = act.slots[0]; Q, S = np.empty((n, len(R.NAMES), 4)), np.empty((n, len(R.NAMES), 3)); inv = {k: r.data.bones[k].matrix_local.inverted() for k in R.NAMES}
    for i in range(n):
        bpy.context.scene.frame_set(a + i)
        for j, k in enumerate(R.NAMES): m = r.pose.bones[k].matrix @ inv[k]; q = m.to_quaternion(); Q[i, j] = (q.x, q.z, -q.y, q.w); t = m.to_translation(); S[i, j] = (t.x, t.z, -t.y)
    for i in range(1, n): f = (Q[i] * Q[i - 1]).sum(-1) < 0; Q[i][f] *= -1
    return Q, S


def export(here):
    out = os.path.normpath(os.path.join(here, "..", "..", "apps", "web", "src", "festival", "assets")); os.makedirs(out, exist_ok=True); r = bpy.data.objects["Rig"]; blobs, size = [], 0; head = {"scale": SCALE, "shift": 4, "step": M.STEP, "bones": R.NAMES, "meshes": {}, "moves": {}}
    def put(a):
        nonlocal size
        b = a.tobytes(); at = size; b += b"\0" * (-len(b) % 4); blobs.append(b); size += len(b); return at
    for o in sorted(bpy.data.collections["Export"].objects, key=lambda x: x.name):
        d = packed(o); head["meshes"][o.name] = {"vertices": len(d["position"]), "indices": len(d["index"]), **{k: put(v) for k, v in d.items()}}
    lineup = bpy.data.collections["Line-up"]; lineup.hide_viewport = True; rows = []; row = 0
    for name, _, beats in M.MOVES:
        Q, S = sampled(r, bpy.data.actions[name]); once = name in M.ONCE; Q, S = np.concatenate([Q, Q[-1:] if once else Q[:1]]), np.concatenate([S, S[-1:] if once else S[:1]]); f = (Q[-1] * Q[-2]).sum(-1) < 0
        if f.any(): Q[-1][f] *= -1
        cell = np.zeros((len(Q), len(R.NAMES) * 2, 4)); cell[:, 0::2] = Q; cell[:, 1::2, :3] = S / head["shift"]; assert np.abs(cell).max() <= 1.0001, (name, np.abs(cell).max()); rows.append(np.rint(np.clip(cell, -1, 1) * 32767).astype(np.int16)); head["moves"][name] = {"row": row, "frames": len(Q) - 1, "beats": beats, "once": once, "travel": M.TRAVEL.get(name, 0)}; row += len(Q)
    head["rows"] = row; head["poses"] = put(np.concatenate(rows)); lineup.hide_viewport = False; j = json.dumps(head, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    with open(os.path.join(out, "people.pack"), "wb") as f: f.write(gzip.compress(b"FEST" + struct.pack("<I", len(j)) + j + b"".join(blobs), 9, mtime=0))
    print("OUT people.pack", round((size + len(j)) / 1e6, 2), "MB", row, "rows", len(R.NAMES), "bones")
