"""Split a part that the CAD export joined into one mesh (a Fusion "COMPOUND") into its solids, so each
can be exploded on its own.

    python split_solids.py IN.glb OUT.glb PATH_REGEX NAME[,NAME...] [--min-tris N] [--list]

PATH_REGEX picks the mesh node by its path of names from the root ("A:1/B:1/COMPOUND/COMPOUND").
Triangles that share an edge belong to the same solid. Where solids touch, more triangles share an
edge; there each triangle goes with the next face met turning around the edge into its own inside. Any
pieces still open are then rejoined wherever that closes their open edges. Anything left under --min-tris triangles (default 20) goes to the nearest solid. The solids are sorted largest first (then by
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

# join triangles into solids. Across an edge that two triangles share, they belong together. Where solids
# touch, more triangles share an edge; there each one belongs with the next face met turning around the
# edge from it into its own inside (normals point out, and solids don't overlap).
ntri = len(t)
P = q.astype(float)
nrm = np.cross(P[idx[:, 1]] - P[idx[:, 0]], P[idx[:, 2]] - P[idx[:, 0]])
e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
key = e[:, 0] * (int(t.max()) + 1) + e[:, 1]
tri = np.tile(np.arange(ntri), 3)
corner = np.repeat(np.arange(3), ntri)  # the edge starts at this corner of the triangle
order = np.argsort(key, kind="stable")
key, tri, corner = key[order], tri[order], corner[order]
parent = np.arange(ntri)


def find(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


def union(a_, c_):
    a_, c_ = find(a_), find(c_)
    if a_ != c_:
        parent[a_] = c_


starts = np.flatnonzero(np.r_[True, key[1:] != key[:-1]])
ends = np.r_[starts[1:], len(key)]
for s_, e2 in zip(starts, ends):
    if e2 - s_ == 2:
        union(tri[s_], tri[s_ + 1])
    elif e2 - s_ > 2:
        ts, cs = tri[s_:e2], corner[s_:e2]
        A = idx[ts, cs]                      # each triangle's edge runs A -> B in its own winding
        B = idx[ts, (cs + 1) % 3]
        C = idx[ts, (cs + 2) % 3]
        a0 = idx[ts[0], cs[0]]
        d = P[idx[ts[0], (cs[0] + 1) % 3]] - P[a0]
        d /= np.linalg.norm(d) or 1
        wing = P[C] - P[a0]
        wing -= np.outer(wing @ d, d)
        wl = np.linalg.norm(wing, axis=1)
        ok = wl > 1e-12
        ref = wing[np.argmax(ok)] / wl[np.argmax(ok)]
        ang = np.arctan2(wing @ np.cross(d, ref), wing @ ref) % (2 * np.pi)
        fwd = t[ts, cs] == t[ts[0], cs[0]]   # same direction along the edge as the first triangle
        for i in range(len(ts)):
            if not ok[i]:
                continue
            # turning from this face into its inside: the inside is -normal
            sense = 1.0 if (-nrm[ts[i]]) @ np.cross(d, wing[i]) > 0 else -1.0
            best, bestd = None, 9.0
            for j in range(len(ts)):
                if j == i or not ok[j] or fwd[j] == fwd[i]:
                    continue
                dd = ((ang[j] - ang[i]) * sense) % (2 * np.pi)
                if 0 < dd < bestd:
                    best, bestd = j, dd
            if best is not None:
                union(ts[i], ts[best])
lab = np.array([find(i) for i in range(ntri)])

# Joining only across two-triangle edges also cuts a solid into pieces wherever its own edges lie on
# another solid's (a pin's rim on the hole it sits in). Put the pieces back: two pieces that share an
# edge each has open (used once in it) belong together, as merging them closes it. Merge the pair that
# closes the most edges, and repeat until no merge closes any.
groups = {r: set(np.flatnonzero(lab == r).tolist()) for r in set(lab)}
tri_edges = [set() for _ in range(ntri)]
for s_, e2 in zip(starts, ends):
    for j in range(s_, e2):
        tri_edges[tri[j]].add(int(key[s_]))


def open_edges(ts):
    cnt = {}
    for t_ in ts:
        for e_ in tri_edges[t_]:
            cnt[e_] = cnt.get(e_, 0) + 1
    return {e_ for e_, c in cnt.items() if c == 1}


opens = {r: open_edges(ts) for r, ts in groups.items()}
while True:
    holders = {}
    for r, es in opens.items():
        for e_ in es:
            holders.setdefault(e_, []).append(r)
    pairs = {}
    for e_, rs in holders.items():
        if len(rs) == 2:
            pk = tuple(sorted(rs))
            pairs[pk] = pairs.get(pk, 0) + 1
    if not pairs:
        break
    a, c = max(pairs, key=pairs.get)
    groups[a] |= groups.pop(c)
    opens.pop(c)
    opens[a] = open_edges(groups[a])
for r, ts in groups.items():
    lab[list(ts)] = r
left = sum(len(es) for es in opens.values())
if left:
    print(f"note: {left} edges still open after rejoining the pieces")
# anything still too small to be a solid goes to the nearest real one
big = [r for r, ts in groups.items() if len(ts) >= MIN]
for r, ts in groups.items():
    if len(ts) < MIN:
        ts = np.array(sorted(ts))
        pts = q[idx[ts].ravel()]
        best = min(big, key=lambda B: np.min(np.linalg.norm(q[np.unique(idx[np.flatnonzero(lab == B)])][:, None] - pts[None], axis=2)))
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
