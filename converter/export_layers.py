"""blender -b Startup.blend --python converter/export_layers.py [-- layer ...]

Writes one Draco-compressed <layer>.glb per layer. Each structure is one mesh node
named by its structure id, already in world space.
"""
import bpy, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from converter import config
from converter.bl_common import collect_structures, world_mesh, prepare_depsgraph

only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
layers = [l for l in config.LAYERS if not only or l in only]
dg = prepare_depsgraph()
structs = collect_structures()

# Phase 1: build world-space meshes while the depsgraph of the source scene is valid.
built, seen_ids = {l: [] for l in layers}, set()
for s in structs:
    if s["id"] in seen_ids:
        continue
    seen_ids.add(s["id"])
    if s["layer"] not in built:
        continue
    try:
        me = world_mesh(s["obj"], dg)
    except RuntimeError as e:
        print("SKIP", s["id"], e)
        continue
    if len(me.polygons) == 0:
        bpy.data.meshes.remove(me)
        print("EMPTY", s["id"])
        continue
    built[s["layer"]].append((s["id"], me))

# Phase 2: one collection per layer, export it.
stats = {}
scene = bpy.context.scene
os.makedirs(config.OUT_DIR, exist_ok=True)
for layer in layers:
    mat = bpy.data.materials.new(f"mat_{layer}")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = config.COLORS[layer]
    bsdf.inputs["Roughness"].default_value = 0.7
    col = bpy.data.collections.new(f"export_{layer}")
    scene.collection.children.link(col)
    ratio, tris = config.DECIMATE[layer], 0
    for sid, me in built[layer]:
        me.materials.clear()
        me.materials.append(mat)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        ob = bpy.data.objects.new(sid, me)
        col.objects.link(ob)
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        if ratio < 1.0 and n > 400:
            ob.modifiers.new("dec", "DECIMATE").ratio = ratio
            n = int(n * ratio)
        tris += n
    path = os.path.join(config.OUT_DIR, f"{layer}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", collection=col.name,
                              export_apply=True, export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT",
                              export_animations=False, export_skins=False, export_morph=False,
                              export_cameras=False, export_lights=False,
                              export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6,
                              export_draco_position_quantization=14,
                              export_draco_normal_quantization=10)
    stats[layer] = {"file": f"{layer}.glb", "bytes": os.path.getsize(path), "triangles": tris,
                    "objects": len(built[layer]), "decimate": ratio}
    print("LAYER_DONE", layer, stats[layer])

rp = os.path.join(config.OUT_DIR, "report.json")
rep = json.load(open(rp, encoding="utf-8")) if os.path.exists(rp) else {}
rep.setdefault("layers", {}).update(stats)
json.dump(rep, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("EXPORT_LAYERS_DONE")
