"""Trim, recolour and compact the HFM GLB exported by `cad step export`.

    python process_glb.py raw.glb out.glb

Drops: the PCB inside the enclosure, McMaster fasteners and heat-set inserts, O-rings.
Recolours parts by name so they can be told apart (most printed parts are near-black in
the Fusion model). Writes a compact GLB holding only what is kept, with positions and
normals quantized (KHR_mesh_quantization) to roughly halve the size.
"""
import json, re, struct, sys
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
FLOAT = "--float" in sys.argv
MACHINED = "--machined" in sys.argv
ONLY = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None  # debug: keep only matching parts
def opt(flag):
    return sys.argv[sys.argv.index(flag) + 1] if flag in sys.argv else None
KEEP_COLOURS = "--keep-colours" in sys.argv  # other models: keep their CAD colours, apply only the rules below
GLASS = opt("--glass")  # regex: parts drawn as clear acrylic
METAL = opt("--metal")  # regex: parts drawn as aluminium
Y_UP = "--y-up" in sys.argv
# --colour "REGEX=#rrggbb" (repeatable, first match wins): parts whose path (assembly/…/part) matches get
# that sRGB colour as a matte plastic
COLOURS = [sys.argv[i + 1].rsplit("=", 1) for i, a in enumerate(sys.argv) if a == "--colour"]
def srgb_to_linear(hexs):
    c = [int(hexs.lstrip("#")[k:k + 2], 16) / 255 for k in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
EXTRA_DROP = opt("--drop")  # regex: more parts to leave out  # the design for machining: show the ...MACHINE parts as metal
b = open(src, "rb").read()
jl = struct.unpack("<I", b[12:16])[0]
g = json.loads(b[20:20 + jl])
bin_off = 20 + jl + 8
BIN = b[bin_off:]

DROP = [r"^\d{5}A\d{3}_"] + ([] if "--keep-orings" in sys.argv else [r"(?i)orings"])  # the PCB (PCBV2) is kept: it shows through the open top

# name -> material (baseColor linear RGB, metallic, roughness)
MATS = {
    "pex":       ([0.85, 0.85, 0.82], 0.0, 0.45),
    "piston":    ([0.42, 0.43, 0.45], 0.0, 0.55),
    "aluminium": ([0.80, 0.81, 0.83], 1.0, 0.32),
    "acrylic":   ([0.85, 0.90, 0.95], 0.0, 0.08),
    "manifold":  ([0.10, 0.22, 0.42], 0.0, 0.55),
    "valve":     ([0.90, 0.42, 0.06], 0.0, 0.5),
    "printed":   ([0.07, 0.07, 0.075], 0.0, 0.55),
    "plate":     ([0.45, 0.46, 0.48], 0.6, 0.45),
}


def role(name: str, color):
    leaf = name.split("/")[-1]
    for rx, hexs in COLOURS:
        if re.search(rx, name):
            MATS.setdefault("c" + hexs, (srgb_to_linear(hexs), 0.0, 0.55))
            return "c" + hexs
    if GLASS and re.search(GLASS, leaf):
        return "acrylic"
    if METAL and re.search(METAL, leaf):
        return "aluminium"
    if KEEP_COLOURS:
        return None
    if "PCBV2" in name:  # circuit board: keep its own colours
        return None
    if re.match(r"(Valve Cylinder|Cylinder|Short Cylinders):", leaf):
        return "pex"
    if leaf.startswith("PistonHead"):  # machined aluminium in the build too (Derek, 2026-12-17)
        return "aluminium"
    if "MACHINE" in leaf:
        return "aluminium" if MACHINED else "piston"
    if re.match(r"Manifold:", leaf):
        return "manifold"
    if re.match(r"(Small Spin Valve|ValveStop|New Single Digit_ValveStop):", leaf):
        return "valve"
    if re.match(r"(Enclosure Bracket|Adjustment Plate):", leaf):
        return "plate"
    if re.match(r"Cylinder Bracket Assembl", leaf):
        return "printed"
    if color is not None and max(color[:3]) < 0.03:
        return "printed"
    return None


nodes = g["nodes"]
keep_nodes: dict[int, dict] = {}
new_meshes: list[dict] = []
mesh_key: dict[tuple, int] = {}
materials: list[dict] = []
mat_index: dict[str, int] = {}
used_acc: dict[int, int] = {}
accessors: list[dict] = []
views: list[dict] = []
chunks: list[bytes] = []
offset = 0
dropped = []
tri_total = 0


def add_view(data: bytes, target=None) -> int:
    global offset
    pad = (-offset) % 4
    if pad:
        chunks.append(b"\0" * pad)
        offset += pad
    v = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
    if target:
        v["target"] = target
    views.append(v)
    chunks.append(data)
    offset += len(data)
    return len(views) - 1


def raw_acc(i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    assert "byteStride" not in v or v["byteStride"] in (0, 12), v
    n = {"SCALAR": 1, "VEC3": 3}[a["type"]]
    dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a["componentType"]]
    start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    arr = np.frombuffer(BIN, dtype=dt, count=a["count"] * n, offset=start)
    return arr.reshape(-1, n) if n > 1 else arr


def material_for(role_name, orig_idx):
    if role_name is None:
        key = f"orig{orig_idx}"
        if key not in mat_index:
            m = dict(g["materials"][orig_idx]) if orig_idx is not None else {"name": "default"}
            m.pop("extensions", None)
            materials.append(m)
            mat_index[key] = len(materials) - 1
        return mat_index[key]
    if role_name not in mat_index:
        c, met, rough = MATS[role_name]
        alpha = 0.10 if role_name == "acrylic" else 1.0
        m = {"name": role_name, "pbrMetallicRoughness": {
            "baseColorFactor": c + [alpha], "metallicFactor": met, "roughnessFactor": rough}}
        if alpha < 1:
            m["alphaMode"] = "BLEND"  # panels are solid sheets: both faces exist, so no doubleSided
        materials.append(m)
        mat_index[role_name] = len(materials) - 1
    return mat_index[role_name]


def quantize_prim(pr):
    """Positions -> int16 normalized in the primitive's bounding box; normals -> int8."""
    global tri_total
    pos = raw_acc(pr["attributes"]["POSITION"]).astype(np.float64)
    nor = raw_acc(pr["attributes"]["NORMAL"]).astype(np.float64)
    idx = raw_acc(pr["indices"])
    tri_total += len(idx) // 3
    if FLOAT:  # plain float copy, for tools that cannot read quantized meshes
        pv = add_view(pos.astype(np.float32).tobytes(), 34962)
        nv = add_view(nor.astype(np.float32).tobytes(), 34962)
        accessors.append({"bufferView": pv, "componentType": 5126, "count": len(pos), "type": "VEC3",
                          "min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
        accessors.append({"bufferView": nv, "componentType": 5126, "count": len(nor), "type": "VEC3"})
        iv = add_view(idx.tobytes(), 34963)
        accessors.append({"bufferView": iv, "componentType": 5123 if idx.dtype == np.uint16 else 5125,
                          "count": len(idx), "type": "SCALAR"})
        n = len(accessors)
        return {"attributes": {"POSITION": n - 3, "NORMAL": n - 2}, "indices": n - 1}, np.zeros(3), 1.0
    lo, hi = pos.min(0), pos.max(0)
    centre = (lo + hi) / 2
    half = np.maximum((hi - lo) / 2, 1e-9)
    s = float(half.max())  # one scale for all axes keeps the node transform uniform
    q = np.round((pos - centre) / s * 32767).astype(np.int16)
    qp = np.zeros((len(q), 4), np.int16)  # pad to 8 bytes per vertex (4-byte alignment)
    qp[:, :3] = q
    nn = nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-12)
    qn = np.zeros((len(nn), 4), np.int8)
    qn[:, :3] = np.round(nn * 127).astype(np.int8)
    pv = add_view(qp.tobytes(), 34962)
    views[pv]["byteStride"] = 8
    nv = add_view(qn.tobytes(), 34962)
    views[nv]["byteStride"] = 4
    accessors.append({"bufferView": pv, "componentType": 5122, "normalized": True, "count": len(q),
                      "type": "VEC3", "min": q.min(0).tolist(), "max": q.max(0).tolist()})
    pa = len(accessors) - 1
    accessors.append({"bufferView": nv, "componentType": 5120, "normalized": True, "count": len(qn),
                      "type": "VEC3"})
    na = len(accessors) - 1
    ib = idx.astype(np.uint16 if len(q) < 65536 else np.uint32)
    iv = add_view(ib.tobytes(), 34963)
    accessors.append({"bufferView": iv, "componentType": 5123 if ib.dtype == np.uint16 else 5125,
                      "count": len(ib), "type": "SCALAR"})
    ia = len(accessors) - 1
    return {"attributes": {"POSITION": pa, "NORMAL": na}, "indices": ia}, centre, s


# ---- string fix: in TopLevel_DEMOCONFIG each finger's string is not attached to its finger piece
# (the finger pieces moved with the pistons, the strings did not). Move each "Finger String" so it
# sits on its finger piece as it does in "New Single Digit Machined": string bbox min = finger piece
# bbox min + STRING_OFFSET (world, metres).
STRING_OFFSET = np.array([-0.0016, -0.0177, 0.0030])


def local_matrix(nd):
    if "matrix" in nd:
        return np.array(nd["matrix"], float).reshape(4, 4).T
    x, y, z, w = nd.get("rotation", [0, 0, 0, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.array(nd.get("scale", [1, 1, 1]))
    M[:3, 3] = nd.get("translation", [0, 0, 0])
    return M


WORLD = {}
UNIT = {}


def world_pass(n, M, unit):
    nd = nodes[n]
    W = M @ local_matrix(nd)
    WORLD[n] = W
    leaf = nd.get("name", "").split("/")[-1]
    if re.match(r"New Single Digit:\d", leaf):
        unit = n
    UNIT[n] = unit
    for c in nd.get("children", []):
        world_pass(c, W, unit)


for r in g["scenes"][g.get("scene", 0)]["nodes"]:
    world_pass(r, np.eye(4), None)


def world_bbox_min(n):
    """Lowest corner of the meshes under node n, in world space."""
    lo = []
    stack = [n]
    while stack:
        k = stack.pop()
        nd = nodes[k]
        if "mesh" in nd:
            for pr in g["meshes"][nd["mesh"]]["primitives"]:
                P = raw_acc(pr["attributes"]["POSITION"]).astype(float)
                Q = (WORLD[k][:3, :3] @ P.T).T + WORLD[k][:3, 3]
                lo.append(Q.min(0))
        stack += nd.get("children", [])
    return np.min(lo, axis=0)


FIXED = {}  # node index -> corrected local matrix
for n, nd in enumerate(nodes):
    leaf = nd.get("name", "").split("/")[-1]
    if leaf.startswith("Finger String") and UNIT.get(n) is not None:
        fp = [k for k in range(len(nodes)) if UNIT.get(k) == UNIT[n]
              and nodes[k].get("name", "").split("/")[-1].startswith("Finger piece")]
        if not fp:
            continue
        d = world_bbox_min(fp[0]) + STRING_OFFSET - world_bbox_min(n)
        W2 = WORLD[n].copy()
        W2[:3, 3] += d
        parent_W = WORLD[n] @ np.linalg.inv(local_matrix(nd))
        FIXED[n] = np.linalg.inv(parent_W) @ W2
        print(f"moved {nodes[UNIT[n]]['name'].split('/')[-1]} string by {np.round(d * 1000, 1)} mm")


def walk(n) -> int | None:
    nd = nodes[n]
    name = nd.get("name", "")
    leaf = name.split("/")[-1]
    if any(re.search(p, leaf) for p in DROP) or (EXTRA_DROP and re.search(EXTRA_DROP, leaf)):
        dropped.append(leaf)
        return None
    out = {k: v for k, v in nd.items() if k in ("name", "matrix", "translation", "rotation", "scale")}
    if n in FIXED:
        out = {"matrix": FIXED[n].T.ravel().tolist()}
    out["name"] = leaf
    if Y_UP and nd is nodes[g["scenes"][g.get("scene", 0)]["nodes"][0]]:
        out.pop("rotation", None)  # the CAD file is already Y-up (Inventor): undo the Z-up turn
    kids = []
    if "mesh" in nd and (ONLY is None or re.search(ONLY, name)):
        # one child node per primitive, carrying the dequantization transform
        for pr in g["meshes"][nd["mesh"]]["primitives"]:
            col = None
            if "material" in pr:
                col = g["materials"][pr["material"]].get("pbrMetallicRoughness", {}).get("baseColorFactor")
            r = role(name, col)
            if "--names" in sys.argv: print("NAME", ascii(name), col and [round(x, 2) for x in col[:3]], r)
            mi = material_for(r, pr.get("material"))
            key = (nd["mesh"], id(pr), mi)
            if key not in mesh_key:
                prim, centre, s = quantize_prim(pr)
                prim["material"] = mi
                new_meshes.append({"primitives": [prim]})
                mesh_key[key] = (len(new_meshes) - 1, centre, s, mi)
            m_i, centre, s, mi0 = mesh_key[key]
            if mi0 != mi:  # same geometry, different role: clone the mesh with another material
                new_meshes.append({"primitives": [dict(new_meshes[m_i]["primitives"][0], material=mi)]})
                m_i = len(new_meshes) - 1
            kids.append({"name": leaf, "mesh": m_i, "translation": centre.tolist(),
                         "scale": [s / 1.0] * 3})
    child_ids = []
    for c in nd.get("children", []):
        k = walk(c)
        if k is not None:
            child_ids.append(k)
    my = len(out_nodes)
    out_nodes.append(out)
    ids = child_ids
    for k in kids:
        out_nodes.append(k)
        ids.append(len(out_nodes) - 1)
    if ids:
        out["children"] = ids
    elif "mesh" not in nd and not ids:
        pass
    return my


out_nodes: list[dict] = []
roots = [walk(r) for r in g["scenes"][g.get("scene", 0)]["nodes"]]
roots = [r for r in roots if r is not None]

binary = b"".join(chunks)
binary += b"\0" * ((-len(binary)) % 4)
gl = {
    "asset": {"version": "2.0", "generator": "cad step export + process_glb.py"},
    "scene": 0, "scenes": [{"nodes": roots}],
    "nodes": out_nodes, "meshes": new_meshes, "materials": materials,
    "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(binary)}],
}
if not FLOAT:
    gl["extensionsUsed"] = gl["extensionsRequired"] = ["KHR_mesh_quantization"]
js = json.dumps(gl, separators=(",", ":")).encode()
js += b" " * ((-len(js)) % 4)
total = 12 + 8 + len(js) + 8 + len(binary)
with open(dst, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, total))
    f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
    f.write(struct.pack("<II", len(binary), 0x004E4942) + binary)

from collections import Counter
print("dropped:", sum(Counter(re.sub(r":\d+$", "", d) for d in dropped).values()), "subtrees")
for k, v in Counter(re.sub(r":\d+$", "", d) for d in dropped).most_common():
    print(f"  {v} x {k}")
print("unique triangles kept:", tri_total, " materials:", [m.get("name") for m in materials])
print(f"wrote {dst}: {total / 1e6:.2f} MB")
