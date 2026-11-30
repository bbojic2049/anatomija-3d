"""Blender helpers shared by the export scripts."""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from converter import config
from converter.names import parse_name, make_id

def to_gltf(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]

def collect_structures():
    """Every anatomical MESH or CURVE object in the configured layers, once each."""
    seen, out = set(), []
    for layer, col_name in config.LAYERS.items():
        col = bpy.data.collections.get(col_name)
        if col is None:
            raise SystemExit(f"collection not found: {col_name}")
        for o in col.all_objects:
            if o.type not in ("MESH", "CURVE") or o.name in seen:
                continue
            base, kind, side = parse_name(o.name)
            if kind != "structure" or o.name.endswith("-profile"):
                continue
            seen.add(o.name)
            out.append({"obj": o, "id": make_id(base, side), "en": base, "side": side,
                        "layer": layer, "kind": o.type.lower()})
    return out

def prepare_depsgraph():
    """Switch off subdivision everywhere (keeps triangle counts at the base mesh), then evaluate once.

    Call once, before taking any object references that must survive evaluation.
    The source file is never saved, so the change stays in memory only.
    """
    # Solidify doubles the triangle count by adding an inner shell. Keep it for bones and
    # joints (landmark distances were measured against it); drop it for the soft layers,
    # which the viewer draws double-sided.
    keep_solid = set()
    for key in config.KEEP_SOLIDIFY:
        keep_solid.update(o.name for o in bpy.data.collections[config.LAYERS[key]].all_objects)
    for o in bpy.data.objects:
        for m in o.modifiers:
            if m.type == "SUBSURF":
                m.show_viewport = False
            elif m.type == "SOLIDIFY" and o.name not in keep_solid:
                m.show_viewport = False
        if o.type == "CURVE":   # vessels and nerves: coarser tubes
            o.data.resolution_u = min(o.data.resolution_u, config.CURVE_RESOLUTION_U)
            o.data.bevel_resolution = min(o.data.bevel_resolution, config.CURVE_BEVEL_RESOLUTION)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    return dg

def world_mesh(obj, dg):
    """New mesh in world space from the evaluated object. Caller owns the datablock."""
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    mw = ev.matrix_world.copy()
    me.transform(mw)
    if mw.determinant() < 0:
        me.flip_normals()
    return me

def groups_of(obj):
    """English names of ancestor group headings, nearest first."""
    out, p = [], obj.parent
    while p is not None:
        base, kind, _ = parse_name(p.name)
        if kind == "group":
            out.append(base)
        p = p.parent
    return out
