"""Build the website's HTML pages from the Markdown files in content/.

    python tools/build.py           build once
    python tools/build.py --serve   build, show the site at http://localhost:8790,
                                    and rebuild every time a content file is saved

Edit the files in content/, never the .html files: they are overwritten.
The Markdown rules (drafts, notes, media placeholders) are in content/HOW-TO-EDIT.md.
Plain Python, nothing to install.
"""

from __future__ import annotations

import html
import json
import os
import re
import struct
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
CONTENT = SITE / "content"
PORT = 8790
NAME = "Derek Clement"
# The public address (README: GitHub Pages). Link previews need full URLs, so change this if the address changes.
SITE_URL = "https://dclemen1.github.io"
SHARE_DEFAULT = "assets/img/share-manipulandum.jpg"   # 1200 x 630 preview picture for pages without a `picture:`
YEAR = "2026"


# ---------------------------------------------------------------- reading

def read_page(path: Path) -> tuple[dict[str, str], list[str]]:
    """Split a content file into its header (key: value lines) and body lines."""
    lines = path.read_text(encoding="utf-8").splitlines()
    meta: dict[str, str] = {}
    if lines and lines[0].strip() == "---":
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
        for line in lines[1:end]:
            if ":" in line and not line.startswith((" ", "\t", "#")):
                key, value = line.split(":", 1)
                meta[key.strip().lower()] = value.strip()
        lines = lines[end + 1:]
    return meta, lines


def is_draft(value: str) -> tuple[bool, str]:
    m = re.match(r"\s*DRAFT:\s*", value)
    return (True, value[m.end():]) if m else (False, value)


# ---------------------------------------------------------------- inline text

class Links:
    """Rewrites links written relative to a content file so they work from its HTML page."""

    def __init__(self, source: Path, output: Path):
        self.source_dir = source.parent
        self.output_dir = output.parent

    def fix(self, url: str) -> str:
        if re.match(r"^([a-z]+:|#|/)", url):
            return url
        path, frag = (url.split("#", 1) + [""])[:2]
        target = (self.source_dir / path).resolve()
        if target.suffix == ".md":
            target = output_for(target)
        return self.rel(target) + ("#" + frag if frag else "")

    def rel(self, target: Path) -> str:
        """A file's address as seen from the HTML page."""
        return os.path.relpath(target, self.output_dir).replace("\\", "/")


# A number and its unit stay on one line: "1-2 %", "0.21 s".
UNIT = re.compile(r"(?<=\d) (?=(?:%|°C|Ω|mN·m|N·m|N|kg|g|lb|mm|cm|m|in|ft|ms|s|Hz|RPM|mAh|A|V|W)(?![\w·]))")


def plain(text: str) -> str:
    """Text escaped for HTML, with a number and its unit kept on one line: a non-breaking space between them,
    and in a range ("1-2 %") a word joiner after the hyphen."""
    text = UNIT.sub("&nbsp;", html.escape(text, quote=False))
    return re.sub(r"(?<=\d)-(?=\d[\d.,]*&nbsp;)", "-&#8288;", text)


def inline(text: str, links: Links) -> str:
    out: list[str] = []
    pos = 0
    pattern = re.compile(
        r"`([^`]+)`"                                  # code
        r"|!\[([^\]]*)\]\(([^)\s]+)\)"                # image
        r"|\[(write|media|media-small):\s*([^\]]*)\]"  # placeholders
        r"|\[([^\]]+)\]\(([^)\s]+)\)"                 # link
        r"|\*\*(.+?)\*\*"                             # bold
        r"|\*(.+?)\*"                                 # italic
        r"|(</?[a-zA-Z][^<>]*>)"                      # raw HTML tag, kept as is
        r"|(&[a-zA-Z#0-9]+;)"                         # entity, kept as is
    )
    for m in pattern.finditer(text):
        out.append(plain(text[pos:m.start()]))
        pos = m.end()
        g = m.groups()
        if g[0] is not None:
            out.append(f"<code>{html.escape(g[0], quote=False)}</code>")
        elif g[1] is not None:
            out.append(f'<img src="{links.fix(g[2])}" alt="{html.escape(g[1])}">')
        elif g[3] is not None:
            cls = "slot" if g[3] == "write" else "media-slot"
            out.append(f'<span class="{cls}">{inline(g[4], links)}</span>')
        elif g[5] is not None:
            out.append(f'<a href="{links.fix(g[6])}">{inline(g[5], links)}</a>')
        elif g[7] is not None:
            out.append(f"<strong>{inline(g[7], links)}</strong>")
        elif g[8] is not None:
            out.append(f"<em>{inline(g[8], links)}</em>")
        else:
            out.append(g[9] or g[10])
    out.append(plain(text[pos:]))
    return "".join(out)


# ---------------------------------------------------------------- blocks

BOX = {"draft": "draft", "note": "todo"}
FIGURE = r"!\[([^\]]*)\]\(([^)\s]+)\)"


def image_size(path: Path) -> tuple[int, int] | None:
    """Width and height of a PNG, JPEG or WebP file, read from its header; None if it can't be read."""
    try:
        with open(path, "rb") as f:
            head = f.read(32)
            if head[:8] == b"\x89PNG\r\n\x1a\n":
                return struct.unpack(">II", head[16:24])
            if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                kind = head[12:16]
                if kind == b"VP8X":
                    return (int.from_bytes(head[24:27], "little") + 1, int.from_bytes(head[27:30], "little") + 1)
                if kind == b"VP8 ":
                    w, h = struct.unpack("<HH", head[26:30])
                    return (w & 0x3FFF, h & 0x3FFF)
                if kind == b"VP8L":
                    b = int.from_bytes(head[21:25], "little")
                    return ((b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1)
                return None
            if head[:2] == b"\xff\xd8":   # JPEG: walk the segments to the frame header (SOFn)
                f.seek(2)
                while True:
                    marker = f.read(2)
                    if len(marker) < 2 or marker[0] != 0xFF:
                        return None
                    if marker[1] in (0xD8, 0x01) or 0xD0 <= marker[1] <= 0xD7:
                        continue
                    (length,) = struct.unpack(">H", f.read(2))
                    if 0xC0 <= marker[1] <= 0xCF and marker[1] not in (0xC4, 0xC8, 0xCC):
                        h, w = struct.unpack(">xHH", f.read(5))
                        return (w, h)
                    f.seek(length - 2, 1)
    except (OSError, struct.error):
        return None
    return None


def size_attrs(path: Path) -> str:
    """width and height attributes, so the page keeps the picture's space while it loads."""
    size = image_size(path)
    return f' width="{size[0]}" height="{size[1]}"' if size else ""


def poster_beside(path: Path, suffix: str = "-poster") -> Path | None:
    """The still picture kept beside a video or model, named like it with "-poster" (or suffix) added."""
    for ext in (".webp", ".jpg", ".png"):
        p = path.with_name(path.stem + suffix + ext)
        if p.exists():
            return p
    return None


def figure_html(m: re.Match, links: Links) -> str:
    """One picture or video line as a <figure>, its alt text doubling as the caption."""
    src = links.fix(m.group(2))
    alt = html.escape(m.group(1))
    cap = f"<figcaption>{plain(m.group(1))}</figcaption>" if alt else ""
    if src.lower().endswith((".mp4", ".webm")):
        # a picture beside the video named <name>-poster.webp, .jpg or .png shows until it plays; the video
        # itself is then fetched only when the visitor presses play
        still = poster_beside((links.source_dir / m.group(2)).resolve())
        load = f'preload="none" poster="{links.rel(still)}"{size_attrs(still)}' if still else 'preload="metadata"'
        return f'<figure><video src="{src}" controls muted loop playsinline {load}></video>{cap}</figure>'
    dims = size_attrs((links.source_dir / m.group(2)).resolve())
    return f'<figure><img src="{src}" alt="{alt}"{dims} loading="lazy">{cap}</figure>'


# 3D model viewer: a line "[model: path/to/part.glb | Caption]", or "[model: … | Caption | view: -135deg 70deg]"
# to set the starting camera angle (around, then down from the top). It shows Google's <model-viewer>
# (loaded from a CDN, only on pages that use it). A picture beside the model named
# <name>-poster.webp, .jpg or .png shows while the model loads. A model with an animation named "explode"
# (its parts moving apart) gets an Explode button over the viewer: nothing to write in the Markdown.
MODEL = r"\[model:\s*([^|\]\s]+)\s*(?:\|\s*([^|\]]*?))?\s*(?:\|\s*view:\s*([^|\]]*?))?\s*\]"
MODEL_VIEWER = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js"
# Subresource Integrity hash of that exact file: the browser refuses to run it if the CDN copy ever
# changes. Changing the version above means recomputing this, e.g.
#   curl -s <url> | openssl dgst -sha384 -binary | openssl base64 -A
MODEL_VIEWER_SRI = "sha384-sr9b4Ux0WhAUGclJ0ym0FSY2zSOMmNSn0bP/SA0e6bNCrpn/5W3QL8mm+LdlQMKw"


def pivot_attr(framing: dict | None) -> str:
    """camera-target for a model that sets its own pivot (see explode_framing): the viewer turns it there."""
    if not framing or not framing.get("p"):
        return ""
    return ' camera-target="' + " ".join(f"{v:g}m" for v in framing["p"]) + '"'


def model_html(m: re.Match, links: Links) -> str:
    src = links.fix(m.group(1))
    caption = m.group(2) or ""
    alt = html.escape(strip_tags(caption) or "3D model")
    model_file = (links.source_dir / m.group(1)).resolve()
    still = poster_beside(model_file)
    poster = f' poster="{links.rel(still)}"' if still else ""
    view = f' camera-orbit="{html.escape(m.group(3))} auto"' if m.group(3) else ""
    cap = f"<figcaption>{inline(caption, links)}</figcaption>" if caption else ""
    # A model with an animation named "explode" gets an Explode button over the viewer (see MODEL_EXPLODE_SCRIPT).
    explode, button = "", ""
    framing = explode_framing(model_file)
    if framing is not None:
        data = html.escape(json.dumps(framing, separators=(",", ":")))
        explode = f' animation-name="explode" max-camera-orbit="auto auto 400%" data-explode="{data}"{pivot_attr(framing)}'
        button = '<button type="button" class="model-explode" hidden>Explode</button>'
    return (f'<figure class="model"><model-viewer src="{src}"{poster}{view} alt="{alt}" camera-controls'
            ' touch-action="pan-y" loading="lazy" reveal="auto" interaction-prompt="auto"'
            f' shadow-intensity="0.8" environment-image="neutral" exposure="1.05"{explode}>{button}</model-viewer>'
            f"{cap}</figure>")


def explode_framing(glb: Path) -> dict | None:
    """If the GLB has an animation named "explode", where the camera should look when it is exploded:
    {"t": centre of the exploded model in metres, "r": its size against the assembled model's,
    "f": how far to back the camera off, in % of that ratio, if the model sets it,
    "p": the point the viewer turns the model around, if the model sets one, in metres}.
    The model's pipeline stores this in the animation's extras (framing.explodedCentre, framing.radiusRatio,
    framing.fitPercent, framing.pivot). A model with a pivot follows it when exploded (framing.explodedPivot)
    instead of the exploded parts' centre."""
    try:
        with open(glb, "rb") as f:
            head = f.read(20)
            if head[:4] != b"glTF":
                return None
            doc = json.loads(f.read(struct.unpack("<I", head[12:16])[0]))
    except (OSError, ValueError, struct.error):
        return None
    for anim in doc.get("animations", []):
        if anim.get("name") == "explode":
            fr = anim.get("extras", {}).get("framing", {})
            out = {"t": fr.get("explodedCentre"), "r": fr.get("radiusRatio", 1.6)}
            if "fitPercent" in fr:
                out["f"] = fr["fitPercent"]
            if fr.get("pivot"):
                out["p"] = fr["pivot"]
                out["t"] = fr.get("explodedPivot", fr["pivot"])
            return out
    return None


# The Explode button: hidden until the model loads, then it eases the "explode" clip from one end to the
# other (instantly if the visitor asks for reduced motion). The camera moves with the parts, on the same
# easing, from wherever the visitor has put it: fully exploded it is backed off by the size ratio (to 80 % of
# it, or the model's own fitPercent: the viewer's own framing leaves a wide margin) and re-aimed by as much
# as the parts' centre moves, so the model stays the same size in the frame the whole way. Assemble undoes
# exactly that, back to the visitor's view. The camera is set straight to each frame's place
# (jumpCameraToGoal): model-viewer's own smoothing would reach it in a fifth of a second, ahead of the parts.
# model-viewer seeks a clip (currentTime) only once it has played, and only if it doesn't loop: so on load
# it plays the clip once and pauses it straight away at the start. Assemble runs the same eased motion
# backwards, so the clip must never sit on its last instant (model-viewer would stop it there).
MODEL_EXPLODE_SCRIPT = """  <script>
document.querySelectorAll('model-viewer[data-explode]').forEach(function (mv) {
  var btn = mv.querySelector('.model-explode'), fr = JSON.parse(mv.dataset.explode);
  var open = false, pos = 0, raf = 0, grow = fr.r * (fr.f || 80) / 100, shift = [0, 0, 0];
  // never the clip's last instant: model-viewer stops a clip that reaches its end, and it won't seek after
  function seek(p) { pos = p; mv.currentTime = Math.min(p, 0.999) * (mv.duration || 0); }
  // the camera's distance and aim as they would be with the model assembled, from where they are now
  function base() {
    var o = mv.getCameraOrbit(), t = mv.getCameraTarget();
    return { r: o.radius / (1 + (grow - 1) * pos), t: [t.x, t.y, t.z].map(function (v, i) { return v - shift[i] * pos; }) };
  }
  function aim(b, p) {
    var o = mv.getCameraOrbit();
    mv.cameraTarget = b.t.map(function (v, i) { return v + shift[i] * p + 'm'; }).join(' ');
    mv.cameraOrbit = o.theta + 'rad ' + o.phi + 'rad ' + b.r * (1 + (grow - 1) * p) + 'm';
    mv.jumpCameraToGoal();
  }
  mv.addEventListener('load', function () {
    var c = mv.getCameraTarget();  // the assembled model's centre: the viewer aims there on its own
    if (fr.t) shift = [fr.t[0] - c.x, fr.t[1] - c.y, fr.t[2] - c.z];
    mv.addEventListener('play', function () {
      setTimeout(function () { mv.pause(); seek(0); btn.hidden = false; }, 50);
    }, { once: true });
    mv.play({ repetitions: 1 });
  }, { once: true });
  btn.addEventListener('click', function () {
    open = !open;
    btn.textContent = open ? 'Assemble' : 'Explode';
    var b = base(), from = pos, to = open ? 1 : 0, t0 = performance.now();
    cancelAnimationFrame(raf);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { seek(to); aim(b, to); return; }
    (function step(now) {
      var k = Math.min(1, (now - t0) / 1200), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      seek(from + (to - from) * e);
      aim(b, pos);
      if (k < 1) raf = requestAnimationFrame(step);
    })(t0);
  });
});
  </script>"""


# The home page's hero model ("hero_model:" in home.md): it turns slowly on its own, and a visitor can drag
# to turn it, right-drag (two fingers on a phone) to move it, and press Explode. Tilt is kept between 52 and
# 82 degrees and a move is held within 30 % of the model's size of its centre, so it can't be lost out of the
# frame; about 2 s after the visitor lets go it glides back to its home tilt and centre (the exploded parts'
# centre when exploded), and the slow spin resumes from wherever they left it facing. A visitor who asks for
# reduced motion gets no spin. The explode moves the
# camera with the parts, as on the project pages, keeping the visitor's move. It fades in once loaded.
HERO_MODEL_SCRIPT = """  <script>
(function () {
  var mv = document.querySelector(".hero-model model-viewer");
  if (!mv) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) mv.removeAttribute("auto-rotate");
  var cap = mv.parentNode.querySelector(".cap");   // on a touch screen a move is two fingers, not a right-drag
  if (cap && matchMedia("(hover: none)").matches) cap.innerHTML = cap.innerHTML.replace("right-drag", "two fingers");
  var btn = mv.querySelector(".hero-explode"), fr = JSON.parse(mv.dataset.explode || '{"r":1}');
  var grow = fr.r * (fr.f || 80) / 100, shift = [0, 0, 0], c0, r0, size;
  var pos = 0, open = false, raf = 0, timer = 0, steering = false;
  var HOME_TILT = 68 * Math.PI / 180, PAN_LIMIT = 0.3;   // pan up to 30 % of the model's size off centre
  function seek(p) { pos = p; mv.currentTime = Math.min(p, 0.999) * (mv.duration || 0); }
  // where the camera looks, and from how far, with no pan, at this much explode
  function centre(p) { return [0, 1, 2].map(function (i) { return c0[i] + shift[i] * p; }); }
  function radius(p) { return r0 * (1 + (grow - 1) * p); }
  function target() { var t = mv.getCameraTarget(); return [t.x, t.y, t.z]; }
  function setTarget(v) { mv.cameraTarget = v.map(function (x) { return x + "m"; }).join(" "); }
  function pan() { var t = target(), c = centre(pos); return t.map(function (x, i) { return x - c[i]; }); }
  function aim(p, offset, tilt, jump) {
    var o = mv.getCameraOrbit(), c = centre(p);
    steering = true;
    setTarget(c.map(function (x, i) { return x + offset[i]; }));
    mv.cameraOrbit = o.theta + "rad " + (tilt == null ? o.phi : tilt) + "rad " + radius(p) + "m";
    if (jump) mv.jumpCameraToGoal();
    steering = false;
  }
  function settle() { aim(pos, [0, 0, 0], HOME_TILT, false); }
  mv.addEventListener("load", function () {
    var t = mv.getCameraTarget(), d = mv.getDimensions();
    c0 = [t.x, t.y, t.z]; r0 = mv.getCameraOrbit().radius; size = Math.max(d.x, d.y, d.z);
    if (fr.t) shift = [fr.t[0] - c0[0], fr.t[1] - c0[1], fr.t[2] - c0[2]];
    mv.classList.add("ready");
    mv.addEventListener("play", function () {
      setTimeout(function () { mv.pause(); seek(0); btn.hidden = false; }, 50);
    }, { once: true });
    mv.play({ repetitions: 1 });
  }, { once: true });
  mv.addEventListener("camera-change", function (e) {
    if (e.detail.source !== "user-interaction" || steering || !c0) return;
    // a soft wall: a pan past the limit is pulled back to it, so the model can't be dragged out of the frame
    var off = pan(), len = Math.hypot(off[0], off[1], off[2]), max = PAN_LIMIT * size * (1 + (grow - 1) * pos);
    if (len > max) { var k = max / len; setTarget(centre(pos).map(function (x, i) { return x + off[i] * k; })); }
    clearTimeout(timer);
    timer = setTimeout(settle, 1800);   // then glide home, before the slow spin picks up again
  });
  btn.addEventListener("click", function () {
    open = !open;
    btn.textContent = open ? "Assemble" : "Explode";
    var off = pan(), from = pos, to = open ? 1 : 0, t0 = performance.now();
    cancelAnimationFrame(raf);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { seek(to); aim(to, off, null, true); return; }
    (function step(now) {
      var k = Math.min(1, (now - t0) / 1200), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      seek(from + (to - from) * e);
      aim(pos, off, null, true);   // the camera backs off with the parts, keeping the visitor's pan
      if (k < 1) raf = requestAnimationFrame(step);
    })(t0);
  });
})();
</script>"""


def hero_model_html(value: str, links: Links) -> str:
    path, _, caption = (x.strip() for x in value.partition("|"))
    model_file = (links.source_dir / path).resolve()
    framing = explode_framing(model_file)
    explode, button = "", ""
    if framing is not None:
        data = html.escape(json.dumps(framing, separators=(",", ":")))
        explode = f' animation-name="explode" data-explode="{data}"{pivot_attr(framing)}'
        button = '<button type="button" class="hero-explode" hidden>Explode</button>'
    alt = html.escape(strip_tags(caption) or "3D model")
    # A still fills the box while the model loads, then fades out as the model fades in. <name>-hero.webp has a
    # clear background, so it suits both themes; <name>-poster has the project page's light grey one.
    still = poster_beside(model_file, "-hero") or poster_beside(model_file)
    poster = f'<img class="hero-poster" src="{links.rel(still)}" alt=""{size_attrs(still)}>' if still else ""
    return (f'<figure class="hero-model">{poster}'
            f'<model-viewer src="{links.fix(path)}" camera-orbit="35deg 68deg auto" field-of-view="22deg"'
            ' min-camera-orbit="auto 52deg auto" max-camera-orbit="auto 82deg 400%" auto-rotate'
            ' auto-rotate-delay="2500" rotation-per-second="12deg" camera-controls disable-zoom'
            ' orbit-sensitivity="0.7" interpolation-decay="140" touch-action="pan-y" interaction-prompt="none"'
            f' shadow-intensity="0.6" alt="{alt}"{explode}>{button}</model-viewer>'
            f'<div class="cap">{inline(caption, links)}</div></figure>')


def model_script(body_html: str) -> list[str]:
    """The <model-viewer> script, only for a page that shows a 3D model, and the Explode button's script
    for a page whose model has one."""
    if "<model-viewer" not in body_html:
        return []
    out = [f'  <script type="module" src="{MODEL_VIEWER}" integrity="{MODEL_VIEWER_SRI}" crossorigin="anonymous"></script>']
    if 'class="model-explode"' in body_html:
        out.append(MODEL_EXPLODE_SCRIPT)
    if 'class="hero-model"' in body_html:
        out.append(HERO_MODEL_SCRIPT)
    return out


# Embedded page: a line "[embed: path/to/page.html | Caption | poster: path/to/still.png]" shows the still
# with a "Try it" button; the page loads into a frame only when the visitor presses it. The button is a
# link, so without JavaScript it opens the page instead. Narrow screens get a note in place of the button.
EMBED = r"\[embed:\s*([^|\]\s]+)\s*(?:\|\s*([^|\]]*?))?\s*(?:\|\s*poster:\s*([^|\]\s]+))?\s*\]"


def embed_html(m: re.Match, links: Links) -> str:
    src = links.fix(m.group(1))
    caption = m.group(2) or ""
    # The frame's accessible name: the caption up to its first full stop.
    title = html.escape(re.split(r"(?<=\.)\s", strip_tags(caption))[0] or "Embedded page")
    poster = f'<img src="{links.fix(m.group(3))}" alt="" loading="lazy">' if m.group(3) else ""
    cap = f"<figcaption>{inline(caption, links)}</figcaption>" if caption else ""
    return (f'<figure class="embed"><div class="embed-frame" data-title="{title}">{poster}'
            f'<a class="embed-start" href="{src}">Try it</a>'
            '<p class="embed-narrow">Open this page on a computer to try it here.</p></div>'
            f"{cap}</figure>")


EMBED_SCRIPT = (
    "  <script>document.querySelectorAll('.embed-start').forEach(function (a) {"
    " a.addEventListener('click', function (e) { e.preventDefault();"
    " var box = a.closest('.embed-frame'), f = document.createElement('iframe');"
    " f.src = a.getAttribute('href'); f.title = box.dataset.title; f.allow = 'fullscreen';"
    " box.replaceChildren(f); box.classList.add('live'); f.focus(); }); });</script>")


def embed_script(body_html: str) -> list[str]:
    """The click-to-load script, only for a page with an embed."""
    return [EMBED_SCRIPT] if 'class="embed-start"' in body_html else []


def blocks(lines: list[str], links: Links, indent: str) -> list[str]:
    out: list[str] = []
    i = 0
    para: list[str] = []

    def flush() -> None:
        if para:
            out.append(f"{indent}<p>{inline(' '.join(para), links)}</p>")
            para.clear()

    while i < len(lines):
        line = lines[i].rstrip()
        s = line.strip()

        if s.startswith(":::") and s != ":::":
            flush()
            kind = s[3:].strip().lower()
            depth, j = 1, i + 1
            while j < len(lines):
                t = lines[j].strip()
                if t == ":::":
                    depth -= 1
                    if depth == 0:
                        break
                elif t.startswith(":::"):
                    depth += 1
                j += 1
            inner = lines[i + 1:j]
            i = j + 1
            if kind == "facts":
                out.append(f'{indent}<dl class="facts">')
                for f in inner:
                    if ":" in f:
                        k, v = f.split(":", 1)
                        out.append(f"{indent}  <dt>{inline(k.strip(), links)}</dt>"
                                   f"<dd>{inline(v.strip(), links)}</dd>")
                out.append(f"{indent}</dl>")
            elif kind == "titleblock":
                out.append(f'{indent}<dl class="titleblock">')
                for f in inner:
                    if ":" in f:
                        k, v = f.split(":", 1)
                        out.append(f"{indent}  <div><dt>{inline(k.strip(), links)}</dt><dd>{inline(v.strip(), links)}</dd></div>")
                out.append(f"{indent}</dl>")
            elif kind == "links":
                items = [link_icon(inline(f.strip(), links)) for f in inner if f.strip()]
                out.append(f'{indent}<p class="links">')
                out += [f"{indent}  {x}" for x in items]
                out.append(f"{indent}</p>")
            elif kind in BOX:
                out.append(f'{indent}<div class="{BOX[kind]}">')
                out += blocks(inner, links, indent + "  ")
                out.append(f"{indent}</div>")
            else:
                raise SystemExit(f"Unknown box '::: {kind}' in {links.source_dir}")
            continue

        if not s:
            flush()
        elif m := re.fullmatch(r"(#{2,4})\s+(.*)", s):
            flush()
            n = len(m.group(1))
            out.append(f"{indent}<h{n}>{inline(m.group(2), links)}</h{n}>")
        elif m := re.fullmatch(MODEL, s):
            flush()
            out.append(indent + model_html(m, links))
        elif m := re.fullmatch(EMBED, s):
            flush()
            out.append(indent + embed_html(m, links))
        elif m := re.fullmatch(r"\[(write|media|media-small):\s*(.*)\]", s):
            flush()
            text = inline(m.group(2), links)
            if m.group(1) == "write":
                out.append(f'{indent}<p class="slot">{text}</p>')
            else:
                small = " small" if m.group(1) == "media-small" else ""
                out.append(f'{indent}<div class="media-slot{small}">{text}</div>')
        elif re.fullmatch(FIGURE, s):
            flush()
            # Picture lines written one under another, with no blank line
            # between them, sit side by side in one row.
            group = []
            while i < len(lines) and re.fullmatch(FIGURE, lines[i].strip()):
                group.append(lines[i].strip())
                i += 1
            figs = [figure_html(re.fullmatch(FIGURE, g), links) for g in group]
            if len(figs) == 1:
                out.append(indent + figs[0])
            else:
                out.append(f'{indent}<div class="figure-row">{"".join(figs)}</div>')
            continue
        elif re.match(r"[-*]\s+", s):
            flush()
            out.append(f"{indent}<ul>")
            while i < len(lines) and re.match(r"\s*[-*]\s+", lines[i]):
                item = re.sub(r"^\s*[-*]\s+", "", lines[i].rstrip())
                i += 1
                while i < len(lines) and lines[i].strip() and not re.match(r"\s*[-*]\s+", lines[i]) \
                        and lines[i].startswith((" ", "\t")):
                    item += " " + lines[i].strip()
                    i += 1
                out.append(f"{indent}  <li>{inline(item, links)}</li>")
            out.append(f"{indent}</ul>")
            continue
        elif s.startswith("<") and not para:
            out.append(indent + s)
        else:
            para.append(s)
        i += 1
    flush()
    return out


# The D-inside-C mark at the start of the header's title block, drawn inline so the stylesheet can colour it.
# The D is the outline of a D-shaft; every curve is centred on 16,16. The icons (favicon.ico, assets/img) are this same
# drawing at 0.9 scale on a green tile, except the 16 px one, whose D is solid so it stays sharp.
MARK = ('<svg class="mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">'
        '<path class="mark-c" d="M23.78 8.22A11 11 0 1 0 23.78 23.78" fill="none" stroke="currentColor"'
        ' stroke-width="3"/><path class="mark-d" fill-rule="evenodd" d="M12.4 10.71A6.4 6.4 0 1 1 12.4 21.29z'
        'M15.2 12.49A3.6 3.6 0 1 1 15.2 19.51z"/></svg>')


# Icons for a "::: links" box, chosen by where the link goes: GitHub's and LinkedIn's marks, an envelope for
# email, a page of text for a PDF. 16 x 16 paths from Bootstrap Icons (MIT), filled with the text colour.
LINK_ICONS = [
    ("github.com", "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49"
     "-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21"
     " 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08"
     "-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92"
     ".08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0"
     " .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"),
    ("linkedin.com", "M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146"
     "-1.175 1.146H1.175C.526 16 0 15.487 0 14.854V1.146zm4.943 12.248V6.169H2.542v7.225h2.401zm-1.2-8.212c.837"
     " 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248-.822 0-1.359.54-1.359 1.248 0 .694.521 1.248"
     " 1.327 1.248h.016zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662"
     " 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016"
     "-.025V6.169h-2.4c.03.678 0 7.225 0 7.225h2.4z"),
    ("mailto:", "M0 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V4zm2-1a1 1 0 0 0-1 1v.217l7"
     " 4.2 7-4.2V4a1 1 0 0 0-1-1H2zm13 2.383-4.708 2.825L15 11.105V5.383zm-.034 6.876-5.64-3.471L8 9.583l-1.326"
     "-.795-5.64 3.47A1 1 0 0 0 2 13h12a1 1 0 0 0 .966-.741zM1 11.105l4.708-2.897L1 5.383v5.722z"),
    (".pdf", "M5.5 7a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1h-5zM5 9.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0"
     " 1-.5-.5zm0 2a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5zM9.5 0H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2"
     " 2h8a2 2 0 0 0 2-2V4.5L9.5 0zm0 1v2A1.5 1.5 0 0 0 11 4.5h2V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1"
     " 1-1h5.5z"),
]


def link_icon(a: str) -> str:
    """Put the matching icon (if any) at the start of one <a> from a links box."""
    m = re.match(r'<a href="([^"]*)">', a)
    for key, path in LINK_ICONS:
        if m and key in m.group(1):
            svg = (f'<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">'
                   f'<path d="{path}"/></svg>')
            return a[:m.end()] + svg + a[m.end():]
    return a


# ---------------------------------------------------------------- pages

def output_for(source: Path) -> Path:
    rel = source.relative_to(CONTENT)
    if rel.as_posix() == "home.md":
        return SITE / "index.html"
    return SITE / rel.with_suffix(".html")


def clean(url: str) -> str:
    """A page's address without its ".html" (GitHub Pages serves both): "about.html" -> "about", "index.html" -> "./"."""
    path, rest = re.fullmatch(r"([^?#]*)(.*)", url, re.S).groups()
    if path == "index.html" or path.endswith("/index.html"):
        path = path[:-len("index.html")] or "./"
    elif path.endswith(".html"):
        path = path[:-len(".html")]
    return path + rest


def clean_links(page: str) -> str:
    """Take ".html" off every link to a page of this site. Links to other sites are left alone."""
    return re.sub(r'href="(?![a-z]+:)([^"]*)"', lambda m: f'href="{clean(m.group(1))}"', page)


def share_tags(title: str, description: str, source: Path, meta: dict) -> list[str]:
    """Link-preview tags (Open Graph, read by LinkedIn, Facebook, Slack, iMessage and X).
    The picture is the page's `share:` or `picture:` from its header, else the site default."""
    out = output_for(source).relative_to(SITE).as_posix()
    url = f"{SITE_URL}/" if out == "index.html" else f"{SITE_URL}/{clean(out)}"
    pic = meta.get("share") or meta.get("picture") or ""
    if pic and not pic.startswith("["):
        img = (source.parent / pic).resolve().relative_to(SITE).as_posix()
    else:
        img = SHARE_DEFAULT
    e = html.escape
    return [f'  <link rel="canonical" href="{url}">',
            '  <meta property="og:type" content="website">',
            f'  <meta property="og:site_name" content="{e(NAME)}">',
            f'  <meta property="og:title" content="{e(title)}">',
            f'  <meta property="og:description" content="{e(description)}">',
            f'  <meta property="og:url" content="{url}">',
            f'  <meta property="og:image" content="{SITE_URL}/{img}">',
            '  <meta name="twitter:card" content="summary_large_image">']


def person_data(description: str, body_html: str) -> str:
    """Structured data for the home page: tells search engines whose site this is and which profiles are the same person."""
    profiles = re.findall(r'href="(https://(?:github\.com/[\w-]+|www\.linkedin\.com/in/[\w-]+))"', body_html)
    data = {"@context": "https://schema.org", "@type": "Person", "name": NAME, "url": f"{SITE_URL}/",
            "description": description, "image": f"{SITE_URL}/assets/img/headshot.jpg",
            "alumniOf": {"@type": "CollegeOrUniversity", "name": "University of New Brunswick"},
            "sameAs": list(dict.fromkeys(profiles))}
    return '  <script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace("<", "\\u003c") + "</script>"


def head_and_header(title: str, description: str, root: str, current: str, unfinished: bool,
                    source: Path, share: list[str] | None = None) -> list[str]:
    nav = [("Projects", f"{root}index.html#projects", "projects"),
           ("About", f"{root}about.html", "about"),
           ("Resume (PDF)", f"{root}assets/resume.pdf", "resume")]
    out = [
        "<!DOCTYPE html>",
        f"<!-- Built from content/{source.relative_to(CONTENT).as_posix()} by tools/build.py."
        " Edit that file, not this one: this one is overwritten. -->",
        '<html lang="en">',
        "<head>",
        '  <meta charset="utf-8">',
        '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    ]
    if unfinished:
        out.append('  <meta name="robots" content="noindex, nofollow">')
    out += [
        f"  <title>{html.escape(title, quote=False)}</title>",
        f'  <meta name="description" content="{html.escape(description)}">',
        *(share or []),
        f'  <link rel="icon" href="{root}favicon.ico" sizes="any">',
        f'  <link rel="icon" type="image/png" sizes="32x32" href="{root}assets/img/favicon-32.png">',
        f'  <link rel="icon" type="image/png" sizes="192x192" href="{root}assets/img/icon-192.png">',
        f'  <link rel="apple-touch-icon" href="{root}assets/img/apple-touch-icon.png">',
        f'  <link rel="stylesheet" href="{root}assets/site.css">',
        "</head>",
        "<body>",
    ]
    if unfinished:
        out.append('  <div class="wip-banner">Work in progress - not published. '
                   "Yellow boxes are drafts; grey boxes are notes to self; dashed boxes are pictures to add.</div>")
    out += ["", '  <header class="site-header">', '    <div class="inner">',
            f'      <a class="site-name" href="{root}index.html" aria-label="{NAME}, home">{MARK}</a>',
            '      <nav class="site-nav">']
    for label, href, key in nav:
        cur = ' aria-current="page"' if key == current else ""
        out.append(f'        <a href="{href}"{cur}>{label}</a>')
    out += ["      </nav>", "    </div>", "  </header>", ""]
    return out


def footer(extra: str) -> list[str]:
    return ["", '  <footer class="site-footer">', '    <div class="inner">',
            f"      <span>© {YEAR} {NAME}</span>", f"      {extra}", "    </div>",
            "  </footer>", "</body>", "</html>", ""]


def unfinished(text: str) -> bool:
    return bool(re.search(r'class="[^"]*\b(draft|slot|todo|media-slot)\b', text))


def lede(value: str, links: Links, indent: str) -> list[str]:
    draft, text = is_draft(value)
    if not text:
        return []
    p = f'<p class="lede">{inline(text, links)}</p>'
    return [f'{indent}<div class="draft">{p}</div>'] if draft else [indent + p]


def build_project(source: Path, projects: list[tuple[Path, dict]]) -> str:
    meta, body = read_page(source)
    out_path = output_for(source)
    links = Links(source, out_path)
    idx = [p for p, _ in projects].index(source)
    main = ["  <main>", f'    <article class="project" data-n="{idx + 1:02d}" data-total="{len(projects):02d}">',
            f'      <p class="kicker"><a href="../index.html#projects">&larr; Projects</a></p>',
            f"      <h1>{inline(meta['title'], links)}</h1>"]
    main += lede(meta.get("intro", ""), links, "      ")
    if built_with_ai(meta):
        main.append(f"      {credit_html(meta)}")
    tags = "".join(f"<li>{inline(t.strip(), links)}</li>" for t in meta.get("tags", "").split(",") if t.strip())
    if tags:
        main.append(f'      <ul class="tags project-tags">{tags}</ul>')
    main.append("")
    main += blocks(body, links, "      ")
    prev_ = projects[idx - 1] if idx > 0 else None
    next_ = projects[idx + 1] if idx + 1 < len(projects) else None

    def pager_link(p, arrow_left):
        if not p:
            return "<span></span>"
        label = p[1].get("short") or p[1]["title"]
        href = output_for(p[0]).name
        return f'<a href="{href}">← {label}</a>' if arrow_left else f'<a href="{href}">{label} →</a>'

    main += ["", '      <nav class="pager">', f"        {pager_link(prev_, True)}",
             f"        {pager_link(next_, False)}", "      </nav>", "    </article>", "  </main>"]
    body_html = "\n".join(main)
    title = f"{strip_tags(meta['title'])} - {NAME}"
    page = head_and_header(title, meta.get("description", ""), "../", "", unfinished(body_html), source,
                           share_tags(title, meta.get("description", ""), source, meta))
    page += main
    page += model_script(body_html)
    page += embed_script(body_html)
    page += footer('<a href="../index.html#projects">All projects</a>')
    return "\n".join(page)


# A project with "section: ai" in its header had its code written by Claude. It gets a strip saying who did what, on its
# card and at the top of its page, and shows under the filter's "Built with AI" button.
AI_AREA = "Built with AI"
CREDIT = [("Code", "Claude (AI)"), ("Idea, design, testing", NAME)]


def built_with_ai(meta: dict) -> bool:
    return meta.get("section", "").strip().lower() == "ai"


def credit_html(meta: dict) -> str:
    """The strip on an AI-built project, or nothing."""
    if not built_with_ai(meta):
        return ""
    return '<dl class="credit">' + "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in CREDIT) + "</dl>"


# The home page's filter: each project's "areas:" line picks from this list, and each area in use gets a button,
# in this order. The first four are the kinds of work the About page says Derek is looking for.
AREAS = ["Mechanical", "Mechatronics", "Controls", "Testing", "Software"]


def area_key(area: str) -> str:
    """An area's name in the page's address and in data-areas: "Test rigs" -> "test-rigs"."""
    return re.sub(r"[^a-z0-9]+", "-", area.lower()).strip("-")


def areas_of(path: Path, meta: dict) -> list[str]:
    """The areas on a project's "areas:" line. Stops the build on one that isn't in AREAS, so a typo can't
    become a button of its own."""
    known = {a.lower(): a for a in AREAS}
    out = []
    for name in (a.strip() for a in meta.get("areas", "").split(",")):
        if name and name.lower() not in known:
            raise SystemExit(f"Unknown area '{name}' in content/{path.relative_to(CONTENT).as_posix()}."
                             f" Use: {', '.join(AREAS)}. (To add an area, put it in AREAS in tools/build.py.)")
        if name and known[name.lower()] not in out:
            out.append(known[name.lower()])
    return out + ([AI_AREA] if built_with_ai(meta) else [])


def filter_html(projects: list[tuple[Path, dict]]) -> list[str]:
    """The row of area buttons above the cards. It is hidden in the HTML and FILTER_SCRIPT shows it, so without
    JavaScript there is no dead row of buttons, just every card."""
    used = [a for p, m in projects for a in areas_of(p, m)]
    if not used:
        return []
    buttons = [("", "All", len(projects))] + [(area_key(a), a, used.count(a)) for a in AREAS + [AI_AREA] if a in used]
    out = ['      <div class="filter" role="group" aria-labelledby="filter-label" hidden>',
           '        <span class="filter-label" id="filter-label">Filter by area</span>']
    for key, label, count in buttons:
        out.append(f'        <button type="button" data-area="{key}" data-label="{html.escape(label)}"'
                   f' aria-pressed="{"false" if key else "true"}">{html.escape(label)} <span>{count}</span></button>')
    out += [f'        <p class="filter-status" role="status" aria-live="polite">Showing all {len(projects)} projects</p>',
            "      </div>"]
    return out


# The filter: one area at a time; pressing the pressed button again goes back to All. A section with no card left
# is hidden whole. The choice is kept in the address (/?area=controls#projects), so a filtered view can
# be sent as a link, and Back from a project page returns to it. An unknown area shows everything. A link straight
# to a section (#ai) beats the filter: if the filter would hide that section, the filter is dropped.
FILTER_SCRIPT = """  <script>
(function () {
  var row = document.querySelector(".filter"), status = row.querySelector(".filter-status");
  var buttons = row.querySelectorAll("button"), cards = document.querySelectorAll(".card");
  var groups = document.querySelectorAll(".card-group");
  function show(area) {
    var shown = 0;
    cards.forEach(function (c) {
      c.hidden = area !== "" && c.dataset.areas.split(" ").indexOf(area) < 0;
      if (!c.hidden) shown++;
    });
    groups.forEach(function (g) { g.hidden = !g.querySelector(".card:not([hidden])"); });
    buttons.forEach(function (b) {
      var on = b.dataset.area === area;
      b.setAttribute("aria-pressed", on);
      if (on) status.textContent = area ? "Showing " + shown + " of " + cards.length + " projects: " + b.dataset.label
        : "Showing all " + cards.length + " projects";
    });
  }
  function remember(area, hash) {
    var url = new URL(location.href);
    if (area) url.searchParams.set("area", area); else url.searchParams.delete("area");
    url.hash = hash;
    history.replaceState(history.state, "", url);
  }
  // Show what the address asks for. Returns the section it links to if the filter had to be dropped for it.
  function follow() {
    var area = (new URLSearchParams(location.search).get("area") || "").toLowerCase();
    var known = [].some.call(buttons, function (b) { return b.dataset.area === area; });
    var target = document.getElementById(location.hash.slice(1)), group = target && target.closest(".card-group");
    show(known ? area : "");
    if (!group || !group.hidden) return null;
    show("");
    remember("", location.hash);
    return target;
  }
  row.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var area = b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.area;
    show(area);
    remember(area, area ? "projects" : "");
  });
  window.addEventListener("popstate", function () {   // Back, or a new #anchor, without leaving the page
    var target = follow();
    if (target) target.scrollIntoView();   // it was hidden when the browser went looking for it
  });
  follow();
  row.hidden = false;
})();
  </script>"""


def filter_script(body_html: str) -> list[str]:
    """The filter's script, only for a page with the filter."""
    return [FILTER_SCRIPT] if 'class="filter"' in body_html else []


def build_home(source: Path, projects: list[tuple[Path, dict]]) -> str:
    meta, body = read_page(source)
    links = Links(source, output_for(source))
    body_lines = blocks(body, links, "      ")
    if meta.get("hero_model"):
        # name, intro and links beside the model; the title block runs full width under both
        text = "\n".join(body_lines)
        tb = re.search(r"\s*<dl class=\"titleblock\">.*?</dl>", text, re.S)
        block, text = (tb.group(0).strip("\n"), text.replace(tb.group(0), "")) if tb else ("", text)
        main = ["  <main>", '    <section class="hero hero-split">', '      <div class="hero-text">',
                f"      <h1>{NAME}</h1>"]
        main += lede(meta.get("intro", ""), links, "      ")
        main += [text, "      </div>", "      " + hero_model_html(meta["hero_model"], links)]
        main += [block] if block else []
    else:
        main = ["  <main>", '    <section class="hero">', f"      <h1>{NAME}</h1>"]
        main += lede(meta.get("intro", ""), links, "      ")
        main += body_lines
    main.append("    </section>")
    # The "projects" anchor is on the whole list, not its first heading: a #projects link then opens with the filter
    # in view, and still works when the filter has hidden that heading.
    main += ["", '    <div id="projects">'] + filter_html(projects)
    main += ["", '    <section class="card-group">',
             f'    <h2 class="section-title" data-count="{len(projects):02d}">Projects</h2>', '    <div class="cards">']
    main += cards(projects, source)
    main += ["", "    </div>", "    </section>"]
    main += ["    </div>", "  </main>"]
    body_html = "\n".join(main)
    foot = meta.get("footer", "")
    foot_html = inline(foot, links) if foot else ""
    if foot_html and not foot_html.startswith("<span"):
        foot_html = f"<span>{foot_html}</span>"
    title = meta.get("title", NAME)
    page = head_and_header(title, meta.get("description", ""), "", "projects",
                           unfinished(body_html + foot_html), source,
                           share_tags(title, meta.get("description", ""), source, meta)
                           + [person_data(meta.get("description", ""), body_html)])
    page += main
    page += filter_script(body_html)
    page += model_script(body_html)
    page += embed_script(body_html)
    page += footer(foot_html)
    return "\n".join(page)


def cards(projects: list[tuple[Path, dict]], source: Path) -> list[str]:
    main: list[str] = []
    for n, (path, pm) in enumerate(projects, 1):
        pl = Links(path, output_for(source))
        thumb = pm.get("picture", "")
        if m := re.fullmatch(r"\[media:\s*(.*)\]", thumb):
            thumb_html = f'<div class="thumb media-slot">{inline(m.group(1), pl)}</div>'
        elif thumb:
            thumb_html = f'<div class="thumb"><img src="{pl.fix(thumb)}" alt=""></div>'
        else:
            thumb_html = '<div class="thumb"></div>'
        tags = "".join(f"<li>{inline(t.strip(), pl)}</li>" for t in pm.get("tags", "").split(",") if t.strip())
        draft, card = is_draft(pm.get("card", ""))
        card_html = f"<p>{inline(card, pl)}</p>"
        if draft:
            card_html = f'<div class="draft">{card_html}</div>'
        result = pm.get("result", "").strip()
        result_html = f'          <p class="result">{inline(result, pl)}</p>' if result else ""
        href = output_for(path).relative_to(SITE).as_posix()
        areas = " ".join(area_key(a) for a in areas_of(path, pm))
        main += ["", f"      <!-- {n} -->", f'      <article class="card{" ai" if built_with_ai(pm) else ""}" data-areas="{areas}">',
                 f"        {thumb_html}{credit_html(pm)}",
                 '        <div class="body">', f'          <ul class="tags">{tags}</ul>',
                 f'          <h3><a href="{href}">{inline(pm["title"], pl)}</a></h3>',
                 f"          {card_html}"] + ([result_html] if result_html else []) + ["        </div>", "      </article>"]
    return main


def build_plain(source: Path, current: str) -> str:
    meta, body = read_page(source)
    links = Links(source, output_for(source))
    # 404.html is served for any missing address, at any depth, so its links start from the site root.
    lost = source.stem == "404"
    root = "/" if lost else ""
    main = ["  <main>", '    <article class="project">', f"      <h1>{inline(meta['title'], links)}</h1>"]
    main += lede(meta.get("intro", ""), links, "      ")
    main.append("")
    main += blocks(body, links, "      ")
    main += ["    </article>", "  </main>"]
    body_html = "\n".join(main)
    title = f"{strip_tags(meta['title'])} - {NAME}"
    page = head_and_header(title, meta.get("description", ""), root, "" if lost else current,
                           unfinished(body_html), source,
                           None if lost else share_tags(title, meta.get("description", ""), source, meta))
    page += main
    page += model_script(body_html)
    page += embed_script(body_html)
    page += footer(f'<a href="{root}index.html#projects">All projects</a>')
    return "\n".join(page)


def strip_tags(s: str) -> str:
    return re.sub(r"<[^>]+>|[*`]", "", s)


def build() -> list[Path]:
    projects = []
    for p in sorted((CONTENT / "projects").glob("*.md")):
        meta, _ = read_page(p)
        projects.append((p, meta))
    projects.sort(key=lambda pm: float(pm[1].get("order", 999)))
    pages = {output_for(CONTENT / "home.md"): build_home(CONTENT / "home.md", projects)}
    for p in sorted(CONTENT.glob("*.md")):
        if p.name not in ("home.md", "HOW-TO-EDIT.md"):
            pages[output_for(p)] = build_plain(p, p.stem)
    for p, _ in projects:
        pages[output_for(p)] = build_project(p, projects)
    pages = {p: clean_links(text) for p, text in pages.items()}
    # for search engines: every page but the 404, and where to find that list
    urls = [f"{SITE_URL}/" if p.name == "index.html" else f"{SITE_URL}/{clean(p.relative_to(SITE).as_posix())}"
            for p in pages if p.name != "404.html"]
    pages[SITE / "sitemap.xml"] = ("\n".join(['<?xml version="1.0" encoding="UTF-8"?>', "<!-- Built from content/ by tools/build.py -->",
                                              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
                                              *(f"  <url><loc>{u}</loc></url>" for u in urls), "</urlset>", ""]))
    pages[SITE / "robots.txt"] = f"# Built from content/ by tools/build.py\nUser-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n"
    written = []
    for path, text in pages.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            path.write_text(text, encoding="utf-8", newline="\n")
            written.append(path)
    return written


def snapshot() -> dict[Path, float]:
    return {p: p.stat().st_mtime for p in CONTENT.rglob("*.md")}


def serve() -> None:
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def translate_path(self, path):
            # like GitHub Pages: /about shows about.html
            found = super().translate_path(path)
            return found if os.path.exists(found) or not os.path.exists(found + ".html") else found + ".html"

        def end_headers(self):
            # preview only: the browser must fetch every file fresh, so a plain refresh shows the latest build
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

    handler = partial(Quiet, directory=str(SITE))
    server = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"Site at http://localhost:{PORT}  (save a file in content/, then refresh the browser;"
          " Ctrl+C to stop)", flush=True)
    seen = snapshot()
    while True:
        time.sleep(0.7)
        now = snapshot()
        if now != seen:
            seen = now
            try:
                written = build()
                names = ", ".join(p.relative_to(SITE).as_posix() for p in written) or "no change"
                print(time.strftime("%H:%M:%S"), "rebuilt:", names, flush=True)
            except (Exception, SystemExit) as e:  # keep serving while a file is half-edited
                print(time.strftime("%H:%M:%S"), "could not build:", e, flush=True)


def main() -> int:
    written = build()
    print("Built:", ", ".join(p.relative_to(SITE).as_posix() for p in written) or "nothing changed",
          flush=True)
    if "--serve" in sys.argv:
        try:
            serve()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
