"""The Summit: the stage for one album. A mountain with a tunnel of light through it, and somebody very big inside, half person and half machine.

Same deck, runway, slab and table as the Ribcage, in the same places, because everybody's steps are counted from them. Coordinates as in stage.py."""
import math
import random
import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.noise import noise
import people as P
from stage import V, add, box, rod, truss, STEEL, BLACK, GLOW, EMBER, CASE, ROCK, SKIN, MACHINE, EYE, GOLD, TUBE

ARCH = (11.5, 12.5)  # how high its middle is, how far across from there
rnd = random.Random(8)
ease = lambda a, b, v: (lambda u: u * u * (3 - 2 * u))(min(1, max(0, (v - a) / (b - a))))


def split(ob):
    """Every face on its own, so the light breaks at each edge."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.split_edges(bm, edges=bm.edges[:]); bm.to_mesh(ob.data); bm.free(); return ob


def ridge(x):
    g = lambda c, w: math.exp(-((x - c) / w) ** 2)
    return 7 + 36 * g(-3, 19) + 13 * g(27, 9) + 11 * g(-31, 10) + 6 * g(12, 5) + 2.6 * noise(Vector((x * .21, 3.1, 0))) + 1.4 * noise(Vector((x * .7, 9.4, 0)))


def mountain():
    cols, rows, back, half = 68, 24, 4, 56.0; cy, r = ARCH; vs, fs = [], []
    for j in range(rows + back + 1):
        for i in range(cols + 1):
            x = -half + 2 * half * i / cols + (rnd.uniform(-.55, .55) if 0 < i < cols else 0); h = ridge(x); v = j / rows
            if j <= rows:
                y = v * h + (rnd.uniform(-.4, .4) if 0 < j < rows else 0) - .3; n = noise(Vector((x * .13, y * .16, 1.7))) * 3.4 + abs(noise(Vector((x * .34, y * .30, 5.0)))) * 2.2
                z = -10.0 - y * .27 + n * ease(0, 6, y) + ease(24, half, abs(x)) * 9
                d = math.hypot(x, y - cy)
                if d < r + 2.6: z += (-10.4 - z) * ease(r + 2.6, r + .9, d)     # flat where the tunnel starts
                if r - .4 < d < r + 1.2: x, y = x / d * (r + .7), cy + (y - cy) / d * (r + .7)
            else: k = (j - rows) / back; y = h * (1 - .8 * k); z = -10 - h * .27 - 11 * k + ease(24, half, abs(x)) * 9
            vs.append(V(x, y, z))
    for j in range(rows + back):
        for i in range(cols):
            a, b, c, d = j * (cols + 1) + i, j * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i
            for f in ((a, b, c), (a, c, d)) if (i + j) % 2 else ((a, b, d), (b, c, d)):
                m = sum((vs[q] for q in f), Vector()) / 3
                if j < rows and math.hypot(m.x, m.z - cy) < r + .35: continue
                fs.append(f)
    add(split(P.mesh("mountain", vs, fs)), ROCK)
    for s in (-1, 1):                                       # what fell off it
        for i in range(26):
            x = s * rnd.uniform(28.5, 50); z = rnd.uniform(-6, 1.5) - 2.0 * (abs(x) < 34); w = rnd.uniform(.8, 3.4)
            boulder(x, w * .3, z, w)
        for x, z, w, h, turn, tip in ((23.4, -8.4, 3.2, 7.5, .3, .16), (26.0, -7.2, 2.4, 5.0, -.4, -.22), (15.2, -8.7, 2.6, 4.2, .15, .28)):
            o = P.box(V(s * x, 2.2 + h * .42, z), (w, .8, h), "slab", (tip * .6, s * tip, s * turn), .12); add(split(o), ROCK)


def boulder(x, y, z, w):
    o = P.ball(V(x, y, z), (w * .6, w * rnd.uniform(.4, .7), w * rnd.uniform(.35, .6)), 7, rot=(rnd.random() * 3, rnd.random() * 3, rnd.random() * 3))
    for v in o.data.vertices: v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * w * .09
    add(split(o), ROCK)


def hoop(cy, r0, r1, z0, z1, mat, seg=72):
    """A flat-sided ring."""
    vs, fs = [], []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        for r, z in ((r0, z0), (r1, z0), (r1, z1), (r0, z1)): vs.append(V(math.sin(a) * r, cy + math.cos(a) * r, z))
    for k in range(seg):
        for e in range(4): a, b = k * 4 + e, k * 4 + (e + 1) % 4; c, d = (b + 4) % (seg * 4), (a + 4) % (seg * 4); fs.append((a, b, c, d))
    add(P.mesh("hoop", vs, fs), mat)


def light(cy, r, z, w, mat, seg=72): add(P.tube([(V(math.sin(a) * r, cy + math.cos(a) * r, z), w, w) for a in [2 * math.pi * k / seg for k in range(seg + 1)]], 6, up=(0, 1, 0)), mat)


def tunnel():
    cy, r = ARCH
    for k in range(7):
        q, z = r - k * .85, -9.7 - k * 2.6
        hoop(cy, q, q + 1.0, z, z - 1.3, BLACK); hoop(cy, q + .75, q + 1.1, z - 1.2, z - 2.7, BLACK); light(cy, q + .05, z + .06, .11, TUBE); light(cy, q + .55, z + .06, .045, TUBE)


def things():
    # a pyramid with gold edges, stage left
    x, z, w, h = 17.6, -3.6, 3.0, 6.2; top = Vector((x, 2.2 + h, z)); c = [Vector((x + a * w, 2.22, z + b * w)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    add(split(P.mesh("pyramid", [V(*q) for q in c] + [V(*top)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])), CASE)
    for i in range(4):
        rod(c[i], top, .10, GOLD); rod(c[i], c[(i + 1) % 4], .10, GOLD)
        for u in (.34, .62): rod(c[i].lerp(top, u) , c[(i + 1) % 4].lerp(top, u), .045, GOLD, 4)
    # coils on the other side
    for x, z, h, r in ((-18.6, -5.2, 6.4, .95), (-21.2, -4.2, 4.4, .75), (-16.6, -7.4, 4.8, .7)):
        rod((x, 2.2, z), (x, 2.2 + h, z), r * .5, BLACK, 12); add(P.ball(V(x, 2.2 + h + r * .5, z), (r * .85,) * 3, 16), STEEL); box(x, 2.45, z, r * 2.6, .5, r * 2.6, CASE, .05)
        for i in range(int(h / .42) - 1): add(P.tube([(V(x + math.sin(a) * r, 3.0 + i * .42, z + math.cos(a) * r), .11, .11) for a in [2 * math.pi * k / 18 for k in range(19)]], 6, up=(0, 0, 1)), EMBER if i % 3 == 1 else STEEL)
    # the frames of the two leaning screens
    for s in (-1, 1):
        o = P.box(V(s * 37, 13.6, 2), (12.9, .7, 24.9), "frame", (0, s * .10, -s * .38), .04); o.data.transform(Matrix.Translation(Matrix.Rotation(-s * .38, 3, "Z") @ Vector((0, .45, 0)))); add(o, BLACK)
        for x in (32.6, 40.6): truss((s * x, 0, 2.0 - 3 * (x > 36)), (s * (x + .8), 14, .2 - 3 * (x > 36)), .9, 1.8)


# ------------------------------------------------------------------ somebody very big

def half(ob, at, keep, name="half"):
    """The part of it on the side `keep` points to."""
    me = ob.data.copy(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=at, plane_no=keep, clear_inner=True); bm.to_mesh(me); bm.free(); return o


def carve(ob, tool): m = ob.modifiers.new("b", "BOOLEAN"); m.operation = "DIFFERENCE"; m.solver = "EXACT"; m.object = tool; P.apply(ob); P.drop(tool); return ob


def plates(ob, ratio, angle, gap, depth):
    """Smooth skin into bolted armour: big flat pieces with a groove round each."""
    m = ob.modifiers.new("d", "DECIMATE"); m.ratio = ratio; P.apply(ob); m = ob.modifiers.new("p", "DECIMATE"); m.decimate_type = "DISSOLVE"; m.angle_limit = angle; P.apply(ob); split(ob); bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 8]); bmesh.ops.split_edges(bm, edges=bm.edges[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.inset_individual(bm, faces=bm.faces[:], thickness=gap, depth=depth, use_even_offset=True); bm.to_mesh(ob.data); bm.free(); return ob


def head(at, k):
    """Fifteen high from the chin up, times k. A face that is nobody's: drawn from balls and tubes."""
    put = Matrix.Translation(V(*at)) @ Matrix.Diagonal((k, k, k, 1)); B = lambda x, y, z, a, b, c: P.ball(V(x, y, z), (a, c, b), 32); T = lambda pts: P.tube([(V(*p[:3]), p[3], p[3]) for p in pts], 16, up=(.1, .2, 1))
    def done(o, mat, part=1): o.data.transform(put); add(o, mat, part)
    solid = [B(0, 9.7, -1, 5.0, 5.5, 5.9), B(0, 6.4, 1.0, 4.0, 5.5, 4.5), B(0, 2.7, 1.4, 3.15, 2.5, 3.8), B(0, 1.2, 4.3, 1.4, 1.05, 1.15), T([(-3.7, 8.7, 3.6, .55), (-2.0, 9.45, 5.0, .75), (0, 9.05, 5.35, .7), (2.0, 9.45, 5.0, .75), (3.7, 8.7, 3.6, .55)]), T([(0, 9.2, 5.0, .55), (0, 7.6, 5.9, .62), (0, 6.3, 6.7, .82)]), B(0, 6.0, 6.5, .95, .8, .95),
             T([(-1.9, 3.95, 4.7, .28), (-.7, 4.4, 5.65, .42), (0, 4.28, 5.75, .40), (.7, 4.4, 5.65, .42), (1.9, 3.95, 4.7, .28)]), T([(-1.6, 3.35, 4.9, .3), (0, 3.05, 5.6, .55), (1.6, 3.35, 4.9, .3)]), T([(0, -6, -1.8, 3.3), (0, 3, -1.6, 3.0)])]
    for s in (-1, 1): solid += [B(s * .85, 5.85, 5.85, .62, .52, .75), B(s * 2.85, 6.5, 3.7, 1.25, 1.0, 1.3), B(s * 4.9, 7.4, -.6, .5, 1.5, 1.0)]
    f = P.fuse(P.join(solid, "face"), .20, 5); m = f.modifiers.new("d", "DECIMATE"); m.ratio = .42; P.apply(f)
    for s in (-1, 1): carve(f, P.ball(V(s * 2.0, 7.75, 5.75), (1.45, 1.35, .82), 24))
    carve(f, P.box(V(0, 3.78, 5.2), (4.4, 3.2, .34), "mouth"))
    bvh = BVHTree.FromObject(f, bpy.context.evaluated_depsgraph_get()); lip = V(0, 3.78, 0); down, up_, left, right = Vector((0, 0, -1)), Vector((0, 0, 1)), Vector((-1, 0, 0)), Vector((1, 0, 0))
    # the person: skin, one eye that is lit from inside
    man = half(f, V(-.10, 0, 0), left); jaw, top = half(man, lip, down), half(man, lip, up_); P.drop(man); done(jaw, SKIN, 2); done(top, SKIN); done(P.ball(V(-2.0, 7.70, 3.95), (1.05, 1.0, .92), 24), EYE)
    # the machine: plates over a dark core, open at the cheek
    core = half(f, V(.05, 0, 0), right); core.data.transform(Matrix.Translation(V(0, 7, 0)) @ Matrix.Diagonal((.90, .90, .90, 1)) @ Matrix.Translation(-V(0, 7, 0))); done(core, BLACK)
    iron = half(f, V(.10, 0, 0), right); bm = bmesh.new(); bm.from_mesh(iron.data); hole = V(3.5, 5.0, 3.0); bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co - hole).length < 1.95 or (v.co - V(3.4, 12.6, 1.8)).length < 1.5], context="VERTS"); bm.to_mesh(iron.data); bm.free()
    for keep, part in ((down, 2), (up_, 1)): done(plates(half(iron, lip, keep), .10, math.radians(17), .07, .12), MACHINE, part)
    P.drop(iron); ring = lambda c, r, w, n, mat, part=1, seg=26: done(P.tube([(V(*c) + n[0] * math.cos(a) * r + n[1] * math.sin(a) * r, w, w) for a in [2 * math.pi * i / seg for i in range(seg + 1)]], 8, up=n[0].cross(n[1])), mat, part); face_on = (Vector((1, 0, 0)), Vector((0, 0, 1))); flat = (Vector((1, 0, 0)), Vector((0, 1, 0)))
    ring((2.0, 7.75, 5.0), 1.30, .22, face_on, STEEL); ring((2.0, 7.75, 5.25), .92, .12, face_on, STEEL); done(P.ball(V(2.0, 7.75, 4.55), (.85, .7, .85), 24), EYE)
    for i in range(8): a = i * math.pi / 4; done(P.ball(V(2.0 + math.cos(a) * 1.3, 7.75 + math.sin(a) * 1.3, 5.2), (.13, .13, .13), 8), GOLD)
    for i in range(7): ring((3.35, 3.5 + i * .48, 2.7), .85, .17, flat, EMBER if i % 3 == 1 else STEEL)
    for i in range(4): ring((3.1, 11.8 + i * .42, 1.9), .7, .15, flat, EMBER if i == 1 else STEEL)
    for a, b, r in (((4.5, 1.9, .6), (4.75, 7.4, .2), .30), ((3.9, 1.7, 2.6), (4.35, 6.6, 1.9), .20)): done(P.tube([(V(*a), r, r), (V(*b), r, r)], 12), STEEL); m = Vector(a).lerp(Vector(b), .55); done(P.tube([(V(*m), r * 1.6, r * 1.6), (V(*b), r * 1.6, r * 1.6)], 12), BLACK)
    for i in range(6):                                      # cables, from the jaw round to the back
        q = i * .42; done(P.tube([(V(*p), .15, .15) for p in ((3.0 + .1 * i, 1.6 - .1 * i, 2.6 - q), (4.9, 1.2 + .3 * i, 1.0 - q), (5.6 + .1 * i, 4.6 + .4 * i, -.6 - q), (5.4, 8.6 + .5 * i, -1.6 - q), (4.6, 11.5 + .3 * i, -2.0 - q))], 8), BLACK if i % 3 else EMBER)
    for i in range(1, 6): done(P.box(V(1.6 + .1 * i, 14.5 - i * .30 - .1 * (i > 3), 1.6 - i * 1.0 + .6), (2.0, .34, .9), "fin", (0, .35, 0), .04), STEEL)
    line = []                                               # and the join between them, lit
    for y in [.9 + .45 * i for i in range(30)]:
        h = bvh.ray_cast(V(0, y, 14), Vector((0, 1, 0)))[0]
        if h is not None: line.append(h)
    for part, pts in ((2, [q for q in line if q.z < 3.7]), (1, [q for q in line if q.z > 3.9])): done(P.tube([(q + Vector((0, -.06, 0)), .10, .10) for q in pts], 8, up=(1, 0, 0)), EMBER, part)
    crown = [bvh.ray_cast(V(0, 30, z), Vector((0, 0, -1)))[0] for z in [3.6 - .7 * i for i in range(13)]]; done(P.tube([(q + Vector((0, 0, .06)), .10, .10) for q in crown if q is not None], 8, up=(1, 0, 0)), EMBER); P.drop(f)


def hand(at, k, s, iron, part):
    put = Matrix.Translation(V(*at)) @ Matrix.Diagonal((k, k, k, 1)); obs = []
    fingers = [([(-1.35 + .9 * i, 3.9, 0), (-1.42 + .95 * i, 3.9 + .42 * l, .35), (-1.44 + .97 * i, 3.9 + .76 * l, 1.15), (-1.44 + .97 * i, 3.9 + .93 * l, 2.2)], .47 - .02 * i) for i, l in enumerate((2.9, 3.6, 3.4, 2.6))] + [([(-1.4, 1.7, .2), (-2.5, 2.7, .7), (-2.9, 3.8, 1.5)], .52)]
    fingers = [([(-s * x, y, z) for x, y, z in p], r) for p, r in fingers]
    if not iron:
        obs = [P.box(V(0, 2.5, 0), (3.3, 1.25, 3.2), "palm", (0, 0, 0), .5), P.ball(V(-s * -1.0, 1.9, .5), (.8, .5, 1.1), 16), P.tube([(V(0, -8, -.6), 1.7, 1.5), (V(0, -2, -.3), 1.45, 1.2), (V(0, 1.2, 0), 1.2, .85)], 20, up=(0, 1, 0))] + [P.tube([(V(*q), r * (1 - .13 * i), r * (1 - .13 * i)) for i, q in enumerate(p)], 14, up=(0, 1, .2)) for p, r in fingers] + [P.ball(V(*q), (r * 1.06,) * 3, 14) for p, r in fingers for q in p[:-1]] + [P.ball(V(*p[-1]), (r * .66,) * 3, 12) for p, r in fingers]
        o = P.fuse(P.join(obs, "hand"), .13, 4); m = o.modifiers.new("d", "DECIMATE"); m.ratio = .4; P.apply(o); o.data.transform(put); add(o, SKIN, part); return
    def done(o, mat): o.data.transform(put); add(o, mat, part)
    done(P.box(V(0, 2.5, 0), (3.5, 1.1, 3.1), "palm", (0, 0, 0), .28), MACHINE); done(P.box(V(0, 2.5, .62), (2.3, .2, 1.9), "plate", (0, 0, 0), .08), STEEL); done(P.ball(V(0, 2.5, .72), (.55, .25, .55), 18), EYE)
    for p, r in fingers:
        for i in range(len(p) - 1): a, b = Vector(p[i]), Vector(p[i + 1]); done(P.tube([(V(*a.lerp(b, .12)), r * .95, r * .95, 4.5), (V(*a.lerp(b, .88)), r * .84, r * .84, 4.5)], 12, up=(0, 1, .2)), MACHINE)
        for q in p[:-1]: done(P.ball(V(*q), (r * .8,) * 3, 14), GOLD if q is p[0] else STEEL)
        done(P.tube([(V(*p[-1]), r * .7, r * .7), (V(p[-1][0], p[-1][1] - .15, p[-1][2] + .8), .05, .05)], 8, up=(0, 1, .2)), STEEL)
    for x, z in ((-.75, .35), (.75, .35), (0, -.6)): done(P.tube([(V(x, -8, z), .42, .42), (V(x, -2.4, z), .42, .42)], 12), BLACK); done(P.tube([(V(x, -2.4, z), .24, .24), (V(x, 1.1, z), .24, .24)], 12), STEEL)
    for i in range(6): done(P.tube([(V(math.cos(a) * 1.25, -3 + i * .5, math.sin(a) * 1.0), .10, .10) for a in [2 * math.pi * j / 20 for j in range(21)]], 6, up=(0, 0, 1)), EMBER if i % 3 == 1 else STEEL)


def build():
    mountain(); tunnel(); things(); head((0, 4.0, -17.2), 1.12); hand((-8.5, 1.2, -12.4), 1.15, -1, False, 3); hand((8.5, 1.2, -12.4), 1.15, 1, True, 4)
