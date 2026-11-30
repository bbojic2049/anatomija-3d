"""Render a check image of exported layers with landmark pins.

blender -b --factory-startup --python converter/render_check.py -- <out.png> <view> <layer> [layer ...]
view: front | side | humerus
"""
import bpy, json, os, sys, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from converter import config

args = sys.argv[sys.argv.index("--") + 1:]
png, view, layers = args[0], args[1], args[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for l in layers:
    bpy.ops.import_scene.gltf(filepath=os.path.join(config.OUT_DIR, f"{l}.glb"))

def from_gltf(p):
    return Vector((p[0], -p[2], p[1]))

pin_mat = bpy.data.materials.new("pin"); pin_mat.diffuse_color = (1, 0, 0, 1)
lm = json.load(open(os.path.join(config.OUT_DIR, "landmarks.json"), encoding="utf-8"))
pins = [l for l in lm if view != "humerus" or l["bone"] == "humerus_l"]
r = 0.004 if view == "humerus" else 0.006
bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=1)
proto = bpy.context.object; proto.data.materials.append(pin_mat)
for l in pins:
    o = proto.copy(); o.location = from_gltf(l["pos"]); bpy.context.scene.collection.objects.link(o)
proto.location = (0, 0, -5)

cam_data = bpy.data.cameras.new("cam"); cam_data.type = "ORTHO"
cam = bpy.data.objects.new("cam", cam_data); bpy.context.scene.collection.objects.link(cam)
if view == "front":      # looking from the front (-Y) toward +Y
    cam.location, cam.rotation_euler, cam_data.ortho_scale = (0, -5, 0.9), (math.pi / 2, 0, 0), 1.9
elif view == "side":
    cam.location, cam.rotation_euler, cam_data.ortho_scale = (5, 0, 0.9), (math.pi / 2, 0, math.pi / 2), 1.9
else:
    cam.location, cam.rotation_euler, cam_data.ortho_scale = (0.2, -5, 1.27), (math.pi / 2, 0, 0), 0.42
sc = bpy.context.scene
sc.camera = cam
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "MATERIAL"
sc.display.shading.show_backface_culling = True
sc.render.resolution_x, sc.render.resolution_y = (700, 1400) if view != "humerus" else (700, 1100)
sc.render.filepath = png
bpy.ops.render.render(write_still=True)
print("RENDER_DONE", png)
