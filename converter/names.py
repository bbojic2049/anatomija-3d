"""Object-name parsing and Latin lookup for Z-Anatomy. No Blender imports."""
import re

_SUFFIX = re.compile(r"\.(l|r|t|s|st|g|j|i|[oe]\d*[lr])$")

def parse_name(name):
    name = name.strip()
    m = _SUFFIX.search(name)
    if not m:
        return name, "structure", "m"
    base, suf = name[:m.start()].strip(), m.group(1)
    if suf in ("l", "r"):
        return base, "structure", suf
    if suf == "t":
        return base, "label", "r"
    if suf in ("s", "st"):
        return base, "label", "l"
    if suf == "g":
        return base, "group", "m"
    if suf == "j":
        return base, "line", "m"
    if suf == "i":
        return base, "patch", "m"
    return base, "insertion", suf[-1]

def make_id(base, side):
    slug = re.sub(r"[^a-z0-9]+", "_", base.lower()).strip("_")
    return slug if side == "m" else f"{slug}_{side}"

def _key(s):
    return re.sub(r"\s+", " ", s.strip().lower())

def load_latin(csv_path):
    table = {}
    with open(csv_path, encoding="utf-8-sig") as f:
        next(f)
        for line in f:
            parts = line.strip().strip('"').split(";")
            if len(parts) >= 3 and parts[1] and parts[2]:
                table.setdefault(_key(parts[1]), parts[2].strip())
    return table

def latin_for(base, table):
    return table.get(_key(base))
