"""Opens a festival file ready to watch: through the camera, lit, playing."""
import bpy


def go():
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type != "VIEW_3D": continue
            s = a.spaces.active; s.shading.type = "RENDERED"; s.overlay.show_overlays = False; s.region_3d.view_perspective = "CAMERA"
            region = next(r for r in a.regions if r.type == "WINDOW")
            with bpy.context.temp_override(window=w, area=a, region=region):
                bpy.ops.view3d.view_center_camera()
                if not w.screen.is_animation_playing: bpy.ops.screen.animation_play()
            return None
    return .5


bpy.app.timers.register(go, first_interval=1.5)
