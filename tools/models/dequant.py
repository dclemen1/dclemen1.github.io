"""Copy of a KHR_mesh_quantization GLB with float positions/normals, for the snapshot tool. Node transforms unchanged."""
import sys, numpy as np
sys.path.insert(0, __file__.replace("\\", "/").rsplit("/", 1)[0])
import glblib as L
g, b = L.read(sys.argv[1])
done = {}
for m in g["meshes"]:
    for pr in m["primitives"]:
        for key in ("POSITION", "NORMAL"):
            i = pr["attributes"][key]
            if i in done: pr["attributes"][key] = done[i]; continue
            a = g["accessors"][i]
            if a["componentType"] == 5126: continue
            d = {5122: 32767.0, 5120: 127.0}[a["componentType"]]
            v = np.maximum(L.positions(g, b, i) / d, -1).astype(np.float32)
            while len(b) % 4: b += b"\0"
            off = len(b); b += v.tobytes()
            g["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": v.nbytes, "target": 34962})
            na = {"bufferView": len(g["bufferViews"]) - 1, "componentType": 5126, "count": len(v), "type": "VEC3"}
            if key == "POSITION": na["min"], na["max"] = v.min(0).tolist(), v.max(0).tolist()
            g["accessors"].append(na); done[i] = len(g["accessors"]) - 1; pr["attributes"][key] = done[i]
for k in ("extensionsUsed", "extensionsRequired"): g.pop(k, None)
L.write(sys.argv[2], g, b)
