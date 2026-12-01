"""Build viewer/public/data/names-sr.csv from the research glossaries. No Blender imports.

py -m converter.build_names

Sources, in order of priority (later files are optional and used when present):
  research/skelet-strukture-latin-srpski.csv  keyed by latin + english (skeleton structures)
  research/obelezja-latin-srpski.csv          keyed by latin + english (bone landmarks)
  research/kosti-latin-srpski.csv             keyed by latin only (whole bones, checked first)
  research/<layer>-latin-srpski.csv           keyed by english (other layers: misici, krvni, nervi,
                                              zglobovi, organi, limfni); lowest priority
Output columns: english, latin, serbian, alt, status
The viewer looks names up by the English term, which is unique in Z-Anatomy.
"""
import csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESEARCH = os.path.join(ROOT, "research")
DATA = os.path.join(ROOT, "viewer", "public", "data")
STATUSES = ("confirmed", "derived", "unconfirmed")

def fold(s):
    return re.sub(r"\s+", " ", (s or "").strip().lower())

def latin_keys(latin):
    """Keys under which a whole-bone glossary entry may match a Z-Anatomy Latin name."""
    k = fold(re.sub(r"\(.*?\)", "", latin))
    keys = {k}
    if k.startswith("os "):
        keys.add(k[3:])
    else:
        keys.add("os " + k)
    return keys

def read_csv(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

SYSTEM_LAYERS = ("misici", "krvni", "nervi", "zglobovi", "organi", "limfni")

def merge(terms, bones, structures, landmarks, systems=()):
    """terms: list of (english, latin). Returns rows for names-sr.csv.

    bones: rows keyed by latin. structures / landmarks: rows keyed by english.
    """
    by_latin = {}
    for r in bones:
        if r.get("serbian_primary"):
            for k in latin_keys(r["latin"]):
                by_latin.setdefault(k, r)
    by_en = {}
    for r in list(systems) + list(landmarks) + list(structures):   # later lists win
        if r.get("serbian_primary"):
            by_en[fold(r["english"])] = r
    out, seen = [], set()
    for en, la in terms:
        if fold(en) in seen:
            continue
        seen.add(fold(en))
        r = by_en.get(fold(en))
        if r is None and la:
            r = next((by_latin[k] for k in latin_keys(la) if k in by_latin), None)
        if r is None:
            continue
        status = (r.get("status") or "unconfirmed").strip().lower()
        if status not in STATUSES:
            status = "unconfirmed"
        out.append({"english": en, "latin": la or "", "serbian": r["serbian_primary"].strip(),
                    "alt": (r.get("serbian_alternative") or "").strip(), "status": status})
    return out

def main():
    with open(os.path.join(DATA, "structures.json"), encoding="utf-8") as f:
        S = json.load(f)
    with open(os.path.join(DATA, "landmarks.json"), encoding="utf-8") as f:
        L = json.load(f)
    terms = ([(s["en"], s["la"]) for s in S if s["layer"] == "skelet"] + [(l["en"], l["la"]) for l in L]
             + [(s["en"], s["la"]) for s in S if s["layer"] != "skelet"])
    systems = []
    for layer in SYSTEM_LAYERS:
        systems += read_csv(os.path.join(RESEARCH, f"{layer}-latin-srpski.csv"))
    rows = merge(terms,
                 read_csv(os.path.join(RESEARCH, "kosti-latin-srpski.csv")),
                 read_csv(os.path.join(RESEARCH, "skelet-strukture-latin-srpski.csv")),
                 read_csv(os.path.join(RESEARCH, "obelezja-latin-srpski.csv")),
                 systems)
    with open(os.path.join(DATA, "names-sr.csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["english", "latin", "serbian", "alt", "status"])
        w.writeheader()
        w.writerows(rows)
    total = len({fold(e) for e, _ in terms})
    by_status = {s: sum(1 for r in rows if r["status"] == s) for s in STATUSES}
    print(f"names-sr.csv: {len(rows)} of {total} terms have a Serbian name; {by_status}")

if __name__ == "__main__":
    main()
