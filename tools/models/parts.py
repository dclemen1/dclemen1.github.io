"""List a GLB's parts (children of the root, optionally one level deeper) with world box in mm."""
import sys, re
sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
import numpy as np, glblib as L
g, b = L.read(sys.argv[1]); depth = int(sys.argv[2]) if len(sys.argv) > 2 else 1
par = L.parents(g); root = g["scenes"][0]["nodes"][0]
lo, hi = L.world_bbox(g, b, root, par)
print("ROOT", g["nodes"][root].get("name"), "rot", g["nodes"][root].get("rotation"), "box mm", np.round(lo*1000), np.round(hi*1000))
def show(n, d):
    nd = g["nodes"][n]
    if "mesh" in nd and not nd.get("children"): return
    lo, hi = L.world_bbox(g, b, n, par)
    if not np.isfinite(lo).all(): return
    c, s = (lo+hi)/2*1000, (hi-lo)*1000
    print("  "*d + f"[{n}] {ascii(nd.get('name','').split('/')[-1])[1:-1][:60]:60s} c={np.round(c).astype(int)} size={np.round(s).astype(int)}")
    if d < depth:
        for k in nd.get("children", []): show(k, d+1)
for k in g["nodes"][root].get("children", []): show(k, 1)
