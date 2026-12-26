"""The Ribcage: a stage inside the chest of something enormous. Steel ribs over real rigging, a spine that lights up with the beat.

Written in Festi's own coordinates (x right, y up, z toward the crowd, metres) so every number can be checked against the show:
the deck is 2.2 up, the light bars hang at 22 and 16, the runway is 7.2 wide and 1.45 up, the island is 6.5 across at z = 46."""
import json
import math
import os
import gzip, struct
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import people as P
import look as K

STEEL, DECK, BLACK, CONE, GLOW, RIB, EMBER, CLOTH, CASE, WALL, GRILLE, HAZARD, LAMP, RAIL, DUST, ROCK, SKIN, MACHINE, EYE, GOLD, TUBE = range(21)
SHOW = {ROCK: (.20, .13, .10), SKIN: (.42, .36, .33), MACHINE: (.10, .10, .12), EYE: (1, .1, .02), GOLD: (1, .7, .15), TUBE: (1, .05, .05), STEEL: (.16, .16, .18), DECK: (.03, .03, .035), BLACK: (.02, .02, .025), CONE: (.09, .09, .10), GLOW: (1, .25, .6), RIB: (.11, .10, .11), EMBER: (1, .3, .05), CLOTH: (.02, .015, .03), CASE: (.05, .05, .06), WALL: (.22, .21, .21), GRILLE: (.04, .04, .045), HAZARD: (.8, .55, .05), LAMP: (1, .9, .7), RAIL: (.3, .3, .32), DUST: (.8, .8, .8)}
FAR = 100.0  # metres a stored coordinate of 1 stands for
parts = []


def V(x, y, z): return Vector((x, -z, y))
def add(ob, mat, part=0):
    """part: what it moves with. 0 the stage, 1 the head, 2 its jaw, 3 and 4 the two hands."""
    P.paint(ob, mat); ob.data.attributes.new("part", "FLOAT", "POINT").data.foreach_set("value", np.full(len(ob.data.vertices), part, float)); parts.append(ob); return ob
def box(x, y, z, w, h, d, mat, bevel=0.0, turn=0.0, tip=0.0): return add(P.box(V(x, y, z), (w, d, h), "box", (tip, 0, turn), bevel), mat)
def rod(a, b, r, mat, seg=6): return add(P.tube([(V(*a), r, r), (V(*b), r, r)], seg, up=(.3, .9, .2)), mat)


def truss(a, b, size=.7, bay=1.4, mat=STEEL, r=.045):
    """Four pipes and a zigzag between them."""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized(); v = d.cross(u); n = max(1, round((b - a).length / bay)); h = size / 2; c = [u * h + v * h, u * h - v * h, -u * h - v * h, -u * h + v * h]
    for k in c: rod(a + k, b + k, r, mat, 6)
    for i in range(n):
        p, q = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
        for j in range(4): e, f = c[j], c[(j + 1) % 4]; rod(p + (e if i % 2 else f), q + (f if i % 2 else e), r * .55, mat, 4)


def driver(x, y, z, r, turn, seg=16):
    """A loudspeaker cone, set into the front of its box."""
    m = Matrix.Translation(V(x, y, z)) @ Matrix.Rotation(turn, 4, "Z"); rings = [(1.0, .02), (.93, .035), (.88, .015), (.80, -.02), (.34, -.13), (.30, -.10), (.16, -.06), (.0001, -.045)]; vs, fs = [], []
    for k, dep in rings:
        for s in range(seg): a = 2 * math.pi * s / seg; vs.append(m @ Vector((math.cos(a) * r * k, -dep * r * 2.2, math.sin(a) * r * k)))
    for i in range(len(rings) - 1):
        for s in range(seg): a, b = i * seg + s, i * seg + (s + 1) % seg; fs.append((a, b, b + seg, a + seg))
    o = P.mesh("cone", vs, fs); add(o, CONE)


def cabinet(x, y, z, w, h, d, turn=0.0, cones=2):
    box(x, y, z, w * .985, h * .97, d, BLACK, .03, turn); f = Matrix.Rotation(turn, 3, "Z")
    for k in range(cones): o = f @ Vector((((k + .5) / cones - .5) * w, -d / 2 - .012, 0)); driver(x + o.x, y, z - o.y, min(h * .44, w / cones * .44), turn)


def array(x, z, top, n, turn):
    """A hanging line of boxes that curls in under itself."""
    y, zz, tilt = top, z, 0.0
    for i in range(n):
        h = .62; m = Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X"); o = box(x, y - h / 2, zz, 2.3, h * .94, 1.0, BLACK, .03, turn, tilt)
        for side in (-1, 1):
            c = m @ Vector((side * .62, -.515, 0)); g = P.box(V(x, y - h / 2, zz) + c, (.95, .03, h * .74), "g", (tilt, 0, turn), 0); add(g, GRILLE)
        c = m @ Vector((0, -.52, 0)); add(P.box(V(x, y - h / 2, zz) + c, (.16, .04, h * .80), "g", (tilt, 0, turn), 0), RAIL)
        y -= h * math.cos(tilt); zz -= h * math.sin(tilt); tilt += .004 + .0032 * i
    box(x, top + .16, z, 2.4, .14, 1.1, STEEL, 0, turn); rod((x - .8, top + .2, z), (x - .8, top + 5, z), .025, STEEL, 4); rod((x + .8, top + .2, z), (x + .8, top + 5, z), .025, STEEL, 4)


def curve(points, n):
    p = [Vector(q) for q in points]; p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]; out = []
    for i in range(n + 1):
        t = i / n * (len(p) - 3); k = min(int(t), len(p) - 4); f = t - k; a, b, c, d = p[k:k + 4]; out.append(.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return out


def rib(side, z, reach, k):
    path = curve([(side * 26.6, -.5, z), (side * 29.2, 7, z), (side * 29.3, 15.5, z), (side * 26.0, 23.5, z), (side * 18.5, 29.0, z), (side * reach, 31.6, z)], 26); n = len(path); ring, ember = [], []
    for i, c in enumerate(path):
        u = i / (n - 1); w = (1.25 - .95 * u ** 1.5) * (1 + .10 * math.sin(i * 1.9 + k)); ring.append((V(*c), w * .55, w * .95, 3.2))
        if 1 <= i < n - 1: ember.append((V(*c) + Vector((0, -w * .545, 0)), .05 + .03 * (1 - u), .05))
    add(P.tube(ring, 14, up=(1, 0, .01)), RIB); add(P.tube(ember, 5, up=(0, 1, .01)), EMBER)
    for i in range(3, n - 3, 4):  # collars where the pieces bolt together
        c, d = path[i], path[i + 1]; w = ring[i][2] * 1.13; add(P.tube([(V(*c), ring[i][1] * 1.13, w, 3.2), (V(*c.lerp(d, .22)), ring[i][1] * 1.13, w, 3.2)], 14, up=(1, 0, .01)), STEEL)


def barrier(a, b, step=1.25):
    """Crowd barrier: a panel, a rail and a foot, one after another."""
    a, b = Vector(a), Vector(b); n = max(1, round((b - a).length / step)); d = (b - a) / n; t = math.atan2(-d.z, d.x)
    for i in range(n):
        c = a + d * (i + .5); box(c.x, .56, c.z, d.length * .97, 1.0, .05, RAIL, 0, t); box(c.x, 1.10, c.z, d.length * .99, .09, .12, RAIL, .02, t); q = Vector((-d.z, 0, d.x)).normalized() * -.45; box(c.x + q.x, .06, c.z + q.z, d.length * .97, .05, .95, RAIL, 0, t)


def ribcage():
    # --- the ribs, front to back, and the spine they hang from
    for k, (z, reach) in enumerate(((-12.6, 7.5), (-7.6, 6.2), (-2.6, 5.0), (2.4, 3.8))):
        for s in (-1, 1): rib(s, z, reach, k)
    sp = curve([(0, 31.0, -14), (0, 32.2, -8), (0, 32.7, -1), (0, 31.8, 5), (0, 29.6, 8.5)], 20)
    for i, c in enumerate(sp):
        w = 1.0 + .55 * math.sin(i / 20 * math.pi); d = (sp[min(i + 1, 20)] - sp[max(i - 1, 0)]).normalized(); a = c + d * .42; q = lambda p: V(*p)
        add(P.tube([(q(c - d * .42), w * .55, w * .45, 2.6), (q(c - d * .2), w * .82, w * .62, 2.6), (q(c + d * .2), w * .82, w * .62, 2.6), (q(a), w * .55, w * .45, 2.6)], 12, up=(1, 0, 0)), RIB)
        for s in (-1, 1): add(P.tube([(q(c + Vector((s * w * .7, 0, 0))), .22, .18), (q(c + Vector((s * w * 1.5, -.35, 0))), .16, .12), (q(c + Vector((s * w * 2.3, -.1, 0))), .04, .04)], 7, up=(0, 1, .1)), RIB)
        add(P.tube([(q(c + Vector((0, .3, 0))), .20, .16), (q(c + Vector((0, w * 1.35, -.35))), .03, .03)], 6, up=(1, 0, 0)), RIB); box(c.x, c.y - w * .60, c.z, .5, .12, .34, EMBER)


def everything(which):
    ribs = which == "ribcage"
    hw = 27.0
    # --- the deck: a skirt of ribs and light, tape along the lip, stairs, a drain for the flames
    box(0, 1.08, -1, hw * 2, 2.16, 15.9, DECK, .03)
    for i in range(46):
        x = -hw + .6 + i * (hw * 2 - 1.2) / 45
        if abs(x) > 3.9: box(x, 1.0, 7.03, .34, 1.7, .22, STEEL, .02)
    for s in (-1, 1): box(s * 15.4, 1.98, 7.05, 23, .09, .10, GLOW); box(s * 15.4, .16, 7.05, 23, .06, .10, GLOW); box(s * 15.4, 2.19, 6.86, 23.2, .035, .12, HAZARD)
    for s in (-1, 1):
        for i in range(6): box(s * (hw + .35 + i * .42), 1.0 - i * .18 + .0, -3, .42, 2.0 - i * .36, 2.6, STEEL)
    # --- the runway and the island
    end, R, half = 46.0, 6.5, 3.6; meet = end - math.sqrt(R * R - half * half)
    box(0, .715, (7 + end) / 2 - 1, half * 2 - .06, 1.43, end - 7, DECK)
    for s in (-1, 1):
        for i in range(17): box(s * (half - .02), .70, 8.6 + i * 1.93, .14, 1.30, .22, STEEL, .02)
        box(s * half, 1.37, (meet + 7) / 2, .10, .10, meet - 7, GLOW); box(s * half, .14, (meet + 7) / 2, .08, .05, meet - 7, GLOW)
    add(P.tube([(V(0, 0, end), R - .06, R - .06), (V(0, 1.43, end), R - .06, R - .06)], 64), DECK); gap = math.asin(half / R)
    for hy, r in ((1.37, .055), (.14, .03)): add(P.tube([(V(math.sin(a) * R, hy, end - math.cos(a) * R), r, r) for a in np.linspace(gap, 2 * math.pi - gap, 61)], 6, up=(0, 0, 1)), GLOW)
    for a in np.linspace(gap + .12, 2 * math.pi - gap - .12, 26): box(math.sin(a) * (R - .02), .70, end - math.cos(a) * (R - .02), .22, 1.3, .14, STEEL, .02, turn=a)
    # --- barriers: along the front, down both sides of the runway, round the island
    for s in (-1, 1): barrier((s * 4.3, 0, 9.9), (s * 30, 0, 9.9)) if s > 0 else barrier((s * 30, 0, 9.9), (s * 4.3, 0, 9.9)); 
    if ribs: ribcage()
    # --- rigging: two bars across, four legs, and the pieces that tie them together
    truss((-22, 22, .6), (22, 22, .6)); truss((-17.6, 16, 3), (17.6, 16, 3), .55); truss((-22, 22, -6.5), (22, 22, -6.5), .55, 1.8)
    for s in (-1, 1):
        for z in (.6, -6.5): truss((s * 22.4, 2.2, z), (s * 22.4, 22.6, z), .8, 1.5); box(s * 22.4, 2.3, z, 1.3, .2, 1.3, STEEL, .03)
        truss((s * 22, 22, -6.5), (s * 22, 22, .6), .55); truss((s * 11, 22, -6.5), (s * 11, 22, .6), .45)
        for x in (6, 17): rod((s * x, 16.3, 3), (s * x, 21.7, .8), .03, STEEL, 4)
    for i in range(22): box((i - 10.5) * 2.0, 21.45, .6, .34, .30, .34, BLACK, .03)
    # --- sound: two hangs a side, subs on the ground, walls of cabinets bending round the field
    for s in (-1, 1):
        array(s * 18.8, 5.4, 21.4, 19, s * -.06); array(s * 24.6, 4.0, 19.4, 15, s * -.30)
        for c in range(7):
            for r in range(2): cabinet(s * (7.0 + c * 1.95), .52 + r * 1.02, 8.35, 1.88, 1.0, 1.3)
        for c in range(6 if ribs else 0):
            top = [15.5, 17.5, 13.2, 14.6, 9.6, 6.8][c]; x, z = s * (31.6 + c * 2.42), -1.5 + (c / 5) ** 2 * 7.5; y = 0
            while y < top: cabinet(x, y + .68, z + .22 * math.sin(c * 5.1 + y * 1.7 + s), 2.36, 1.32, 1.9, -s * (.06 + c * .075)); y += 1.36
    # --- risers and the desk
    box(0, 3.05, -6.4, 9.4, 1.7, 4.4, DECK, .03); box(0, 3.82, -4.17, 9.2, .07, .06, GLOW); box(0, 2.34, -4.17, 9.2, .05, .06, GLOW)
    for i in range(9): box(-4.4 + i * 1.1, 3.05, -4.17, .10, 1.35, .10, STEEL)
    for s in (-1, 1): box(s * 7.3, 2.65, -6.2, 4.8, .9, 3.8, DECK, .03); box(s * 7.3, 3.02, -4.28, 4.7, .05, .05, GLOW)
    box(0, 4.45, -5.6, 3.6, 1.05, .9, CASE, .04); box(0, 4.45, -5.13, 3.3, .75, .04, GRILLE); box(0, 4.99, -5.6, 3.7, .05, 1.0, STEEL, .01)
    for x in (-1.25, -.45, .45, 1.25): box(x, 5.06, -5.62, .62, .10, .62, BLACK, .015); add(P.tube([(V(x, 5.11, -5.58), .22, .22), (V(x, 5.135, -5.58), .22, .22)], 18), STEEL); box(x, 5.13, -5.86, .34, .03, .10, LAMP)
    # --- the wall. It is there to be hit.
    box(-14.65, 4.0, 1.2, .75, 3.6, 3.4, WALL, .09)
    for y in (2.75, 3.95, 5.15): box(-14.25, y, 1.2, .05, .05, 3.2, BLACK)
    for z in (-.1, 2.5): rod((-15.0, 5.0, z), (-16.6, 2.2, z), .06, STEEL); 
    # --- flight cases: a table, and the clutter at the side of any stage
    def case(x, y, z, w, h, d, t=0.0):
        box(x, y + h / 2, z, w, h, d, CASE, .02, t); f = Matrix.Rotation(t, 3, "Z")
        for a in (-1, 1):
            for b in (-1, 1): o = f @ Vector((a * (w / 2 - .02), b * (d / 2 - .02), 0)); box(x + o.x, y + h / 2, z - o.y, .07, h * 1.01, .07, STEEL, 0, t)
        box(x, y + h * .72, z, w * 1.006, .04, d * 1.006, STEEL, 0, t)
    case(12.2, 2.2, .2, 1.7, .92, .85, .12)
    for i in range(3): add(P.tube([(V(11.9 + i * .22, 3.128, .06 + i * .03), .055, .004), (V(12.06 + i * .22, 3.128, .34 + i * .03), .055, .004)], 6, up=(0, 0, 1)), DUST)
    if ribs: case(20.4, 2.2, -3.4, 1.4, 1.0, 1.0, .3); case(20.6, 3.2, -3.4, 1.2, .7, .9, .1); case(-20.3, 2.2, -2.2, 1.6, 1.2, 1.0, -.2); case(-19.2, 2.2, -4.4, 1.1, .8, .9, .4); case(18.6, 2.2, -5.2, 1.0, 1.5, .9)
    # --- monitors along the lip
    for x in (-13.2, -8.4, -4.9, 4.9, 8.4, 13.2): box(x, 2.40, 6.35, 1.0, .42, .62, BLACK, .03, 0, .55); box(x, 2.50, 6.14, .84, .03, .40, GRILLE, 0, 0, .55)
    # --- delay towers out in the field
    for s in (-1, 1):
        for x, z in ((33.5, 37), (37.5, 60)):
            truss((s * x, 0, z), (s * x, 13, z), 1.5, 2.2, STEEL, .06); box(s * x, .3, z, 2.6, .6, 2.6, CASE, .05); box(s * x, 13.1, z, 2.0, .15, 2.0, STEEL); array(s * x, z + 1.1, 12.6, 8, s * -.12)
            for y in (3, 6.5, 10): box(s * x, y, z - .8, 1.5, .08, .06, GLOW)


NAMES = {"ribcage": ("The Ribcage", "festival-stage.blend", "stage.pack"), "summit": ("The Summit", "festival-summit.blend", "summit.pack")}


def build(here, which="ribcage"):
    parts.clear(); everything(which)
    if which == "summit": import summit; summit.build()
    ob = P.join(parts, NAMES[which][0]); me = ob.data; P.fix_normals(ob); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(62)); print("STAGE", len(me.vertices), "points", sum(len(p.vertices) - 2 for p in me.polygons), "triangles")
    # how much of the sky each point can see, the floor included
    bvh_ob = ob.copy(); bvh_ob.data = me.copy(); bpy.context.scene.collection.objects.link(bvh_ob); g = P.mesh("ground", [(-90, -110, 0), (90, -110, 0), (90, 60, 0), (-90, 60, 0)], [(0, 1, 2, 3)]); all_ = P.join([bvh_ob, g], "shade"); bvh = BVHTree.FromObject(all_, bpy.context.evaluated_depsgraph_get()); P.drop(all_)
    rays = 28; z = np.sqrt(1 - (np.arange(rays) + .5) / rays); a = np.pi * (1 + 5 ** .5) * np.arange(rays); dirs = [Vector((math.sqrt(1 - q * q) * math.cos(b), math.sqrt(1 - q * q) * math.sin(b), q)) for q, b in zip(z, a)]
    at = me.attributes.get("ao") or me.attributes.new("ao", "FLOAT", "POINT"); out = np.empty(len(me.vertices))
    for v in me.vertices:
        q = v.normal.to_track_quat("Z", "Y"); o = v.co + v.normal * .015; hit = 0.0
        for d in dirs:
            h = bvh.ray_cast(o, q @ d, 3.0)
            if h[0] is not None: hit += 1 - h[3] / 3.0 * .75
        out[v.index] = 1 - hit / rays
    at.data.foreach_set("value", np.clip(out, 0, 1)); me.materials.clear(); m = K.material(); me.materials.append(m); ramp = next(n for n in m.node_tree.nodes if n.type == "VALTORGB").color_ramp.elements
    for i, e in enumerate(ramp): e.color = (*SHOW.get(i, (.5, .5, .5)), 1)
    c = K.studio(cam=(9, -58, 9), at=(0, 0, 14), lens=30)
    for l in [o for o in bpy.data.objects if o.type == "LIGHT"]: l.data.energy *= 90; l.data.size = 14; l.location *= 7
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, NAMES[which][1]), compress=True); export(here, which)


def export(here, which="ribcage"):
    ob = bpy.data.objects[NAMES[which][0]]; me = ob.data; me.calc_loop_triangles(); nl = len(me.loops); vi = np.empty(nl, int); me.loops.foreach_get("vertex_index", vi); cn = np.empty(nl * 3); me.corner_normals.foreach_get("vector", cn); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); tri = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get("loops", tri)
    m, ao = np.empty(len(me.vertices)), np.empty(len(me.vertices)); me.attributes["mat"].data.foreach_get("value", m); me.attributes["ao"].data.foreach_get("value", ao); part = np.empty(len(me.vertices)); me.attributes["part"].data.foreach_get("value", part); swap = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1)
    n8 = np.rint(swap(cn.reshape(-1, 3)) * 127).astype(np.int8); key = np.concatenate([vi[:, None], n8.astype(int)], 1); u, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.reshape(-1); pos = np.zeros((len(u), 4), np.int16); pos[:, :3] = np.rint(swap(co.reshape(-1, 3))[vi[first]] / FAR * 32767); nor = np.zeros((len(u), 4), np.int8); nor[:, :3] = n8[first]; paint = np.zeros((len(u), 4), np.uint8); paint[:, 0] = np.rint(m[vi[first]]); paint[:, 1] = np.rint(ao[vi[first]] * 255); paint[:, 2] = np.rint(part[vi[first]])
    idx = back[tri].astype(np.uint32); blobs, head, size = [], {"scale": FAR, "vertices": len(u), "indices": len(idx)}, 0
    for name, d in (("position", pos), ("normal", nor), ("paint", paint), ("index", idx)): b = d.tobytes(); head[name] = size; blobs.append(b); size += len(b)
    j = json.dumps(head, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); out = os.path.normpath(os.path.join(here, "..", "..", "apps", "web", "src", "festival", "assets", NAMES[which][2]))
    with open(out, "wb") as f: f.write(gzip.compress(b"FEST" + struct.pack("<I", len(j)) + j + b"".join(blobs), 9, mtime=0))
    print("OUT", NAMES[which][2], len(u), "points", len(idx) // 3, "triangles", round(size / 1e6, 2), "MB")
