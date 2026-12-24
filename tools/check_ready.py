"""List everything on the portfolio site that is not ready to publish.

Run from the site folder:  python tools/check_ready.py
Exit code 0 means nothing is left: no draft boxes, slots, notes to self,
media placeholders, work-in-progress banners or noindex tags, and no broken
local links. Anything else prints what is left, page by page.
"""

from __future__ import annotations

import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote

SITE = Path(__file__).resolve().parent.parent

MARKERS = {
    "draft": "drafted text to rewrite (yellow)",
    "slot": "empty slot to write",
    "todo": "note to self to delete",
    "media-slot": "photo or video to add",
    "wip-banner": "work-in-progress banner",
}


class PageScan(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.counts: dict[str, int] = {k: 0 for k in MARKERS}
        self.noindex = False
        self.links: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for cls in (a.get("class") or "").split():
            if cls in self.counts:
                self.counts[cls] += 1
        if tag == "meta" and a.get("name") == "robots" and "noindex" in (a.get("content") or ""):
            self.noindex = True
        for attr in ("href", "src"):
            if a.get(attr):
                self.links.append(a[attr])


def local_target(page: Path, link: str) -> Path | None:
    parts = urlsplit(link)
    if parts.scheme or parts.netloc or link.startswith(("#", "mailto:")):
        return None
    if not parts.path:
        return None
    root = SITE if parts.path.startswith("/") else page.parent   # "/..." is from the site root (used by 404.html)
    target = (root / unquote(parts.path).lstrip("/")).resolve()
    if target.is_dir():
        return target / "index.html"
    # links to pages have no ".html" (GitHub Pages finds the file)
    return target if target.exists() else target.with_name(target.name + ".html")


def main() -> int:
    pages = sorted(SITE.glob("*.html")) + sorted((SITE / "projects").glob("*.html"))
    left = 0
    for page in pages:
        scan = PageScan()
        scan.feed(page.read_text(encoding="utf-8"))
        issues = [f"{n} x {MARKERS[k]}" for k, n in scan.counts.items() if n]
        if scan.noindex:
            issues.append("noindex tag still set")
        empty_desc = re.search(r'<meta name="description" content="">', page.read_text(encoding="utf-8"))
        if empty_desc:
            issues.append("page description empty")
        missing = sorted({l for l in scan.links if (t := local_target(page, l)) and not t.exists()})
        if missing:
            issues.append("broken local links: " + ", ".join(missing))
        if any(l == "#" for l in scan.links):
            issues.append("placeholder links (href=\"#\")")
        rel = page.relative_to(SITE).as_posix()
        if issues:
            left += 1
            print(f"\n{rel}")
            for i in issues:
                print(f"  - {i}")
        else:
            print(f"\n{rel}: ready")
    print(f"\n{left} of {len(pages)} pages not ready." if left else "\nAll pages ready.")
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main())
