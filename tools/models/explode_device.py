"""Explode the HFM (TopLevel_DEMOCONFIG GLB, from `cad step export`).

    python explode_device.py IN.glb OUT.glb --stage all|prep|explode [options]

Stages
  prep     (on the raw export; needs --machined MACHINED_RAW.glb)
           - drop screws, nuts and heat-set inserts;
           - piston heads: the four finger units have none (bare shaft stub). Copy the head and
             its O-rings from `New Single Digit Machined` onto both pistons of each finger unit,
             placed by the shaft's / pot's world box (the shaft's vertices are baked, so node
             transforms alone don't place it);
           - thumb O-rings: the thumb unit has none. Copy a finger unit's valve O-ring set (the
             thumb's rotary valve has the same grooves in the same place in its unit), and the
             machined piston O-rings onto the thumb's two heads (same head mesh, placed by transform).
  explode  (on a prepped GLB, raw or after process_glb.py): wrap each moved part in a node
           "explode:<name>" holding its offset; --anim writes one glTF clip "explode"
           (0 s assembled -> 1.5 s exploded) instead of baking the offsets, and stores the
           exploded framing in the clip's extras for the site's viewer.
  all      prep, the finger-string fix (process_glb.py's rule), then explode. For renders.

Options: --machined F, --amount A, --anim, --lay DEG, --only NAME, --enclosure x,y,z, --thumb-amount K
Offsets are in each unit's own frame (mm): +Z up the cylinders from the manifold, -Y out of the
valve face; the thumb unit shares that frame. Top-level parts are in the root (CAD) frame, and the
enclosure's own parts (ENCLOSURE) in the glTF world frame.

The explode stage can be re-run on the site model: a model that already has an explode is put back
together first. The enclosure's lid and body are one mesh in the export; split them first, or the
enclosure only moves as a whole:
    split_solids.py hfm.glb tmp.glb "Enclosure:1/COMPOUND/COMPOUND$" "Enclosure body,Enclosure lid"
    explode_device.py tmp.glb hfm.glb --stage explode --anim
The clip's framing also holds the tubes' centre (PIVOT), assembled and exploded: the site's viewers
turn the model around it instead of around the middle of its bounding box.
"""
import math, re, sys
import numpy as np
sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
import glblib as L

src, dst = sys.argv[1:3]
def opt(f, d=None):
    return sys.argv[sys.argv.index(f) + 1] if f in sys.argv else d
STAGE = opt("--stage", "all")
AMOUNT = float(opt("--amount", 1.0))
THUMB_AMOUNT = float(opt("--thumb-amount", 1.0))
ANIM = "--anim" in sys.argv
DROP = r"(?i)screw|hex nut|heat-set"

FINGER = [
    (r"^Valve Cylinder:", (0, -42, 0)),
    (r"^Orings:", (0, -80, 0)),
    (r"^Small Spin Valve:", (0, -80, 0)),
    (r"^ValveStop:", (0, -122, 0)),
    (r"^Cylinder:", (0, 0, 32)),
    (r"^Cylinder Bracket Assembly", (0, 0, 85)),
    (r"^PistonAttachMACHINE:", (0, 0, 140)),
    (r"^Sliding Potentiometer", (0, 0, 180)),
    (r"^Load Cell holder:", (0, 40, 165)),
    (r"^Finger String:", (0, 62, 165)),
]
THUMB = [
    (r"^Valve Cylinder:", (0, -42, 0)),
    (r"^Orings:", (0, -80, 0)),
    (r"^Small Spin Valve:", (0, -80, 0)),
    (r"^New Single Digit_ValveStop:", (0, -122, 0)),
    (r"^Short Cylinders:", (0, 0, 32)),
    (r"^Cylinder Bracket Assembly", (0, 0, 85)),
    (r"^PistonAttachThumbMACHINE:", (0, 0, 140)),
    (r"^Sliding Potentiometer", (0, 0, 180)),
    (r"^Thumb Load Cell holder:", (0, -45, 165)),
]
# the enclosure, opened: the lid comes off its front (+Z, the way the enclosure itself moves out), then
# the PCB slides out after it; glTF world mm, on top of the enclosure's own move
ENCLOSURE = [
    (r"^Enclosure lid$", (0, 0, 80)),
    (r"^PCBV2:1$", (0, 0, 40)),
]
PIVOT = r"^Cylinder:\d$"  # the viewers turn the model around the centre of the finger units' tubes
TOP = [(r"^Enclosure:", (-150, -60, 0))]  # world: 150 mm to the side (away from the thumb), 60 mm forward
ENC = opt("--enclosure")  # world mm "x,y,z" (glTF frame, before --lay)
if ENC:
    wx, wy, wz = map(float, ENC.split(","))
    TOP[0] = (r"^Enclosure:", (wx, -wz, wy))

g, b = L.read(src)
L.unexplode(g)
nodes = g["nodes"]
par = L.parents(g)
leaf = lambda i: nodes[i].get("name", "").split("/")[-1]
root = g["scenes"][g.get("scene", 0)]["nodes"][0]


def is_unit(i):
    return re.match(r"New Single Digit:\d$", leaf(i))


def ancestors(i):
    while i in par:
        i = par[i]
        yield i


def is_thumb(i):
    return re.match(r"Manifold Thumb Assembly:\d$", leaf(i))


def add_node(parent, name, mesh, M):
    nodes.append({"name": name, "mesh": mesh, "matrix": M.T.reshape(-1).tolist()})
    nodes[parent].setdefault("children", []).append(len(nodes) - 1)


def prep():
    global b, par
    gm, bm = L.read(opt("--machined"))
    pm = L.parents(gm)
    # append the machined model's data
    while len(b) % 8:
        b += b"\0"
    boff, nbv, nacc, nmat, nmesh = len(b), len(g["bufferViews"]), len(g["accessors"]), len(g["materials"]), len(g["meshes"])
    b += bm
    for bv in gm["bufferViews"]:
        bv = dict(bv); bv["byteOffset"] = bv.get("byteOffset", 0) + boff; g["bufferViews"].append(bv)
    for a in gm["accessors"]:
        a = dict(a); a["bufferView"] += nbv; g["accessors"].append(a)
    g["materials"] += gm["materials"]
    for m in gm["meshes"]:
        g["meshes"].append({**m, "primitives": [
            {**pr, "attributes": {k: v + nacc for k, v in pr["attributes"].items()},
             **({"indices": pr["indices"] + nacc} if "indices" in pr else {}),
             **({"material": pr["material"] + nmat} if "material" in pr else {})} for pr in m["primitives"]]})
    mleaf = lambda i: gm["nodes"][i].get("name", "").split("/")[-1]
    # machined PistonAttachMACHINE:1 = head + Shaft + piston orings; :2 = head + Pot + piston orings
    graft, pot_head, pot_rings = {}, None, None
    for pa, nd in enumerate(gm["nodes"]):
        if not re.match(r"PistonAttachMACHINE:\d$", mleaf(pa)):
            continue
        kids = nd["children"]
        ref = next(k for k in kids if re.match(r"(Shaft|Pot)MACHINE", mleaf(k)))
        graft[mleaf(ref)] = (L.world_bbox(gm, bm, ref, pm)[0], [k for k in kids if k != ref])
        if mleaf(ref).startswith("Pot"):
            pot_head = next(k for k in kids if mleaf(k).startswith("PistonHead"))
            pot_rings = next(k for k in kids if "orings" in mleaf(k))
    n_added = 0
    # finger units: heads + piston O-rings, placed by the reference part's world box
    for i in range(len(nodes)):
        if not re.match(r"(Shaft|Pot)MACHINE:", leaf(i)) or "Thumb" in nodes[i].get("name", ""):
            continue
        lo_m, extra = graft[leaf(i)]
        T = np.eye(4); T[:3, 3] = L.world_bbox(g, b, i, par)[0] - lo_m
        pa = par[i]
        inv_pa = np.linalg.inv(L.world(g, pa, par))
        for k in extra:
            add_node(pa, nodes[pa]["name"] + "/" + mleaf(k) + " (from machined)", gm["nodes"][k]["mesh"] + nmesh,
                     inv_pa @ T @ L.world(gm, k, pm))
            n_added += 1
    par = L.parents(g)
    # thumb: piston O-rings on its two heads (same head mesh as the machined pot head)
    Wh_m, Wr_m = L.world(gm, pot_head, pm), L.world(gm, pot_rings, pm)
    for i in range(len(nodes)):
        if leaf(i).startswith("PistonHeadMACHINE") and "Thumb" in nodes[i].get("name", ""):
            pa = par[i]
            M = np.linalg.inv(L.world(g, pa, par)) @ L.world(g, i, par) @ np.linalg.inv(Wh_m) @ Wr_m
            add_node(pa, nodes[pa]["name"] + "/piston orings:1 (from machined)", gm["nodes"][pot_rings]["mesh"] + nmesh, M)
            n_added += 1
    # thumb: valve O-rings, a finger unit's set at the same place in the thumb's frame
    unit = next(i for i in range(len(nodes)) if is_unit(i))
    rings = next(k for k in nodes[unit]["children"] if leaf(k).startswith("Orings"))
    for t in [i for i in range(len(nodes)) if is_thumb(i)]:
        add_node(t, nodes[t]["name"] + "/Orings:1 (from finger unit)", nodes[rings]["mesh"], L.local(nodes[rings]))
        n_added += 1
    par = L.parents(g)
    for nd in nodes:
        if "children" in nd:
            nd["children"] = [c for c in nd["children"] if not re.search(DROP, nodes[c].get("name", ""))]
    print("prep: added", n_added, "nodes (heads, piston and valve O-rings)")


moves = {}  # node -> (base, full) translation for its new parent holder


def add_move(n, base, full):
    b0, f0 = moves.get(n, (np.zeros(3), np.zeros(3)))
    moves[n] = (b0 + np.array(base, float), f0 + np.array(full, float))


def string_fix():
    for u in [i for i in range(len(nodes)) if is_unit(i)]:
        kids = nodes[u]["children"]
        s = next(k for k in kids if leaf(k).startswith("Finger String"))
        lh = next(k for k in kids if leaf(k).startswith("Load Cell holder"))
        piece = next(k for k in L.subtree(g, lh) if leaf(k).startswith("Finger piece"))
        s_lo, _ = L.world_bbox(g, b, s, par)
        p_lo, _ = L.world_bbox(g, b, piece, par)
        d = p_lo + np.array([-1.6, -17.7, 3.0]) / 1000 - s_lo
        fix = np.linalg.inv(L.world(g, u, par)[:3, :3]) @ d
        add_move(s, fix, fix)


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


def explode():
    def apply(parent, table, k_amount=1.0):
        for k in nodes[parent].get("children", []):
            off = next((np.array(o, float) for rx, o in table if re.search(rx, leaf(k))), None)
            if off is not None:
                add_move(k, np.zeros(3), off * AMOUNT * k_amount)
    for i in range(len(nodes)):
        if is_unit(i):
            apply(i, FINGER)
        elif is_thumb(i):
            apply(i, THUMB, THUMB_AMOUNT)
    apply(root, TOP)
    for rx, off in ENCLOSURE:  # world offsets, so put into each part's parent frame
        hit = [i for i in range(len(nodes)) if re.search(rx, leaf(i))
               and any(re.match(r"Enclosure:\d$", leaf(a)) for a in ancestors(i))]
        if not hit:
            print("WARNING: no part matches", rx, "(is the enclosure split? see the top of this file)")
        for i in hit:
            d = np.linalg.solve(L.world(g, par[i], par)[:3, :3], np.array(off, float) / 1000 * AMOUNT)
            add_move(i, np.zeros(3), d)

    tubes = [i for i in range(len(nodes)) if re.search(PIVOT, leaf(i))]

    def tube_centre(par):
        lo, hi = zip(*(L.world_bbox(g, b, i, par) for i in tubes))
        return ((np.min(lo, 0) + np.max(hi, 0)) / 2).round(4).tolist()
    pivot = tube_centre(par)
    assembled = L.world_bbox(g, b, root, par)
    anim = []
    for n, (base, full) in moves.items():
        p = par[n]
        nodes.append({"name": "explode:" + leaf(n), "children": [n],
                      "translation": (base if ANIM else full).tolist()})
        h = len(nodes) - 1
        ch = nodes[p]["children"]
        ch[ch.index(n)] = h
        if ANIM and not np.allclose(base, full):
            anim.append((h, base, full))
    if not (ANIM and anim):
        return
    p2 = L.parents(g)
    for h, base, full in anim:  # measure the exploded box with the offsets baked in for a moment
        nodes[h]["translation"] = full.tolist()
    exploded = L.world_bbox(g, b, root, p2)
    exploded_pivot = tube_centre(p2)
    for h, base, full in anim:
        nodes[h]["translation"] = base.tolist()
    t_acc = add_acc([[0.0], [1.5]], "SCALAR", True)
    samplers, channels = [], []
    for h, base, full in anim:
        samplers.append({"input": t_acc, "output": add_acc([base, full], "VEC3"), "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": h, "path": "translation"}})
    (a_lo, a_hi), (e_lo, e_hi) = assembled, exploded
    framing = {
        "assembledCentre": ((a_lo + a_hi) / 2).round(4).tolist(),
        "explodedCentre": ((e_lo + e_hi) / 2).round(4).tolist(),
        "radiusRatio": round(float(np.linalg.norm(e_hi - e_lo) / np.linalg.norm(a_hi - a_lo)), 3),
        "pivot": pivot,
        "explodedPivot": exploded_pivot,
    }
    g["animations"] = [{"name": "explode", "samplers": samplers, "channels": channels,
                        "extras": {"framing": framing}}]
    print("explode clip:", len(anim), "nodes; framing", framing)


if STAGE in ("prep", "all"):
    prep()
    par = L.parents(g)
if STAGE == "all":
    string_fix()
if STAGE in ("explode", "all"):
    explode()
    par = L.parents(g)

LAY = opt("--lay")  # degrees about world Z (glTF frame), e.g. -90 lays the finger units along +X
if LAY:
    a = math.radians(float(LAY)); x1, y1, z1, w1 = 0, 0, math.sin(a / 2), math.cos(a / 2)
    x2, y2, z2, w2 = nodes[root].get("rotation", [0, 0, 0, 1])
    nodes[root]["rotation"] = [w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2,
                               w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2]
ONLY = opt("--only")  # keep just this top-level part (e.g. "New Single Digit:1")
if ONLY:
    nodes[root]["children"] = [c for c in nodes[root]["children"]
                               if leaf(c) == ONLY or any(leaf(k) == ONLY for k in L.subtree(g, c))]
L.write(dst, g, b)
print("wrote", dst)
