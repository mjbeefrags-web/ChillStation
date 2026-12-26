"""Preview materials, lights and contact sheets, so a change can be judged without opening Festi."""
import math
import bpy
import numpy as np
from mathutils import Vector
import people as P


def material():
    m = bpy.data.materials.get("People") or bpy.data.materials.new("People"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "mat"
    dv = nt.nodes.new("ShaderNodeMath"); dv.operation = "MULTIPLY_ADD"; dv.inputs[1].default_value = 1 / 23; dv.inputs[2].default_value = .5 / 23
    r = nt.nodes.new("ShaderNodeValToRGB"); r.color_ramp.interpolation = "CONSTANT"; e = r.color_ramp.elements
    while len(e) > 1: e.remove(e[-1])
    e[0].position = 0; e[0].color = (*P.PREVIEW[0], 1)
    for k in range(1, 23): n = e.new(k / 23); n.color = (*P.PREVIEW[k], 1)
    o = nt.nodes.new("ShaderNodeAttribute"); o.attribute_name = "ao"
    mul = nt.nodes.new("ShaderNodeVectorMath"); mul.operation = "SCALE"
    b = nt.nodes.new("ShaderNodeBsdfPrincipled"); b.inputs["Roughness"].default_value = .75; out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(a.outputs["Fac"], dv.inputs[0]); nt.links.new(dv.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], mul.inputs[0]); nt.links.new(o.outputs["Fac"], mul.inputs["Scale"]); nt.links.new(mul.outputs[0], b.inputs["Base Color"]); nt.links.new(b.outputs[0], out.inputs[0]); return m


def studio(cam=(0, -6, 1.5), at=(0, 0, .95), lens=50, size=(1600, 900)):
    sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x, sc.render.resolution_y = size; sc.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.10, .10, .13, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1
    for loc, e, c, s in (((-4, -5, 5), 900, (1, .95, .9), 2), ((5, -2, 3), 350, (.6, .7, 1), 2), ((1, 5, 4), 900, (1, .7, .9), 2)):
        l = bpy.data.lights.new("l", "AREA"); l.energy = e; l.color = c; l.size = s; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    c = bpy.data.cameras.new("c"); c.lens = lens; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); o.location = cam; o.rotation_euler = (Vector(at) - Vector(cam)).to_track_quat("-Z", "Y").to_euler(); sc.camera = o
    f = bpy.data.meshes.new("floor"); f.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new("floor", f); sc.collection.objects.link(fo); return o


def shoot(path): bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)


HELD = {P.METAL: "mic", P.JOINT: "joint", P.CUP: "cup", P.BOTTLE: "bottle", P.STRAW: "straw", P.NEEDLE: "needle", P.PHONE: "phone", P.FLARE: "flare", P.FOAM: "foam", P.HAMMER: "hammer", P.FLAG: "flag"}


def posed(ob, rigob, act, frame, at, turn=0.0, hold=None):
    """A frozen copy of somebody at one frame of an action, holding one thing or nothing."""
    slot = act.slots[0]; rigob.animation_data_create(); rigob.animation_data.action = act; rigob.animation_data.action_slot = slot; bpy.context.scene.frame_set(frame)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); import bmesh
    n = np.empty(len(me.vertices)); me.attributes["mat"].data.foreach_get("value", n); bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if HELD.get(round(n[v.index])) not in (None, hold)], context="VERTS"); bm.to_mesh(me); bm.free()
    c = bpy.data.objects.new("p", me); bpy.context.scene.collection.objects.link(c); c.location = at; c.rotation_euler = (0, 0, turn); me.materials.clear(); me.materials.append(material()); return c
