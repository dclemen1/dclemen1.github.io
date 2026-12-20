"""Give a finished site GLB an "explode" clip from a table of per-part offsets.

    python explode_rules.py IN.glb OUT.glb RULES.py [--bake] [--amount A] [--fit PERCENT]

RULES.py defines RULES = [(regex, (x, y, z) mm in the glTF world frame: Y up), ...]. The regex is matched
against the node's name, or, if it holds a "/", against its path of names from the root ("A:1/B:2/C:1"),
to tell apart parts of the same name in different assemblies.
Every node whose name matches gets wrapped in a holder node "explode:<name>" that moves it by that
offset. Inside a matched node the same rule is not applied again (a part and its mesh child share
a name), but other rules are, so offsets nest (an assembly moves, and a part inside it moves further).

A model that already has an explode is first put back together, so a site model can be re-run.
Default: writes the clip "explode" (0 s assembled -> 1.5 s exploded), with the exploded framing in the
clip's extras, as explode_device.py does for hfm.glb (the site's build.py reads it).
--bake: writes the exploded pose itself instead (no clip), for previews.
--fit: how far the page backs the camera off when exploded, in % of the size ratio (the page's default is
80). Raise it if parts near the camera are cut off at the viewer's edge.
"""
import re, runpy, sys
import numpy as np
sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
import glblib as L

src, dst, rules_file = sys.argv[1:4]
BAKE = "--bake" in sys.argv
AMOUNT = float(sys.argv[sys.argv.index("--amount") + 1]) if "--amount" in sys.argv else 1.0
FIT = float(sys.argv[sys.argv.index("--fit") + 1]) if "--fit" in sys.argv else None
_rules = runpy.run_path(rules_file)
RULES = [(re.compile(rx), np.array(off, float) / 1000 * AMOUNT) for rx, off in _rules["RULES"]]
FIT = FIT or _rules.get("FIT")  # a rules file may set FIT = PERCENT; --fit overrides it

g, b = L.read(src)
# a model that already has an explode: undo it (drop the clip, take out the holder nodes), so this can be re-run
g["animations"] = [a for a in g.get("animations", []) if a.get("name") != "explode"]
if not g["animations"]:
    del g["animations"]
holder = lambda i: g["nodes"][i].get("name", "").startswith("explode:")
if any(holder(i) for i in range(len(g["nodes"]))):
    unwrap = lambda i: unwrap(g["nodes"][i]["children"][0]) if holder(i) else i
    keep = [i for i in range(len(g["nodes"])) if not holder(i)]
    new_i = {old: k for k, old in enumerate(keep)}
    kids = {i: [new_i[unwrap(c)] for c in nd["children"]] for i, nd in enumerate(g["nodes"]) if "children" in nd}
    for sc in g["scenes"]:
        sc["nodes"] = [new_i[unwrap(c)] for c in sc["nodes"]]
    for i, k in kids.items():
        g["nodes"][i]["children"] = k
    for an in g.get("animations", []):
        for ch in an["channels"]:
            ch["target"]["node"] = new_i[ch["target"]["node"]]
    g["nodes"] = [g["nodes"][i] for i in keep]
nodes = g["nodes"]
par = L.parents(g)
root = g["scenes"][g.get("scene", 0)]["nodes"][0]
name = lambda i: nodes[i].get("name", "")

VERTS = {}


def exact_bbox(n, par):
    """World box of the meshes under node n from their vertices (accessor boxes overstate rotated parts)."""
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    for k in L.subtree(g, n):
        nd = nodes[k]
        if "mesh" not in nd:
            continue
        M = L.world(g, k, par)
        for pr in g["meshes"][nd["mesh"]]["primitives"]:
            i = pr["attributes"]["POSITION"]
            if i not in VERTS:
                a = g["accessors"][i]
                v = L.positions(g, b, i)
                if a.get("normalized"):
                    v = np.maximum(v / {5122: 32767.0, 5120: 127.0}[a["componentType"]], -1)
                VERTS[i] = v
            w = VERTS[i] @ M[:3, :3].T + M[:3, 3]
            lo, hi = np.minimum(lo, w.min(0)), np.maximum(hi, w.max(0))
    return lo, hi


moves = []  # (node, offset in its parent's frame)
used = set()


def walk(n, active, path=""):
    path = path + "/" + name(n) if path else name(n)
    for k, (rx, off) in enumerate(RULES):
        if k not in active and rx.search(path if "/" in rx.pattern else name(n)):
            Wp = L.world(g, par[n], par)
            moves.append((n, np.linalg.solve(Wp[:3, :3], off)))
            active = active | {k}
            used.add(k)
            break
    for c in nodes[n].get("children", []):
        walk(c, active, path)


walk(root, frozenset())
for k, (rx, _) in enumerate(RULES):
    if k not in used:
        print("WARNING: no part matches", rx.pattern)

assembled = exact_bbox(root, par)
holders = []
for n, off in moves:
    p = par[n]
    nodes.append({"name": "explode:" + name(n), "children": [n], "translation": off.tolist()})
    h = len(nodes) - 1
    ch = nodes[p]["children"]
    ch[ch.index(n)] = h
    holders.append((h, off))
par = L.parents(g)
exploded = exact_bbox(root, par)
print(f"{len(moves)} parts moved")

if not BAKE:
    def add_acc(arr, typ, minmax=False):
        global b
        while len(b) % 4:
            b += b"\0"
        off = len(b)
        data = np.asarray(arr, np.float32).tobytes()
        b += data
        g["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
        acc = {"bufferView": len(g["bufferViews"]) - 1, "componentType": 5126, "count": len(arr), "type": typ}
        if minmax:
            a = np.asarray(arr, np.float32).reshape(len(arr), -1)
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        g["accessors"].append(acc)
        return len(g["accessors"]) - 1

    t_acc = add_acc([[0.0], [1.5]], "SCALAR", True)
    samplers, channels = [], []
    for h, off in holders:
        nodes[h]["translation"] = [0.0, 0.0, 0.0]
        samplers.append({"input": t_acc, "output": add_acc([np.zeros(3), off], "VEC3"), "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": h, "path": "translation"}})
    (a_lo, a_hi), (e_lo, e_hi) = assembled, exploded
    framing = {
        "assembledCentre": ((a_lo + a_hi) / 2).round(4).tolist(),
        "explodedCentre": ((e_lo + e_hi) / 2).round(4).tolist(),
        "radiusRatio": round(float(np.linalg.norm(e_hi - e_lo) / np.linalg.norm(a_hi - a_lo)), 3),
    }
    if FIT:
        framing["fitPercent"] = FIT
    g["animations"] = [{"name": "explode", "samplers": samplers, "channels": channels,
                        "extras": {"framing": framing}}]
    print("framing", framing)
L.write(dst, g, b)
print("wrote", dst)
