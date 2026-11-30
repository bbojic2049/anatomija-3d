import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "viewer", "public", "data")
TA2_CSV = os.path.join(ROOT, "research", "z-anatomy", "TA2.csv")
LAYERS = {
    "skelet": "1: Skeletal system",
    "zglobovi": "3: Joints",
    "misici": "4: Muscular system",
    "krvni": "5: Cardiovascular system",
    "limfni": "6: Lymphoid organs",
    "nervi": "7: Nervous system & Sense organs",
    "organi": "8: Visceral systems",
}
# Fraction of triangles to keep per layer; 1.0 means no simplification. Tuned in Task 3.
DECIMATE = {k: 1.0 for k in LAYERS}
DECIMATE.update({"misici": 0.4, "nervi": 0.5})   # measured 30 Nov 2026: 2.14 M and 1.21 M triangles undecimated
COLORS = {
    "skelet": (0.89, 0.85, 0.74, 1), "zglobovi": (0.80, 0.86, 0.90, 1),
    "misici": (0.69, 0.22, 0.20, 1), "krvni": (0.78, 0.12, 0.16, 1),
    "limfni": (0.45, 0.70, 0.45, 1), "nervi": (0.93, 0.80, 0.30, 1),
    "organi": (0.80, 0.55, 0.50, 1),
}
SURFACE_TOLERANCE_M = 0.002
KEEP_SOLIDIFY = ("skelet", "zglobovi")
CURVE_RESOLUTION_U = 4
CURVE_BEVEL_RESOLUTION = 1
