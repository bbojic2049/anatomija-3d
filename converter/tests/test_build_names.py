import unittest
from converter.build_names import merge, latin_keys

BONES = [{"latin": "femur", "serbian_primary": "butna kost", "serbian_alternative": "", "status": "confirmed"},
         {"latin": "os frontale", "serbian_primary": "čeona kost", "serbian_alternative": "", "status": "confirmed"}]

class LatinKeys(unittest.TestCase):
    def test_os_prefix_both_ways(self):
        self.assertIn("os femoris", latin_keys("Os femoris"))
        self.assertIn("femur", latin_keys("os femur"))
        self.assertIn("os frontale", latin_keys("frontale"))
    def test_parentheses_removed(self):
        self.assertIn("atlas", latin_keys("Atlas (C1)"))

class Merge(unittest.TestCase):
    def test_bone_matched_by_latin(self):
        rows = merge([("Frontal bone", "Os frontale")], BONES, [], [])
        self.assertEqual(rows[0]["serbian"], "čeona kost")
        self.assertEqual(rows[0]["english"], "Frontal bone")
    def test_structure_file_wins_over_bone_file(self):
        s = [{"english": "Frontal bone", "latin": "Os frontale", "serbian_primary": "čeona kost X",
              "serbian_alternative": "a", "status": "derived"}]
        rows = merge([("Frontal bone", "Os frontale")], BONES, s, [])
        self.assertEqual((rows[0]["serbian"], rows[0]["status"], rows[0]["alt"]), ("čeona kost X", "derived", "a"))
    def test_landmark_matched_by_english(self):
        l = [{"english": "Greater tubercle", "latin": "Tuberculum majus", "serbian_primary": "velika kvržica",
              "serbian_alternative": "", "status": "confirmed"}]
        rows = merge([("Greater tubercle", "Tuberculum majus")], [], [], l)
        self.assertEqual(rows[0]["serbian"], "velika kvržica")
    def test_no_match_no_row(self):
        self.assertEqual(merge([("Mystery", "Mysterium")], BONES, [], []), [])
    def test_duplicates_collapse_and_bad_status_is_unconfirmed(self):
        l = [{"english": "Head", "latin": "Caput", "serbian_primary": "glava", "serbian_alternative": "", "status": "sure"}]
        rows = merge([("Head", "Caput"), ("Head", "Caput")], [], [], l)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["status"], "unconfirmed")

    def test_system_layer_matched_by_english(self):
        m = [{"english": "Biceps brachii", "latin": "Musculus biceps brachii", "serbian_primary": "dvoglavi mišić nadlaktice",
              "serbian_alternative": "", "status": "confirmed"}]
        rows = merge([("Biceps brachii", "Musculus biceps brachii")], [], [], [], m)
        self.assertEqual(rows[0]["serbian"], "dvoglavi mišić nadlaktice")
    def test_skeleton_wins_over_system_layer(self):
        s = [{"english": "Head", "serbian_primary": "glava kosti", "status": "confirmed"}]
        m = [{"english": "Head", "serbian_primary": "glava mišića", "status": "derived"}]
        rows = merge([("Head", "Caput")], [], s, [], m)
        self.assertEqual(rows[0]["serbian"], "glava kosti")

if __name__ == "__main__":
    unittest.main()
