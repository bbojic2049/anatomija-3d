import json, os, tempfile, unittest
from converter.check_output import check

def write(d, structures, landmarks, layers=("skelet",)):
    with open(os.path.join(d, "structures.json"), "w", encoding="utf-8") as f:
        json.dump(structures, f)
    with open(os.path.join(d, "landmarks.json"), "w", encoding="utf-8") as f:
        json.dump(landmarks, f)
    for l in layers:
        with open(os.path.join(d, f"{l}.glb"), "wb") as f:
            f.write(b"glTF" + b"\0" * 100)

S = {"id": "humerus_l", "en": "Humerus", "la": "Humerus", "layer": "skelet", "side": "l",
     "kind": "mesh", "groups": [], "anchor": [0.2, 1.3, 0.0]}
L = {"id": "humerus_l__greater_tubercle", "bone": "humerus_l", "en": "Greater tubercle",
     "la": "Tuberculum majus", "side": "l", "pos": [0.2, 1.4, 0.0], "approx": False}

class Check(unittest.TestCase):
    def run_check(self, structures, landmarks, layers=("skelet",)):
        with tempfile.TemporaryDirectory() as d:
            write(d, structures, landmarks, layers)
            return check(d, required_layers=("skelet",), min_structures=1, min_landmarks=1)
    def test_valid_passes(self):
        self.assertEqual(self.run_check([S], [L]), [])
    def test_duplicate_id(self):
        self.assertTrue(any("duplicate" in p for p in self.run_check([S, S], [L])))
    def test_landmark_with_unknown_bone(self):
        bad = dict(L, bone="nope")
        self.assertTrue(any("unknown bone" in p for p in self.run_check([S], [bad])))
    def test_missing_layer_file(self):
        self.assertTrue(any("skelet.glb" in p for p in self.run_check([S], [L], layers=())))
    def test_bone_without_latin(self):
        bad = dict(S, la=None)
        self.assertTrue(any("Latin" in p for p in self.run_check([bad], [L])))
    def test_bad_position(self):
        bad = dict(L, pos=[0, 9, 0])
        self.assertTrue(any("position" in p for p in self.run_check([S], [bad])))
    def test_too_few(self):
        with tempfile.TemporaryDirectory() as d:
            write(d, [S], [L])
            probs = check(d, required_layers=("skelet",), min_structures=5, min_landmarks=5)
        self.assertEqual(sum("expected at least" in p for p in probs), 2)

if __name__ == "__main__":
    unittest.main()
