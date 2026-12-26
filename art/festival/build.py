"""Builds the festival. Run it with Blender, from this folder:

    blender -b --factory-startup -P build.py -- person artist     one person, into cache/ (about two minutes: cloth)
    blender -b --factory-startup -P build.py -- cast              everybody and every move, into festival-people.blend, and out to Festi
    blender -b --factory-startup -P build.py -- export            only the last part: send out what is in festival-people.blend, edits and all
    blender -b --factory-startup -P build.py -- stage             the stage, into festival-stage.blend, and out to Festi
    blender -b --factory-startup -P build.py -- summit            the second stage, the mountain, into festival-summit.blend, and out to Festi

Then open the .blend files and look around. Actions are named after the moves; 24 frames a second is 120 BPM."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
sys.stdout.reconfigure(line_buffering=True)

HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.join(HERE, "cache"); os.makedirs(CACHE, exist_ok=True)
args = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 24
if args[0] == "person":
    import people, rig
    r = rig.armature(); seed = list(people.WARDROBE).index(args[1]) * 7 + 1
    ob = people.dress(args[1], r, seed); print("MADE", args[1], len(ob.data.vertices)); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(CACHE, args[1] + ".blend"), compress=True)
if args[0] == "cast": import cast; cast.build(HERE, CACHE); cast.export(HERE)
if args[0] == "export": import cast; bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "festival-people.blend")); cast.export(HERE)
if args[0] in ("stage", "summit"): import stage; stage.build(HERE, "ribcage" if args[0] == "stage" else "summit")
