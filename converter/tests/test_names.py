import json, os, unittest, collections
from converter.names import parse_name, make_id, load_latin, latin_for

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TA2 = os.path.join(ROOT, "research", "z-anatomy", "TA2.csv")
INV = os.path.join(ROOT, "research", "z-anatomy", "out.json")

class ParseName(unittest.TestCase):
    def test_sides(self):
        self.assertEqual(parse_name("Humerus.l"), ("Humerus", "structure", "l"))
        self.assertEqual(parse_name("Humerus.r"), ("Humerus", "structure", "r"))
        self.assertEqual(parse_name("Sternum"), ("Sternum", "structure", "m"))
    def test_leading_space_is_stripped(self):
        self.assertEqual(parse_name(" Posterior transverse collateral sulcus.l")[0],
                         "Posterior transverse collateral sulcus")
    def test_labels(self):
        self.assertEqual(parse_name("Greater tubercle.t"), ("Greater tubercle", "label", "r"))
        self.assertEqual(parse_name("Greater tubercle.s"), ("Greater tubercle", "label", "l"))
        self.assertEqual(parse_name("Axial skeleton.g"), ("Axial skeleton", "group", "m"))
    def test_helpers(self):
        self.assertEqual(parse_name("Greater tubercle.j")[1], "line")
        self.assertEqual(parse_name("Adductor tubercle.i")[1], "patch")
        self.assertEqual(parse_name("Anconeus muscle.ol"), ("Anconeus muscle", "insertion", "l"))
        self.assertEqual(parse_name("Biceps brachii muscle.e2r"), ("Biceps brachii muscle", "insertion", "r"))
    def test_dot_inside_name_is_not_a_suffix(self):
        self.assertEqual(parse_name("Vertebra C1.5 part"), ("Vertebra C1.5 part", "structure", "m"))
    def test_inventory_counts(self):
        obs = json.load(open(INV, encoding="utf-8"))["obs"]
        kinds = collections.Counter(parse_name(o["name"])[1] for o in obs if o["type"] == "MESH")
        self.assertEqual(kinds["line"], 1228)
        self.assertEqual(kinds["patch"], 344)
        self.assertEqual(kinds["insertion"], 705)

class Ids(unittest.TestCase):
    def test_make_id(self):
        self.assertEqual(make_id("Humerus", "l"), "humerus_l")
        self.assertEqual(make_id("Sternum", "m"), "sternum")
        self.assertEqual(make_id("Body of 1st rib (costa I)", "r"), "body_of_1st_rib_costa_i_r")

class Latin(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.t = load_latin(TA2)
    def test_known_terms(self):
        self.assertEqual(latin_for("Humerus", self.t), "Humerus")
        self.assertEqual(latin_for("Greater tubercle", self.t), "Tuberculum majus")
    def test_case_and_space_insensitive(self):
        self.assertEqual(latin_for(" greater  Tubercle ", self.t), "Tuberculum majus")
    def test_missing(self):
        self.assertIsNone(latin_for("No such structure", self.t))
    def test_size(self):
        self.assertGreater(len(self.t), 7000)

if __name__ == "__main__":
    unittest.main()
