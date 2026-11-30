"""blender -b Startup.blend --python converter/export_data.py

Writes structures.json, landmarks.json and report.json.
"""
import bpy, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from converter import config
from converter.names import parse_name, make_id, load_latin, latin_for
from converter.bl_common import collect_structures, world_mesh, to_gltf, groups_of, prepare_depsgraph

dg = prepare_depsgraph()
latin = load_latin(config.TA2_CSV)
structs = collect_structures()
by_name = {s["obj"].name: s for s in structs}
by_id, dup = {}, []
for s in structs:
    if s["id"] in by_id:
        dup.append(s["obj"].name)
    else:
        by_id[s["id"]] = s

_bvh = {}
def bvh(obj):
    if obj.name not in _bvh:
        me = world_mesh(obj, dg)
        _bvh[obj.name] = BVHTree.FromPolygons([v.co.copy() for v in me.vertices],
                                              [tuple(p.vertices) for p in me.polygons])
        bpy.data.meshes.remove(me)
    return _bvh[obj.name]

def line_end_on(label, bone):
    """World point where the label's leader line meets the bone, and its distance."""
    base = parse_name(label.name)[0]
    for c in label.children:
        if c.type == "MESH" and parse_name(c.name)[:2] == (base, "line"):
            me = world_mesh(c, dg)
            pts = [v.co.copy() for v in me.vertices]
            bpy.data.meshes.remove(me)
            if not pts:
                return None, None
            best = min((bvh(bone).find_nearest(p) for p in pts), key=lambda t: t[3])
            return best[0], best[3]
    return None, None

landmarks, skipped, approx, anchors = [], [], [], {}
skel = bpy.data.collections[config.LAYERS["skelet"]]
label_names = [o.name for o in skel.all_objects if o.type == "FONT"]
for lab_name in label_names:
    lab = bpy.data.objects[lab_name]
    base, kind, side = parse_name(lab.name)
    if kind != "label" or side != "r":          # .t labels only; left side is mirrored below
        continue
    bone = lab.parent
    while bone is not None and bone.name not in by_name:
        bone = bone.parent
    if bone is None or bone.type != "MESH":
        skipped.append([lab.name, "no bone parent"]); continue
    loc, d = line_end_on(lab, bone)
    if loc is None:
        skipped.append([lab.name, "no leader line"]); continue
    b = by_name[bone.name]
    targets = [(b, loc, d)]
    if b["side"] == "r":                         # mirror to the left twin
        twin = by_id.get(make_id(b["en"], "l"))
        if twin and twin["obj"].type == "MESH":
            mloc = Vector((-loc.x, loc.y, loc.z))
            hit = bvh(twin["obj"]).find_nearest(mloc)
            targets.append((twin, hit[0], hit[3] + d))
    for t, p, dist in targets:
        if base == t["en"]:                      # the bone's own label: anchor for its name tag
            anchors[t["id"]] = to_gltf(p); continue
        rec = {"id": f'{t["id"]}__{make_id(base, "m")}', "bone": t["id"], "en": base,
               "la": latin_for(base, latin), "side": t["side"], "pos": to_gltf(p),
               "approx": dist > config.SURFACE_TOLERANCE_M}
        if rec["approx"]:
            approx.append([rec["id"], round(dist, 4)])
        landmarks.append(rec)

structures = [{"id": s["id"], "en": s["en"], "la": latin_for(s["en"], latin), "layer": s["layer"],
               "side": s["side"], "kind": s["kind"], "groups": groups_of(s["obj"]),
               "anchor": anchors.get(s["id"])} for s in by_id.values()]

os.makedirs(config.OUT_DIR, exist_ok=True)
def dump(name, data):
    with open(os.path.join(config.OUT_DIR, name), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
dump("structures.json", structures)
dump("landmarks.json", landmarks)
per_layer = {}
for s in structures:
    per_layer[s["layer"]] = per_layer.get(s["layer"], 0) + 1
_rp = os.path.join(config.OUT_DIR, "report.json")
_old_layers = {}
if os.path.exists(_rp):                          # keep the layer statistics written by export_layers.py
    with open(_rp, encoding="utf-8") as f:
        _old_layers = json.load(f).get("layers", {})
dump("report.json", {
    "layers": _old_layers,
    "counts": {"structures": len(structures), "per_layer": per_layer, "landmarks": len(landmarks),
               "landmark_names": len({l["en"] for l in landmarks})},
    "no_latin": sorted({s["en"] for s in structures if not s["la"]} | {l["en"] for l in landmarks if not l["la"]}),
    "skipped_labels": skipped, "duplicate_ids": dup, "approx_landmarks": approx})
print("EXPORT_DATA_DONE", len(structures), len(landmarks))
