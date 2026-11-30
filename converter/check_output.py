"""Validate the converter output folder. No Blender imports.

py -m converter.check_output [out_dir]
"""
import json, os, sys, collections

LAYER_KEYS = ("skelet", "zglobovi", "misici", "krvni", "limfni", "nervi", "organi")

def check(out_dir, required_layers=LAYER_KEYS, min_structures=2500, min_landmarks=800):
    problems = []
    def load(name):
        p = os.path.join(out_dir, name)
        if not os.path.exists(p):
            problems.append(f"missing file {name}")
            return []
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    structures, landmarks = load("structures.json"), load("landmarks.json")
    for l in required_layers:
        p = os.path.join(out_dir, f"{l}.glb")
        ok = False
        if os.path.exists(p):
            with open(p, "rb") as f:
                ok = f.read(4) == b"glTF"
        if not ok:
            problems.append(f"missing or invalid layer file {l}.glb")
    ids = collections.Counter(s["id"] for s in structures)
    problems += [f"duplicate structure id {i}" for i, n in ids.items() if n > 1]
    lids = collections.Counter(l["id"] for l in landmarks)
    problems += [f"duplicate landmark id {i}" for i, n in lids.items() if n > 1]
    if len(structures) < min_structures:
        problems.append(f"only {len(structures)} structures, expected at least {min_structures}")
    if len(landmarks) < min_landmarks:
        problems.append(f"only {len(landmarks)} landmarks, expected at least {min_landmarks}")
    for s in structures:
        if s["layer"] == "skelet" and not s.get("la"):
            problems.append(f'bone without Latin name: {s["id"]}')
    for l in landmarks:
        if l["bone"] not in ids:
            problems.append(f'landmark {l["id"]} has unknown bone {l["bone"]}')
        x, y, z = l["pos"]
        if not (-1.0 < x < 1.0 and -0.1 < y < 2.2 and -0.6 < z < 0.6):
            problems.append(f'landmark {l["id"]} has implausible position {l["pos"]}')
    return problems

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "viewer", "public", "data")
    probs = check(out)
    for p in probs[:50]:
        print("PROBLEM:", p)
    print(f"{len(probs)} problem(s)")
    sys.exit(1 if probs else 0)
