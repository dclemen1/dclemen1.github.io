"""Split a part that the CAD export joined into one mesh (a Fusion "COMPOUND") into its solids, so each
can be exploded on its own.

    python split_solids.py IN.glb OUT.glb PATH_REGEX NAME[,NAME...] [--min-tris N] [--list]

PATH_REGEX picks the mesh node by its path of names from the root ("A:1/B:1/COMPOUND/COMPOUND").
Triangles are joined only across edges that exactly two triangles share: where two solids touch, four
triangles share an edge, so the solids come apart there. Pieces under --min-tris triangles (default 20;
slivers left at the seams) go to the nearest real solid. The solids are sorted largest first (then by
position) and named from the list: one name for each, or the last name repeats ("tube,shroud,pin").
Each becomes a child node "<NAME>" of the old mesh node, sharing its vertices. --list prints the solids
and writes nothing. A node already split (no mesh) is left alone, so this can be re-run.
"""
import re, sys
import numpy as np
sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
import glblib as L

src, dst, path_rx, names = sys.argv[1:5]
names = names.split(",")
MIN = int(sys.argv[sys.argv.index("--min-tris") + 1]) if "--min-tris" in sys.argv else 20
LIST = "--list" in sys.argv

g, b = L.read(src)
nodes = g["nodes"]
par = L.parents(g)


def paths():
    out = {}
    def walk(n, p):
        p = p + "/" + nodes[n].get("name", "") if p else nodes[n].get("name", "")
        out[n] = p
        for c in nodes[n].get("children", []):
            walk(c, p)
    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(r, "")
    return out


hits = [n for n, p in paths().items() if re.search(path_rx, p) and "mesh" in nodes[n]]
if not hits:
    print("nothing to split (no mesh node matches, or it is already split)")
    if not LIST:
        L.write(dst, g, b)
    sys.exit(0)
assert len(hits) == 1, f"{len(hits)} mesh nodes match: make the regex narrower"
n = hits[0]
mesh = g["meshes"][nodes[n]["mesh"]]
assert len(mesh["primitives"]) == 1, "one primitive expected"
pr = mesh["primitives"][0]

ia = g["accessors"][pr["indices"]]
bv = g["bufferViews"][ia["bufferView"]]
dt = np.uint16 if ia["componentType"] == 5123 else np.uint32
idx = np.frombuffer(bytes(b), dt, ia["count"], bv.get("byteOffset", 0) + ia.get("byteOffset", 0)).reshape(-1, 3)
pa = g["accessors"][pr["attributes"]["POSITION"]]
q = L.positions(g, b, pr["attributes"]["POSITION"])
if pa.get("normalized"):
    q = np.maximum(q / {5122: 32767.0, 5120: 127.0}[pa["componentType"]], -1)
_, weld = np.unique(np.round(q, 6), axis=0, return_inverse=True)
t = weld.ravel()[idx]

# join triangles across edges that exactly two of them share
ntri = len(t)
e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
key = e[:, 0] * (int(t.max()) + 1) + e[:, 1]
tri = np.tile(np.arange(ntri), 3)
order = np.argsort(key, kind="stable")
key, tri = key[order], tri[order]
parent = np.arange(ntri)


def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


starts = np.flatnonzero(np.r_[True, key[1:] != key[:-1]])
ends = np.r_[starts[1:], len(key)]
for s, e2 in zip(starts, ends):
    if e2 - s == 2:
        a, c = find(tri[s]), find(tri[s + 1])
        if a != c:
            parent[a] = c
lab = np.array([find(i) for i in range(ntri)])

# slivers go to the nearest real solid
groups = {r: np.flatnonzero(lab == r) for r in set(lab)}
big = [r for r, ts in groups.items() if len(ts) >= MIN]
for r, ts in groups.items():
    if len(ts) < MIN:
        pts = q[idx[ts].ravel()]
        best = min(big, key=lambda B: np.min(np.linalg.norm(q[np.unique(idx[groups[B]])][:, None] - pts[None], axis=2)))
        lab[ts] = best
M = L.world(g, n, par)
solids = []
for r in big:
    ts = np.flatnonzero(lab == r)
    w = q[np.unique(idx[ts])] @ M[:3, :3].T + M[:3, 3]
    lo, hi = w.min(0), w.max(0)
    solids.append((ts, (lo + hi) / 2, hi - lo))
solids.sort(key=lambda s: (-len(s[0]), *np.round(s[1], 4)))
for k, (ts, c, size) in enumerate(solids):
    nm = names[min(k, len(names) - 1)]
    print(f"{nm:12s} tris={len(ts):5d} centre={np.round(c * 1000).astype(int)} mm size={np.round(size * 1000).astype(int)} mm")
if LIST:
    sys.exit(0)

kids = []
for k, (ts, c, size) in enumerate(solids):
    sub = np.ascontiguousarray(idx[ts]).astype(dt).tobytes()
    while len(b) % 4:
        b += b"\0"
    off = len(b)
    b += sub
    g["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(sub), "target": 34963})
    g["accessors"].append({"bufferView": len(g["bufferViews"]) - 1, "componentType": ia["componentType"],
                           "count": len(ts) * 3, "type": "SCALAR"})
    g["meshes"].append({"primitives": [dict(pr, indices=len(g["accessors"]) - 1)]})
    nodes.append({"name": names[min(k, len(names) - 1)], "mesh": len(g["meshes"]) - 1})
    kids.append(len(nodes) - 1)
del nodes[n]["mesh"]
nodes[n]["children"] = nodes[n].get("children", []) + kids
L.write(dst, g, b)
print("wrote", dst)
