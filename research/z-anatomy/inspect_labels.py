"""Spike: run inside Blender against Startup.blend.

blender -b Startup.blend --python inspect_labels.py -- <out.json>

Answers: where do landmark labels sit relative to the bone surface, how are
leader-line (.j) meshes related to labels, and which modifiers do meshes carry.
"""
import bpy, sys, json, collections
from mathutils.bvhtree import BVHTree

out_path = sys.argv[sys.argv.index("--") + 1]
dg = bpy.context.evaluated_depsgraph_get()
res = {}

# 1. modifier types
mods = collections.Counter()
for o in bpy.data.objects:
    for m in o.modifiers:
        mods[(o.type, m.type)] += 1
res["modifiers"] = {f"{k[0]}:{k[1]}": v for k, v in mods.most_common()}

# 2. family of two sample bones
def family(name):
    o = bpy.data.objects.get(name)
    if not o:
        return None
    rows = []
    for c in o.children_recursive:
        rows.append({"name": c.name, "type": c.type, "parent": c.parent.name,
                     "mods": [m.type for m in c.modifiers],
                     "hooks": [m.object.name if m.object else None for m in c.modifiers if m.type == "HOOK"],
                     "hidden": c.hide_viewport or c.hide_get() if c.name in bpy.context.view_layer.objects else None})
    return rows
res["family_humerus_l"] = family("Humerus.l")
res["family_humerus_r"] = family("Humerus.r")

# 3. BVH per bone (evaluated, world space)
bvh_cache = {}
def bvh(o):
    if o.name not in bvh_cache:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        verts = [ev.matrix_world @ v.co for v in me.vertices]
        polys = [tuple(p.vertices) for p in me.polygons]
        bvh_cache[o.name] = BVHTree.FromPolygons(verts, polys) if polys else None
        ev.to_mesh_clear()
    return bvh_cache[o.name]

def dist(o, p):
    t = bvh(o)
    if t is None:
        return None
    loc, n, i, d = t.find_nearest(p)
    return d

def world_verts(o):
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    vs = [tuple(ev.matrix_world @ v.co) for v in me.vertices]
    ev.to_mesh_clear()
    return vs

def bone_of(o):
    p = o.parent
    while p is not None and p.type != "MESH":
        p = p.parent
    return p

labels = [o for o in bpy.data.objects if o.type == "FONT" and (o.name.endswith(".t") or o.name.endswith(".s"))]
res["label_count"] = len(labels)
rows = []
stats = collections.Counter()
for lab in labels:
    bone = bone_of(lab)
    if bone is None:
        stats["no_mesh_parent"] += 1
        continue
    base = lab.name[:-2]
    lp = lab.matrix_world.translation
    row = {"label": lab.name, "bone": bone.name, "label_pos": tuple(lp), "label_dist": dist(bone, lp)}
    # candidate leader lines: same base name with .j suffix variants, or hooked to this label
    cands = [o for o in bpy.data.objects if o.type == "MESH" and o.name.endswith(".j")
             and (o.name[:-2] == base or any(m.type == "HOOK" and m.object == lab for m in o.modifiers))]
    row["line_candidates"] = []
    for c in cands:
        vs = world_verts(c)
        ds = [dist(bone, __import__("mathutils").Vector(v)) for v in vs]
        row["line_candidates"].append({"name": c.name, "parent": c.parent.name if c.parent else None,
                                       "n_verts": len(vs), "verts": vs, "dists": ds})
    stats[f"cands_{len(cands)}"] += 1
    rows.append(row)
res["labels"] = rows
res["stats"] = dict(stats)

json.dump(res, open(out_path, "w", encoding="utf-8"), indent=1)
print("WROTE", out_path)
