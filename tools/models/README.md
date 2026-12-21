# 3D model scripts

Scripts that turn a CAD export into the `.glb` files in `assets/models/`, and give a model the
animation behind the viewer's Explode button. Unlike `tools/build.py`, these need numpy
(`pip install numpy`). Run them from anywhere; they find `glblib.py` next to themselves.

## From CAD to the site

1. **Export.** Export the assembly as STEP from Fusion or Inventor, then convert it to GLB with
   `cad step export` (the text-to-cad tools).
2. **Trim, recolour and compress:** `process_glb.py RAW.glb OUT.glb [options]`. It drops fasteners
   by name, recolours parts, and compresses positions and normals (`KHR_mesh_quantization`), which
   roughly halves the file. Keep the result under about 5 MB.
   - `--keep-colours` keeps the CAD colours (the manipulandum rules are the default).
   - `--colour "REGEX=#rrggbb"` gives matching parts a colour (repeatable, first match wins).
   - `--glass REGEX` draws parts as clear acrylic, and `--metal REGEX` as aluminium.
   - `--drop REGEX` leaves out more parts.
   - `--y-up` is for an Inventor export, which is already Y-up.
   - `--float` writes plain floats instead of compressed meshes.

   The exact flags used for the three current models weren't recorded. `NOTES-TO-SELF.md` says
   what was dropped and recoloured for each one.
3. **Split joined parts** (if needed): a Fusion "COMPOUND" can come out as one mesh holding several
   solids. `split_solids.py IN.glb OUT.glb PATH_REGEX NAME,NAME,...` splits one into its solids, so
   each can be exploded. Add `--list` to see the solids first, and check each comes out whole. The
   fuel transporter's intake is split this way; the command is at the top of its rules file.
4. **Explode** (optional): give the model an animation named `explode`, as below. `build.py` sees
   it and adds the button by itself. Nothing goes in the Markdown.

## Adding an Explode button to a model

```
python tools/models/parts.py assets/models/NAME.glb 2
python tools/models/explode_rules.py IN.glb OUT.glb tools/models/rules/NAME.py
```

1. Run `parts.py` to list the part tree, with each part's centre and size in mm. These are in the
   glTF world frame, which is **Y up**.
2. Write a rules file, `rules/NAME.py`. Copy one of the existing ones: it is a list of
   `(regex on the part's name, (x, y, z) offset in mm)`. A part that matches moves by its offset.
   Rules nest: an assembly can move, and a part inside it can move further.
   - Anchor the regexes (`^Shaft:\d$`), or `Shaft` will also catch `Shaft_Key`.
   - Two parts with the same name in different assemblies: put a `/` in the regex and it is matched
     against the part's path instead (`Turbo Straight v10:1/SG90 .*:1$`).
   - The script warns about any rule that matches nothing.
3. Run `explode_rules.py` on the **finished** site model (after steps 2 and 3 above). A model that already
   has an explode is put back together first, so you can re-run it on the site's copy after changing
   the rules. It writes the clip
   (0 s assembled, 1.5 s exploded) and stores the exploded framing in the clip's `extras`. The
   page uses that framing to point and back off the camera.
4. Preview the exploded pose: add `--bake` to write the exploded pose itself, run `dequant.py` on
   the result (the snapshot tool can't read compressed meshes), then run
   `cad glb snapshot OUT.glb shot.png --camera iso --preview`.
5. Check it on the page with `python tools/build.py --serve`. Press Explode, and make sure nothing
   is cut off at the viewer's edges. The page backs the camera off to 80 % of the size ratio. A
   steep starting angle makes the nearest parts look bigger, so if they clip, set `FIT = 95` (or
   so) in the rules file, which the page then uses instead of 80.

Lessons from the first three models:

- A part made of one body (the fuel transporter's chassis and intake tube) can only move as a
  whole.
- See-through acrylic panels barely show when they move.
- Move parts along the axis they would come off: a shaft's parts along the shaft, wheels along
  the axle.
- Move each part far enough to clear what's around it. A flywheel that stops level with a frame
  bar looks like it's sitting on the bar.
- Take it apart the way you would by hand: pick the base that stays (the frame, the chassis), and
  move every other part off the thing it is fixed to, along the direction it would come off. A part
  that doesn't move reads as stuck; a part moved in a direction it couldn't go reads as wrong.
- Find an axis from the geometry instead of guessing it: the long direction of a shaft's vertices
  (an SVD of them) gives the direction a motor or impeller slides off.
- Check from all sides, not only the starting view: a 6-angle sheet of `--bake` snapshots shows
  parts that drift off in directions you can't see from the front.

## Files

| File | What it does |
|---|---|
| `glblib.py` | Reads and writes GLB files; node world matrices and bounding boxes |
| `process_glb.py` | CAD export to site model: trim, recolour, compress |
| `explode_rules.py` | Adds an `explode` clip from a rules file (any model) |
| `split_solids.py` | Splits a part exported as one mesh into its solids |
| `rules/*.py` | The offsets used for `ball-launcher.glb` and `fuel-transporter.glb` |
| `explode_device.py` | The manipulandum only. `--stage prep` grafts the piston heads and O-rings from `New Single Digit Machined` onto the raw export. `--stage explode --anim` adds its clip, from offsets written into the script |
| `parts.py` | Lists a model's parts with their positions and sizes |
| `dequant.py` | Turns a compressed GLB back into plain floats, for the snapshot tool |

`hfm.glb` was made with `explode_device.py --stage prep`, then `process_glb.py`, then
`split_solids.py` (the enclosure's lid off its body; the command is at the top of `explode_device.py`),
then `explode_device.py --stage explode --anim`. That last step can be re-run on the site's copy. It also
stores a pivot, the centre of the finger units' tubes, in the clip's framing: `build.py` points both
viewers there (`camera-target`), so the model turns around the tubes rather than the middle of its box.

The ball launcher was made by running `explode_rules.py`
on the model that was already on the site; the fuel transporter by `split_solids.py` (the intake),
then `explode_rules.py`.
