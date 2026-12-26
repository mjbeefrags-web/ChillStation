"""The people: one body, dressed as the artist, two dancers and four kinds of crowd. Every one is an adult, original and faceless.

A body is built from tubes, fused and smoothed into one skin; clothes are looser tubes round it, dropped on by the cloth solver so
the folds are real, then thinned out for the game. Each vertex carries a material number, how much sky it can see, and its bones."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
import rig as R

# what a surface is made of; Festi colours each one itself
SKIN, TOP, LEGS, SHOES, HAT, TRIM, VISOR, METAL, PRINT, JOINT, CUP, BOTTLE, STRAW, NEEDLE, COAT, GLOVE, PHONE, HELM, PLUME, FLARE, FOAM, HAMMER, FLAG = range(23)
PREVIEW = {SKIN: (.36, .22, .16), TOP: (.05, .05, .07), LEGS: (.03, .03, .035), SHOES: (.5, .5, .5), HAT: (.03, .03, .035), TRIM: (1, .45, .1), VISOR: (.2, .7, 1), METAL: (.3, .3, .32), PRINT: (.8, .15, .3),
           JOINT: (.9, .85, .7), CUP: (.8, .08, .08), BOTTLE: (.1, .35, .15), STRAW: (.9, .9, .9), NEEDLE: (.7, .8, .9), COAT: (.035, .035, .045), GLOVE: (.015, .015, .02), PHONE: (.6, .8, 1),
           HELM: (.62, .42, .12), PLUME: (.7, .03, .04), FLARE: (1, .12, .05), FOAM: (1, .75, .1), HAMMER: (.1, .5, 1), FLAG: (.9, .1, .35)}
S = math.sin(math.radians(45))


# ------------------------------------------------------------------ building blocks

def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.validate(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def tube(rings, seg=28, caps=True, name="tube", up=(0, 1, 0)):
    """rings: (centre, half width, half depth[, squareness]) along any path."""
    c = [Vector(r[0]) for r in rings]; vs, fs = [], []
    for i, r in enumerate(rings):
        d = (c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]).normalized(); v = Vector(up); v = (v - d * v.dot(d)).normalized(); u = v.cross(d).normalized()
        e = 2 / (r[3] if len(r) > 3 else 2.0)
        for k in range(seg):
            a = 2 * math.pi * k / seg; ca, sa = math.cos(a), math.sin(a)
            vs.append(c[i] + u * (r[1] * math.copysign(abs(ca) ** e, ca)) + v * (r[2] * math.copysign(abs(sa) ** e, sa)))
    for i in range(len(rings) - 1):
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; fs.append((a, b, b + seg, a + seg))
    if caps: fs += [tuple(reversed(range(seg))), tuple(range((len(rings) - 1) * seg, len(rings) * seg))]
    ob = mesh(name, vs, fs); fix_normals(ob); return ob


def fix_normals(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()


def ball(at, r, seg=24, name="ball", rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    me.transform(Matrix.Translation(at) @ (Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[1], 4, "Y")) @ Matrix.Diagonal((*r, 1))); return ob


def box(at, size, name="box", rot=(0, 0, 0), bevel=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.Diagonal((*size, 1)))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES")
    bm.transform(Matrix.Translation(at) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def pick(*obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join(obs, name):
    pick(*obs); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name; return o


def apply(ob):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); old = ob.data; ob.modifiers.clear(); ob.data = me; me.name = ob.name
    if old.users == 0: bpy.data.meshes.remove(old)
    return ob


def fuse(ob, voxel=0.009, smooth=6, factor=0.5):
    m = ob.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel; m.use_smooth_shade = True
    if smooth: s = ob.modifiers.new("s", "SMOOTH"); s.iterations = smooth; s.factor = factor
    return apply(ob)


def drop(ob): me = ob.data; bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)


# ------------------------------------------------------------------ the body

def L(side, t):  # a point down the arm: 0 shoulder, 1 elbow, 2 wrist, 3 fingertips
    s = R._arm(side); i = min(2, int(t)); return s[i].lerp(s[i + 1], t - i)


def hand(side, fist):
    d = Vector((side * S, 0, -S)); w = L(side, 2); out = []; n = Vector((side * S, 0, S)); f = Vector((0, -1, 0))
    if fist:
        out.append(ball(w + d * 0.055, (0.036, 0.042, 0.046), rot=(0, 0, 0)))
        for i in range(4): c = w + d * (0.066 + 0.0) + f * (0.030 - i * 0.020) ; out.append(tube([(c + n * 0.026 - d * 0.018, .010, .010), (c + n * 0.030 + d * 0.012, .0115, .0115), (c + n * 0.006 + d * 0.030, .0115, .0115), (c - n * 0.020 + d * 0.016, .0105, .0105), (c - n * 0.024 - d * 0.012, .009, .009)], 8))
        out.append(tube([(w + d * 0.03 + f * 0.030, .013, .013), (w + d * 0.055 + f * 0.052 - n * 0.012, .012, .012), (w + d * 0.075 + f * 0.036 - n * 0.034, .010, .010)], 8))
    else:
        out.append(tube([(w - d * 0.01, .021, .028), (w + d * 0.03, .017, .038, 2.6), (w + d * 0.075, .015, .042, 2.8), (w + d * 0.092, .011, .040, 2.6)], 16))
        for i, ln in enumerate((0.066, 0.074, 0.070, 0.054)): c = w + d * 0.088 + f * (0.031 - i * 0.0205); b = -n * 0.010; out.append(tube([(c - d * .012, .0098, .0098), (c + d * ln * .5 + b * .4, .0095, .0095), (c + d * ln + b * 1.4, .0072, .0072)], 8))
        out.append(tube([(w + d * 0.025 + f * 0.030, .013, .013), (w + d * 0.055 + f * 0.062, .0115, .0115), (w + d * 0.088 + f * 0.074, .0085, .0085)], 8))
    return out


def body(shape=1.0, fist=(False, True)):
    """shape: 1 broad shoulders, 0 wider hips. Seven and a half heads tall, 1.80 m."""
    w = lambda a, b: a * shape + b * (1 - shape); p = []
    p.append(tube([((0, .005, .83), .06, .05), ((0, .012, .86), .135, .095), ((0, .012, .93), w(.160, .178), .112), ((0, .004, 1.02), w(.146, .150), .100), ((0, -.002, 1.12), w(.140, .122), .094), ((0, -.004, 1.22), w(.158, .134), .105), ((0, -.006, 1.32), w(.176, .148), .115), ((0, 0, 1.40), w(.168, .140), .100), ((0, .008, 1.455), .105, .072), ((0, .012, 1.49), .062, .058)], 36))
    if shape < .5:
        for s in (-1, 1): p.append(ball((s * .068, -.088, 1.29), (.056, .046, .056)))
    else:
        for s in (-1, 1): p.append(ball((s * .080, -.072, 1.335), (.080, .042, .058)))
    p.append(tube([((0, .016, 1.45), .064, .064), ((0, .008, 1.52), .056, .058), ((0, -.002, 1.58), .055, .060)], 20))
    # head: cranium, jaw, chin, brow, nose, ears; no eyes or mouth
    p += [ball((0, .010, 1.712), (.081, .101, .103), 32), tube([((0, -.050, 1.572), .024, .022), ((0, -.042, 1.588), .044, .046), ((0, -.028, 1.625), .062, .070), ((0, -.018, 1.670), .073, .084), ((0, -.012, 1.710), .077, .088), ((0, -.004, 1.75), .070, .084)], 28), tube([((0, -.094, 1.700), .008, .010), ((0, -.106, 1.672), .012, .013), ((0, -.098, 1.655), .013, .010)], 10)]
    for s in (-1, 1): p.append(ball((s * .082, .012, 1.672), (.009, .019, .030), 12))
    for s, sn in ((1, 0), (-1, 1)):
        g = lambda t, a, b=None: (L(s, t), a, b or a)
        p.append(ball(L(s, 0) + Vector((-s * .012, 0, -.004)), (w(.068, .056), .062, .066)))
        p.append(tube([g(-.0, w(.058, .050)), g(.3, w(.053, .044)), g(.62, w(.049, .041)), g(.95, .039), g(1.0, .040), g(1.25, w(.044, .038)), g(1.6, .034), g(1.95, .025, .030), g(2.03, .024, .031)], 20))
        p.append(ball(L(s, .45) + Vector((0, -.012, .008)), (.045, .045, .062), rot=(0, -s * math.radians(45), 0))); p += hand(s, fist[sn])
        x = s * .092
        p.append(tube([((x * .92, .006, .93), w(.092, .100), .100), ((x, .004, .84), w(.088, .096), .098), ((x * 1.02, -.002, .70), .074, .080), ((x, -.010, .55), .057, .061), ((x, -.014, .50), .055, .058), ((x, -.004, .44), .052, .058), ((x, .014, .33), .054, .062), ((x, .012, .20), .040, .044), ((x, .012, .11), .032, .038), ((x, .012, .07), .034, .042)], 24))
        p.append(tube([((x, .055, .045), .032, .040), ((x, -.02, .050), .037, .046), ((x + s * .004, -.10, .035), .046, .030), ((x + s * .004, -.165, .025), .040, .020), ((x + s * .002, -.195, .022), .022, .013)], 16, up=(0, 0, 1)))
    for q in p: q.data.shade_smooth()
    return fuse(join(p, "body"), 0.0075, 5)


# ------------------------------------------------------------------ clothes

def grow(ob, amount, rough=0.0, scale=9.0, seed=0):
    """Push out along the normals, with a little unevenness so cloth has somewhere to fold."""
    me = ob.data; n = len(me.vertices); co = np.empty(n * 3); no = np.empty(n * 3); me.vertices.foreach_get("co", co); me.vertices.foreach_get("normal", no)
    co, no = co.reshape(-1, 3), no.reshape(-1, 3); k = np.array([noise.noise(Vector(c * scale) + Vector((seed, 0, 0))) for c in co]) if rough else 0
    co += no * (amount + rough * np.asarray(k).reshape(-1, 1) if rough else amount); me.vertices.foreach_set("co", co.ravel()); me.update()


def upper(kind, shape, seed):
    """A hoodie, a tee, a bomber or a tank, as one hollow shell."""
    w = lambda a, b: a * shape + b * (1 - shape)
    loose = {"hoodie": .052, "tee": .040, "bomber": .058, "tank": .020, "coat": .062}[kind]; hem = {"hoodie": .86, "tee": .80, "bomber": .93, "tank": .92, "coat": .90}[kind]; pinch = kind in ("hoodie", "bomber")
    t = [((0, .008, hem), w(.166, .176) + (loose * .45 if pinch else loose), .118 + (loose * .4 if pinch else loose * .9)), ((0, .006, hem + .05), w(.166, .172) + loose * (1.25 if pinch else 1), .116 + loose), ((0, .002, 1.05), w(.152, .150) + loose * 1.1, .104 + loose), ((0, -.004, 1.20), w(.160, .140) + loose, .108 + loose), ((0, -.006, 1.32), w(.180, .154) + loose * .8, .120 + loose * .8), ((0, 0, 1.405), w(.172, .146) + loose * .5, .104 + loose * .5), ((0, .008, 1.462), .112, .080), ((0, .010, 1.492), .078, .072)]
    parts = [tube(t, 48)]
    if kind != "tank":
        end = .72 if kind == "tee" else 1.93
        for s in (1, -1):
            g = lambda q, a, b=None: (L(s, q), a, b or a); k = loose
            rings = [g(-.18, .070, .078), g(.05, .064 + k * .55), g(.4, .056 + k * .8), g(.72, .052 + k * (1.0 if kind == "tee" else .85))]
            if end > 1: rings += [g(1.0, .046 + k * .85), g(1.35, .046 + k * .9), g(1.7, .040 + k * .85), g(1.86, .034 + k * .55), g(end, .030 + .008)]
            parts.append(tube(rings, 28))
    ob = fuse(join(parts, "upper"), 0.0095, 5)
    # open the neck, hem and cuffs
    bm = bmesh.new(); bm.from_mesh(ob.data); gone = [v for v in bm.verts if v.co.z < hem + .006 or (abs(v.co.x) < .10 and v.co.z > 1.482)]
    if kind != "tank":
        for s in (1, -1):
            a, b = L(s, 0), L(s, 1); d = (b - a).normalized(); reach = (L(s, end) - a).length - .006; gone += [v for v in bm.verts if v.co.x * s > .22 and (v.co - a).dot(d) > reach]
    else: gone += [v for v in bm.verts if (abs(v.co.x) > .125 + max(0, 1.36 - v.co.z) * .6 and v.co.z > 1.27)]
    bmesh.ops.delete(bm, geom=list(set(gone)), context="VERTS"); bm.to_mesh(ob.data); bm.free(); grow(ob, 0, .007, 6, seed); return ob


def lower(kind, shape, seed):
    w = lambda a, b: a * shape + b * (1 - shape); k = {"baggy": .050, "cargo": .051, "slim": .016, "shorts": .046}[kind]; low = .47 if kind == "shorts" else .055
    parts = [tube([((0, .008, 1.035), w(.150, .150) + .010, .106 + .010), ((0, .010, .98), w(.160, .168) + .014, .114 + .012), ((0, .014, .90), w(.166, .184) + k * .5, .122 + k * .5), ((0, .014, .835), .150 + k * .5, .112 + k * .4), ((0, .012, .80), .10, .08)], 44)]
    for s in (1, -1):
        rows = [(.90, .092 + k * .3, .104 + k * .5, .008), (.82, .088 + k * .45, .100 + k * .7, .006), (.64, .074 + k * .62, .080 + k, 0)]
        if low > .4: rows += [(.47, .070 + k * .75, .072 + k * 1.1, -.006), (.45, .066 + k * .75, .068 + k * 1.1, -.006)]
        else: rows += [(.49, .060 + k * .66, .066 + k, -.010), (.33, .057 + k * .66, .065 + k, .006), (.18, .050 + k * .66, .056 + k, .012), (.10, .050 + k * .60, .060 + k * .95, .008), (.045, .050 + k * .50, .062 + k * .8, 0)]
        r = [((s * (max(.021, .092 - rx + .008) + rx), y, z), rx, ry) for z, rx, ry, y in rows]
        parts.append(tube(r, 30))
    ob = fuse(join(parts, "lower"), 0.0095, 5); bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 1.028 or v.co.z < low + .006 or (abs(v.co.x) < .009 and v.co.z < .76)], context="VERTS"); bm.to_mesh(ob.data); bm.free(); grow(ob, 0, .008, 6, seed); return ob


def drape(garments, person, frames=26, shrink=-0.05):
    """Let the cloth fall on the body. What it settles into is what gets worn."""
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, frames; col = person.modifiers.new("hit", "COLLISION"); person.collision.thickness_outer = .004; person.collision.cloth_friction = 12
    for g, pins, sh in garments:
        vg = g.vertex_groups.new(name="pin")
        for v in g.data.vertices:
            p = pins(v.co)
            if p > 0: vg.add([v.index], p, "REPLACE")
        m = g.modifiers.new("cloth", "CLOTH"); c = m.settings; c.quality = 8; c.mass = .28; c.tension_stiffness = c.compression_stiffness = 14; c.shear_stiffness = 5; c.bending_stiffness = .06; c.air_damping = 3; c.vertex_group_mass = "pin"; c.pin_stiffness = 1; c.shrink_min = sh; c.time_scale = 1.0
        k = m.collision_settings; k.collision_quality = 4; k.distance_min = .004; k.use_self_collision = True; k.self_distance_min = .003; m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1): sc.frame_set(f)
    for g, _, _ in garments:
        apply(g); s = g.modifiers.new("s", "SMOOTH"); s.factor = .5; s.iterations = 5; apply(g); g.vertex_groups.clear()
    person.modifiers.remove(col); sc.frame_set(1)


# ------------------------------------------------------------------ materials, bones, daylight, thinning

def paint(ob, mat, where=None):
    me = ob.data; a = me.attributes.get("mat") or me.attributes.new("mat", "FLOAT", "POINT")
    if where is None: a.data.foreach_set("value", np.full(len(me.vertices), mat, float)); return
    for v in me.vertices:
        if where(v.co): a.data[v.index].value = mat


def skin(ob, rigob, source=None, rigid=None):
    """Weights: from the bones for a body, copied across for clothes, or all on one bone."""
    ob.vertex_groups.clear()
    if rigid: ob.vertex_groups.new(name=rigid).add(range(len(ob.data.vertices)), 1, "REPLACE")
    elif source is None: pick(ob, rigob); bpy.context.view_layer.objects.active = rigob; bpy.ops.object.parent_set(type="ARMATURE_AUTO"); ob.modifiers.clear(); ob.parent = None
    else:
        for g in source.vertex_groups: ob.vertex_groups.new(name=g.name)
        m = ob.modifiers.new("w", "DATA_TRANSFER"); m.object = source; m.use_vert_data = True; m.data_types_verts = {"VGROUP_WEIGHTS"}; m.vert_mapping = "POLYINTERP_NEAREST"; m.layers_vgroup_select_src = "ALL"; m.layers_vgroup_select_dst = "NAME"; apply(ob)


def soften(ob, rounds=6):
    """Average each vertex's weights with its neighbours so loose cloth bends as one piece."""
    n = len(ob.data.vertices); names = [g.name for g in ob.vertex_groups]; w = weights(ob, names); e = np.empty(len(ob.data.edges) * 2, int); ob.data.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); deg = np.bincount(e.ravel(), minlength=n)[:, None] + 1e-9
    for _ in range(rounds): s = np.zeros_like(w); np.add.at(s, e[:, 0], w[e[:, 1]]); np.add.at(s, e[:, 1], w[e[:, 0]]); w = w * .4 + s / deg * .6
    set_weights(ob, names, w)


def weights(ob, names):
    w = np.zeros((len(ob.data.vertices), len(names))); at = {g.index: names.index(g.name) for g in ob.vertex_groups if g.name in names}
    for v in ob.data.vertices:
        for g in v.groups:
            if g.group in at: w[v.index, at[g.group]] = g.weight
    return w


def set_weights(ob, names, w):
    ob.vertex_groups.clear(); w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    for j, nm in enumerate(names):
        g = ob.vertex_groups.new(name=nm)
        for i in np.nonzero(w[:, j] > .004)[0]: g.add([int(i)], float(w[i, j]), "REPLACE")


def daylight(ob, rays=40):
    """How open to the sky and the lights each vertex is: the shading that makes folds and armpits read."""
    me = ob.data; bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get()); g = np.random.default_rng(3); z = 1 - (np.arange(rays) + .5) / rays; a = np.pi * (1 + 5 ** .5) * np.arange(rays); dirs = [Vector((math.sqrt(1 - q * q) * math.cos(b), math.sqrt(1 - q * q) * math.sin(b), q)) for q, b in zip(np.sqrt(z), a)]
    at = me.attributes.get("ao") or me.attributes.new("ao", "FLOAT", "POINT"); out = np.empty(len(me.vertices))
    for v in me.vertices:
        q = v.normal.to_track_quat("Z", "Y"); o = v.co + v.normal * .004; hit = 0.0
        for d in dirs:
            h = bvh.ray_cast(o, q @ d, .45)
            if h[0] is not None: hit += 1 - h[3] / .45 * .7
        out[v.index] = 1 - hit / rays
    at.data.foreach_set("value", np.clip(out, 0, 1) ** 1.3)


def thin(ob, tris, name, keep_normals=True):
    """A lighter copy that still shades like the full one."""
    c = ob.copy(); c.data = ob.data.copy(); c.name = name; c.data.name = name; bpy.context.scene.collection.objects.link(c); have = sum(len(p.vertices) - 2 for p in c.data.polygons)
    if tris < have: d = c.modifiers.new("d", "DECIMATE"); d.ratio = tris / have; d.use_collapse_triangulate = True; apply(c)
    c.data.shade_smooth(); return c


# ------------------------------------------------------------------ wardrobe

def cut(ob, z): bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > z], context="VERTS"); bm.to_mesh(ob.data); bm.free()


def shoes(kind, shape, bare=False):
    out = []; big = {"boot": 1.22, "sneaker": 1.0}[kind]
    for s in (1, -1):
        x = s * .096; k = big; up = [((x, .012, .20 if kind == "boot" else .115), .050 * k, .058 * k), ((x, .014, .10), .052 * k, .064 * k), ((x, .006, .065), .055 * k, .080 * k)]
        a = tube(up, 24); b = tube([((x, .092 * k, .050), .034 * k, .036), ((x, .070 * k, .052), .046 * k, .048), ((x, -.02, .062), .050 * k, .055 * k), ((x + s * .003, -.11, .050), .056 * k, .042 * k), ((x + s * .003, -.175 * k, .042), .050 * k, .034 * k), ((x, -.212 * k, .036), .030 * k, .022 * k)], 24, up=(0, 0, 1))
        sole = tube([((x, .100 * k, .014), .036 * k, .014, 3), ((x, .05, .014), .052 * k, .015, 3), ((x, -.05, .014), .050 * k, .015, 3), ((x + s * .003, -.13 * k, .015), .061 * k, .016, 3), ((x + s * .002, -.222 * k, .020), .034 * k, .016, 3)], 24, up=(0, 0, 1))
        up_ = fuse(join([a, b], "shoe"), .007, 4); cut(up_, .13 if bare else .085); paint(up_, SHOES); paint(sole, SHOES); out += [up_, sole]
    return out


def headwear(kind):
    H = Vector((0, .008, 1.70)); o = []
    if kind == "hair": o = [ball(H + Vector((0, .010, .024)), (.091, .110, .102)), ball(H + Vector((0, .055, -.02)), (.074, .062, .080))]
    if kind == "fade": o = [ball(H + Vector((0, .012, .030)), (.086, .104, .092))]
    if kind == "long": o = [ball(H + Vector((0, .012, .022)), (.094, .112, .104)), tube([((0, .055, 1.76), .080, .060), ((0, .088, 1.66), .098, .060), ((0, .108, 1.54), .104, .050), ((0, .118, 1.42), .098, .040), ((0, .122, 1.30), .070, .026)], 28)]
    if kind == "locs":
        o = [ball(H + Vector((0, .012, .028)), (.089, .107, .097))]; g = np.random.default_rng(5)
        for i in range(34):
            a = math.pi * (.06 + .88 * (i % 17) / 16); r = .082; top = H + Vector((math.cos(a) * r, math.sin(a) * r * 1.1 - .005, .040 - .03 * (i > 16))); ln = g.uniform(.15, .26); out = Vector((math.cos(a), math.sin(a), 0)); o.append(tube([(top, .012, .012), (top + out * .022 + Vector((0, 0, -.05)), .012, .012), (top + out * .032 + Vector((g.uniform(-.01, .01), 0, -ln)), .009, .009)], 7))
    if kind == "cap": o = [ball(H + Vector((0, .008, .030)), (.093, .112, .092)), tube([((0, -.075, 1.732), .074, .010), ((0, -.120, 1.728), .070, .007), ((0, -.172, 1.716), .046, .004)], 20, up=(0, 0, 1))]
    if kind == "bucket": o = [tube([((0, .008, 1.792), .062, .072), ((0, .008, 1.782), .080, .094), ((0, .008, 1.728), .092, .106), ((0, .006, 1.715), .098, .112), ((0, .004, 1.668), .142, .154), ((0, .004, 1.664), .140, .152), ((0, .006, 1.705), .090, .104)], 32)]
    if kind == "beanie": o = [ball(H + Vector((0, .012, .034)), (.090, .106, .098)), tube([((0, .010, 1.700), .092, .107), ((0, .010, 1.716), .098, .112), ((0, .010, 1.742), .097, .111), ((0, .012, 1.752), .088, .104)], 30)]
    if kind == "hood": o = [tube([((0, .070, 1.852), .022, .022), ((0, .052, 1.846), .058, .070), ((0, .034, 1.815), .092, .110), ((0, .026, 1.76), .112, .130), ((0, .026, 1.69), .120, .136), ((0, .024, 1.61), .116, .126), ((0, .014, 1.53), .118, .110), ((0, .008, 1.465), .148, .106), ((0, .006, 1.435), .150, .100)], 40)]
    if not o: return None
    ob = fuse(join(o, "hat"), .0075 if kind != "locs" else .006, 3 if kind != "locs" else 1)
    if kind == "hood":  # cut the opening for the face
        bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -.02 and ((v.co.x / .084) ** 2 + ((v.co.z - 1.672) / .118) ** 2) < 1], context="VERTS"); bm.to_mesh(ob.data); bm.free(); m = ob.modifiers.new("t", "SOLIDIFY"); m.thickness = .010; apply(ob); grow(ob, 0, .006, 12, 2)
    paint(ob, HAT); return ob


def helmet(crest):
    """A Roman helmet over the mask: bowl, brow band, cheek guards, neck guard and a brush of a crest.
    crest: high (the performer), low (front to back) or across (ear to ear, the way a centurion wore it)."""
    C = Vector((0, .010, 1.712)); E = (.106, .127, .124); up = math.pi / 2; parts = []
    def shell(az, z, k=1.0):  # a point on the bowl: az 0 is straight ahead, z its height above the middle
        r = math.sqrt(max(0.0, 1 - min(1, z / E[2]) ** 2)) if z > 0 else 1.0; return C + Vector((math.sin(az) * E[0] * r * k, -math.cos(az) * E[1] * r * k, z))
    def rim(az): a = abs(az); return .022 - .074 * min(1, max(0, (a - .75) / .45)) ** 2 * (3 - 2 * min(1, max(0, (a - .75) / .45))) - .050 * min(1, max(0, (a - 1.6) / .9))
    seg, rows, vs, fs = 56, 14, [], []
    for i in range(seg):
        az = -math.pi + 2 * math.pi * i / seg; lo = rim(az); back = min(1, max(0, (abs(az) - 1.5) / .8))
        for j in range(rows + 1):
            u = j / rows; th = u * up if lo >= 0 else None; z = E[2] * math.cos(u * math.acos(max(-1, min(1, max(lo, 0) / E[2])))) if u < .8 or lo >= 0 else 0
            if lo < 0: z = E[2] * math.cos(min(1, u / .72) * up) if u < .72 else lo * (u - .72) / .28
            vs.append(shell(az, z, 1 + (.30 * back * max(0, (u - .82) / .18) ** 1.5 if lo < 0 else 0)))
    for i in range(seg):
        for j in range(rows): a, b = i * (rows + 1) + j, ((i + 1) % seg) * (rows + 1) + j; fs.append((a, a + 1, b + 1, b))
    bowl = mesh("bowl", vs, fs); fix_normals(bowl); m = bowl.modifiers.new("t", "SOLIDIFY"); m.thickness = .006; m.offset = 1; apply(bowl); parts.append((bowl, HELM))
    edge = [shell(a, rim(a), 1.02 + .29 * min(1, max(0, (abs(a) - 1.5) / .8))) for a in np.linspace(-math.pi, math.pi, 57)]; parts.append((tube([(p, .0058, .0058) for p in edge], 8, name="rim"), HELM))
    parts.append((tube([(shell(a, .040 + .012 * math.cos(a), 1.05), .0050, .0125, 3) for a in np.linspace(-1.35, 1.35, 21)], 10, up=(0, 0, 1), name="brow"), HELM))
    for s in (-1, 1):  # cheek guards: they come forward along the jaw and leave the strip of light showing between them
        vs, fs = [], []; n, k = 9, 7
        for i in range(n + 1):
            u = i / n; z = -.012 - .118 * u; mid = 1.12 - .30 * u; half = .30 * (1 - .55 * u ** 2)
            for j in range(k + 1): az = mid + half * (2 * j / k - 1); p = shell(az, 0, 1.03 - .10 * u); vs.append(Vector((p.x * s, p.y, C.z + z)))
        for i in range(n):
            for j in range(k): a = i * (k + 1) + j; fs.append((a, a + 1, a + k + 2, a + k + 1))
        g = mesh("cheek", vs, fs); fix_normals(g); m = g.modifiers.new("t", "SOLIDIFY"); m.thickness = .006; m.offset = 0; apply(g); parts.append((g, HELM))
        parts.append((ball(Vector((s * E[0] * 1.03, .006, C.z - .004)), (.007, .013, .013), 12), HELM))
    tall, a0, a1, wide = {"high": (.125, -1.02, 2.05, .021), "low": (.072, -.95, 1.80, .017), "across": (.085, -1.30, 1.30, .018)}[crest]; g = np.random.default_rng(11)
    def ridge(a, k):  # along the top of the bowl, front to back or side to side, k metres off it
        v = Vector((math.sin(a) * E[0], 0, math.cos(a) * E[2])) if crest == "across" else Vector((0, math.sin(a) * E[1], math.cos(a) * E[2])); return C + v + v.normalized() * k
    side = Vector((0, 1, 0)) if crest == "across" else Vector((1, 0, 0)); turns = np.linspace(a0, a1, 27)
    if crest == "high": parts.append((tube([(ridge(a, .008), .008, .011, 3) for a in turns], 8, up=tuple(side), name="holder"), HELM))
    vs, fs, n = [], [], 6
    for i, a in enumerate(turns):
        u = i / (len(turns) - 1); full = min(1, u * 7 + .45) * min(1, (1 - u) * 5 + .35) * (1.12 - .30 * u if crest != "across" else 1); jag = g.uniform(-.007, .007)
        for sd in (-1, 1):
            for j in range(n + 1): q = j / n; vs.append(ridge(a + (.10 * q if crest != "across" else 0), .012 + (tall * full + jag) * q) + side * sd * wide * (.55 + .55 * q) * (1 if j < n else .82))
    row = 2 * (n + 1)
    for i in range(len(turns) - 1):
        a, b = i * row, (i + 1) * row
        for j in range(n): fs += [(a + j, a + j + 1, b + j + 1, b + j), (a + n + 1 + j, b + n + 1 + j, b + n + 2 + j, a + n + 2 + j)]
        fs.append((a + n, a + row - 1, b + row - 1, b + n))
    for a in (0, (len(turns) - 1) * row):
        for j in range(n): fs.append((a + j, a + j + 1, a + n + 2 + j, a + n + 1 + j))
    brush = mesh("brush", vs, fs); fix_normals(brush); parts.append((brush, PLUME))
    for o, k in parts: paint(o, k)
    return join([o for o, _ in parts], "helmet")


def toys():
    """What the crowd brought with them, in the right hand: a flare, a giant foam hand, a blow-up hammer, a flag."""
    out = []; d = Vector((-S, 0, -S)); w = L(-1, 2); f = Vector((0, -1, 0)); n = Vector((-S, 0, S)); grip = w + d * .068; g = (d * .80 + f * .60).normalized(); c = g.cross(n).normalized()
    out.append((join([tube([(grip - g * .06, .017, .017), (grip + g * .15, .017, .017)], 12), tube([(grip + g * .15, .012, .012), (grip + g * .185, .020, .020), (grip + g * .24, .003, .003)], 10)], "flare"), FLARE))
    k = w + d * .02; foam = [tube([(k, .055, .040), (k + d * .06, .085, .046, 2.8), (k + d * .20, .105, .048, 2.8), (k + d * .27, .090, .042, 2.6), (k + d * .30, .05, .03)], 20, up=tuple(n)), tube([(k + d * .20 + f * .045, .036, .036), (k + d * .42 + f * .050, .036, .036), (k + d * .49 + f * .050, .028, .028), (k + d * .51 + f * .050, .008, .008)], 14)]
    foam.append(tube([(k + d * .10 + f * .07, .032, .032), (k + d * .19 + f * .145, .031, .031), (k + d * .25 + f * .165, .022, .022)], 12))
    for i in range(3): foam.append(ball(k + d * .275 - f * (.012 + i * .042), (.030, .036, .036), 14))
    out.append((fuse(join(foam, "foam"), .010, 4), FOAM))
    e = grip + g * .40; out.append((join([tube([(grip - g * .09, .021, .021), (e, .024, .024)], 12), tube([(e - c * .165, .055, .055), (e - c * .160, .083, .083), (e - c * .075, .088, .088), (e - c * .060, .070, .070), (e + c * .060, .070, .070), (e + c * .075, .088, .088), (e + c * .160, .083, .083), (e + c * .165, .055, .055)], 20)], "hammer"), HAMMER))
    a, b = grip + g * .42, grip + g * .98; vs, fs, nx, ny = [], [], 12, 6
    for i in range(nx + 1):
        u = i / nx
        for j in range(ny + 1): vs.append(a.lerp(b, j / ny) + c * (.012 + .86 * u) + n * (.045 * math.sin(u * 8) * min(1, u * 2)) - g * .05 * u * u)
    for i in range(nx):
        for j in range(ny): q = i * (ny + 1) + j; fs.append((q, q + 1, q + ny + 2, q + ny + 1))
    cloth = mesh("cloth", vs, fs); out.append((join([tube([(grip - g * .22, .010, .010), (grip + g * 1.0, .008, .008), (grip + g * 1.02, .003, .003)], 8), cloth], "flag"), FLAG))
    for o, m in out: o.data.shade_smooth(); paint(o, m); a = o.data.attributes.new("ao", "FLOAT", "POINT"); a.data.foreach_set("value", np.ones(len(o.data.vertices)))
    print("TIP", [round(x, 4) for x in ((grip + g * .2).x, (grip + g * .2).z, -(grip + g * .2).y)], "POLE", [round(x, 4) for x in (grip.x, grip.z, -grip.y)], "AXIS", [round(x, 4) for x in (g.x, g.z, -g.y)])
    return [o for o, _ in out]


def props():
    """What people hold. Festi shows the right one and folds the rest away."""
    out = []; d = Vector((-S, 0, -S)); w = L(-1, 2); f = Vector((0, -1, 0)); n = Vector((-S, 0, S)); grip = w + d * .068
    def add(o, m, bone="hand.R"): paint(o, m); out.append((o, bone))
    add(join([tube([(grip - f * .055 , .010, .010), (grip + f * .02, .0125, .0125), (grip + f * .085, .0155, .0155), (grip + f * .098, .020, .020)], 14), ball(grip + f * .128, (.030, .036, .030), 16)], "mic"), METAL)
    j = w + d * .150 + f * .02 - n * .012; add(tube([(j - d * .01, .0035, .0035), (j + d * .035 + f * .02, .0048, .0048), (j + d * .070 + f * .045, .0062, .0062)], 8, name="joint"), JOINT)
    c = grip + f * .005 - n * .004; add(tube([(c - f * .055, .031, .031), (c + f * .060, .043, .043), (c + f * .0605, .046, .046), (c + f * .066, .046, .046), (c + f * .064, .038, .038), (c - f * .03, .029, .029)], 20, name="cup"), CUP)
    add(tube([(c - f * .13, .036, .036), (c - f * .125, .038, .038), (c + f * .04, .038, .038), (c + f * .085, .017, .017), (c + f * .15, .014, .014), (c + f * .155, .016, .016), (c + f * .17, .016, .016)], 16, name="bottle"), BOTTLE)
    add(tube([(j - d * .01, .0045, .0045), (j + d * .02 + f * .055, .0045, .0045)], 8, name="straw"), STRAW)
    add(join([tube([(grip + f * .03 - n * .02, .009, .009), (grip + f * .11 - n * .03, .009, .009)], 10), tube([(grip + f * .11 - n * .03, .0018, .0018), (grip + f * .155 - n * .036, .0008, .0008)], 6), tube([(grip - f * .02 - n * .014, .012, .012), (grip - f * .017 - n * .0145, .012, .012)], 10), tube([(grip - f * .02 - n * .014, .004, .004), (grip + f * .04 - n * .021, .004, .004)], 8)], "needle"), NEEDLE)
    add(box(w + d * .135 - n * .004, (.076, .009, .152), "phone", (0, math.radians(45), math.radians(90)), .002), PHONE)
    return out


WARDROBE = {
    # name: body shape, top, bottoms, head, shoes, extras
    "artist": (1.0, "coat", "cargo", "helmet", "boot"), "dancer": (.8, "bomber", "cargo", "helmet", "boot"), "dancer2": (.1, "tank", "baggy", "helmet", "boot"),
    "fan1": (1.0, "hoodie", "baggy", "fade", "sneaker"), "fan2": (.85, "tee", "shorts", "cap", "sneaker"), "fan3": (0.0, "tank", "baggy", "long", "sneaker"), "fan4": (.6, "tee", "slim", "bucket", "sneaker"), "fan5": (.95, "hoodie", "cargo", "locs", "sneaker"), "fan6": (.05, "tee", "slim", "hair", "sneaker"),
}


def coat_tails(seed):
    """The long part of the artist's coat, open at the front, on its own three bones."""
    vs, fs, seg, rows = [], [], 44, 16
    for i in range(rows + 1):
        u = i / rows; z = 1.05 - u * .66; r = .176 + .13 * u ** .8 - (.012 if i < 2 else 0)
        for k in range(seg + 1): a = math.radians(-62 + 304 * k / seg); vs.append((math.cos(a) * r * 1.05, math.sin(a) * r * .84 + .014, z + .015 * math.sin(a * 6) * u))
    for i in range(rows):
        for k in range(seg): a = i * (seg + 1) + k; fs.append((a, a + 1, a + seg + 2, a + seg + 1))
    ob = mesh("tails", vs, fs); fix_normals(ob); s = ob.modifiers.new("s", "SUBSURF"); s.levels = 1; apply(ob); grow(ob, 0, .018, 6, seed); return ob


def dress(name, rigob, seed):
    shape, top, bottoms, head, foot = WARDROBE[name]; lead = name == "artist"; masked = lead or name.startswith("dancer")
    b = body(shape, (False, True)); skin(b, rigob); soften(b, 3); u, l = upper(top, shape, seed), lower(bottoms, shape, seed + 3); paint(b, SKIN); worn = []
    pin_u = lambda c: 1.0 if (abs(c.x) < .16 and c.z > 1.44) else (.9 if abs(c.x) > .47 and top != "tee" else (.6 if top in ("hoodie", "bomber") and c.z < .95 and abs(c.x) < .28 else (.35 if c.z > 1.36 and abs(c.x) < .26 else 0)))
    pin_l = lambda c: 1.0 if c.z > .985 else (.55 if bottoms in ("baggy", "cargo") and c.z < .075 else 0)
    g = [(u, pin_u, -.025 if top != "tank" else 0), (l, pin_l, -.03 if bottoms != "slim" else -.01)]
    if lead: t = coat_tails(seed); g.append((t, lambda c: 1.0 if c.z > .99 else 0, -.03))
    drape(g, b); paint(u, COAT if lead else TOP); paint(l, LEGS)
    skin(u, rigob, b); soften(u, 5); skin(l, rigob, b); soften(l, 8); worn += [u, l]
    if top == "hoodie" and head != "hood":  # the hood lying on the back
        h = fuse(join([tube([((-.115, .02, 1.475), .020, .026), ((-.105, .085, 1.480), .034, .044), ((0, .130, 1.450), .045, .062), ((.105, .085, 1.480), .034, .044), ((.115, .02, 1.475), .020, .026)], 16, up=(0, 0, 1)), ball((0, .118, 1.415), (.090, .045, .080))], "hd"), .009, 5); grow(h, 0, .010, 14, seed); paint(h, TOP); skin(h, rigob, rigid="chest"); worn.append(h)
    if lead:
        names = ["tail.L", "tail.R", "tail.B", "hips"]; w = np.zeros((len(t.data.vertices), 4))
        for v in t.data.vertices:
            k = min(1, max(0, (.98 - v.co.z) / .14)); a = math.atan2(v.co.y, v.co.x); back = max(0, math.sin(a)) ** 2; left = 1 / (1 + math.exp(-v.co.x * 30)); w[v.index] = [k * (1 - back) * left, k * (1 - back) * (1 - left), k * back, 1 - k]
        paint(t, COAT); set_weights(t, names, w); worn.append(t)
        belt = tube([((0, .008, .965), .190, .148), ((0, .008, .968), .203, .160), ((0, .006, 1.030), .200, .156), ((0, .006, 1.033), .186, .144)], 48); paint(belt, HAT); skin(belt, rigob, rigid="hips")
        buckle = box((0, -.156, .999), (.085, .018, .050), bevel=.006); paint(buckle, TRIM); skin(buckle, rigob, rigid="hips"); worn += [belt, buckle]
    h = helmet({"artist": "high", "dancer": "low"}.get(name, "across")) if head == "helmet" else headwear(head)
    if h: skin(h, rigob, rigid="head"); worn.append(h)
    if head == "hood":
        w = np.zeros((len(h.data.vertices), 2))
        for v in h.data.vertices: k = min(1, max(0, (v.co.z - 1.46) / .10)); w[v.index] = [k, 1 - k]
        set_weights(h, ["head", "chest"], w)
    if masked:  # a knitted mask, and one strip of light where a face would be
        paint(b, HAT, lambda c: c.z > 1.50 and abs(c.x) < .12)
        v = tube([((math.sin(q) * .089, .004 - math.cos(q) * .114, 1.700), .006, .0185, 3) for q in np.linspace(-1.35, 1.35, 19)], 12, up=(0, 0, 1), name="visor"); paint(v, VISOR); skin(v, rigob, rigid="head"); worn.append(v)
        paint(b, GLOVE, lambda c: (c - L(1 if c.x > 0 else -1, 2)).dot(Vector((S if c.x > 0 else -S, 0, -S))) > -.01 and abs(c.x) > .4)
    if lead or top == "bomber": paint(u, TRIM, lambda c: abs(c.x) > .2 and (c - L(1 if c.x > 0 else -1, 0)).length > R.SH + R.EL * .86)
    for s in shoes(foot, shape, bottoms == "shorts"):
        side = "L" if s.data.vertices[0].co.x > 0 else "R"; w = np.zeros((len(s.data.vertices), 3))
        for v in s.data.vertices: toe = min(1, max(0, (-.10 - v.co.y) / .05)); shin = min(1, max(0, (v.co.z - .105) / .05)) * (1 - toe); w[v.index] = [1 - toe - shin, toe, shin]
        set_weights(s, [f"foot.{side}", f"toe.{side}", f"shin.{side}"], w); worn.append(s)
    # stitching: hems, cuffs and a stripe that catch the show's colour
    if not name.startswith("fan"):
        paint(u, TRIM, lambda c: (abs(c.x) < .30 and c.z < {"bomber": .965, "coat": .0}.get(top, .935))  ); paint(l, TRIM, lambda c: abs(c.y - .01) < .011 and abs(c.x) > .13 and .12 < c.z < .94)
    else: paint(u, PRINT, lambda c: abs(c.x) < .10 and .02 < (c.y if seed % 2 else -c.y) and 1.12 < c.z < 1.34)
    # skin under clothes costs triangles and pokes through: cut it away wherever the cloth is certain to cover
    arm_to = {"tee": .50, "tank": -9}.get(top, 1.80); leg_to = .56 if bottoms == "shorts" else .16; high = 1.27 if top == "tank" else 1.47
    def hidden(c):
        s = 1 if c.x > 0 else -1; a = L(s, 0); along = (c - a).dot((L(s, 1) - a).normalized()) / (R.SH if (c - a).length < R.SH else 1)
        if abs(c.x) > .20 and (c - a).length < .75 and c.z > .85: d = (c - a).dot(Vector((s * S, 0, -S))); return (d / R.SH if d < R.SH else 1 + (d - R.SH) / R.EL) < arm_to
        return leg_to < c.z < high and (top != "tank" or c.z < 1.27) and not (top == "tee" and abs(c.x) > .24) and not (c.z > 1.435 and abs(c.x) < .085)
    bm = bmesh.new(); bm.from_mesh(b.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if hidden(v.co)], context="VERTS"); bm.to_mesh(b.data); bm.free()
    # seat the clothes a touch outside the skin that is left
    for o, bone in props(): skin(o, rigob, rigid=bone); worn.append(o)
    whole = join([b] + worn, name); whole.data.shade_smooth(); daylight(whole); return whole


def link(o): o.data = o.data.copy(); bpy.context.scene.collection.objects.link(o); return True
