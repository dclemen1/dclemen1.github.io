"""Tiny GLB helpers: read/write, node world matrices, world bounding boxes."""
import json, struct
import numpy as np


def read(path):
    b = open(path, "rb").read()
    jl = struct.unpack("<I", b[12:16])[0]
    g = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack("<I", b[off:off + 4])[0]
    binc = bytearray(b[off + 8:off + 8 + bl])
    return g, binc


def write(path, g, binc):
    while len(binc) % 4:
        binc += b"\0"
    if g.get("buffers"):
        g["buffers"][0]["byteLength"] = len(binc)
    js = json.dumps(g, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(binc)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<I4s", len(js), b"JSON") + js
    out += struct.pack("<I4s", len(binc), b"BIN\0") + bytes(binc)
    open(path, "wb").write(out)


def local(nd):
    if "matrix" in nd:
        return np.array(nd["matrix"], float).reshape(4, 4).T
    T = np.eye(4)
    t = nd.get("translation", [0, 0, 0])
    q = nd.get("rotation", [0, 0, 0, 1])
    s = nd.get("scale", [1, 1, 1])
    x, y, z, w = q
    R = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    T[:3, :3] = R * np.array(s)
    T[:3, 3] = t
    return T


def parents(g):
    p = {}
    for i, nd in enumerate(g["nodes"]):
        for c in nd.get("children", []):
            p[c] = i
    return p


def world(g, n, par=None):
    par = par if par is not None else parents(g)
    M = local(g["nodes"][n])
    while n in par:
        n = par[n]
        M = local(g["nodes"][n]) @ M
    return M


def positions(g, binc, acc_i):
    a = g["accessors"][acc_i]
    bv = g["bufferViews"][a["bufferView"]]
    comp = {5126: ("<f4", 4), 5123: ("<u2", 2), 5122: ("<i2", 2), 5121: ("u1", 1), 5120: ("i1", 1)}[a["componentType"]]
    stride = bv.get("byteStride", 3 * comp[1])
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = np.frombuffer(bytes(binc), dtype=np.uint8, count=stride * a["count"], offset=start).reshape(a["count"], stride)
    v = raw[:, :3 * comp[1]].copy().view(comp[0]).reshape(a["count"], 3).astype(float)
    return v


def subtree(g, n):
    out = [n]
    for c in g["nodes"][n].get("children", []):
        out += subtree(g, c)
    return out


def unexplode(g):
    """Put a model that already has an explode back together, in place: drop the "explode" clip and take
    out the "explode:<name>" holder nodes, so the explode scripts can be re-run on a site model."""
    g["animations"] = [a for a in g.get("animations", []) if a.get("name") != "explode"]
    if not g["animations"]:
        del g["animations"]
    holder = lambda i: g["nodes"][i].get("name", "").startswith("explode:")
    if not any(holder(i) for i in range(len(g["nodes"]))):
        return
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


def world_bbox(g, binc, n, par=None):
    """bbox (min,max) of all meshes under node n, in world coords (uses accessor min/max corners)."""
    par = par if par is not None else parents(g)
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    for k in subtree(g, n):
        nd = g["nodes"][k]
        if "mesh" not in nd:
            continue
        M = world(g, k, par)
        for pr in g["meshes"][nd["mesh"]]["primitives"]:
            a = g["accessors"][pr["attributes"]["POSITION"]]
            mn, mx = np.array(a["min"], float), np.array(a["max"], float)
            if a.get("normalized"):  # KHR_mesh_quantization: normalized ints
                d = {5122: 32767.0, 5120: 127.0, 5123: 65535.0, 5121: 255.0}[a["componentType"]]
                mn, mx = np.maximum(mn / d, -1), np.maximum(mx / d, -1)
            corners = np.array([[x, y, z, 1] for x in (mn[0], mx[0]) for y in (mn[1], mx[1]) for z in (mn[2], mx[2])])
            w = (M @ corners.T).T[:, :3]
            lo, hi = np.minimum(lo, w.min(0)), np.maximum(hi, w.max(0))
    return lo, hi
