# Portfolio site

Derek Clement's engineering portfolio: plain HTML and one stylesheet, no external fonts or trackers. The only outside script is Google's model-viewer, loaded only on pages with a 3D model. The text is written in Markdown in `content/` and turned into the HTML pages by `tools/build.py` (plain Python, nothing to install).

**To edit:** change the files in `content/` only, never the `.html` files. Run `python tools/build.py --serve`, open http://localhost:8790, and refresh after each save. The full guide is [content/HOW-TO-EDIT.md](content/HOW-TO-EDIT.md).

**Status: published** at https://dclemen1.github.io (2026-12-19), from the GitHub repo `dclemen1/dclemen1.github.io`.

## Layout

| Path | What it is |
|---|---|
| `content/home.md` | Home: intro, links, notes (the project cards come from each project file's header) |
| `content/about.md` | Bio, education, the CAOS 2026 paper, resume link, contact |
| `content/projects/*.md` | One file per project; `order:` sets the order: winch drivetrain, Hand Force Manipulandum, Harvest fuel transporter, Passport Mini Editor, Root Locus, MPC of a DC motor, ball launcher |
| `index.html`, `about.html`, `projects/*.html` | Built from `content/`; don't edit, they get overwritten. They stay in the repo because GitHub Pages serves them |
| `tools/build.py` | Builds the pages; `--serve` previews and rebuilds on save |
| `assets/site.css` | All styling, light and dark |
| `assets/img/<project>/` | Photos, renders, plots and clips (to add) |
| `assets/resume.pdf` | The resume (to add) |
| `tools/check_ready.py` | Lists everything still unfinished |

## Markers for unfinished work

Every page shows what still needs doing. All of these must be gone before the site is published:

- **Yellow dashed box** (`::: draft` in the Markdown, or `DRAFT:` in a file's header): Claude's wording from the vault drafts (`04-AI/portfolio/` in Work-Vault). Rewrite it in my own words, then delete the `::: draft` and `:::` lines (or the `DRAFT:` prefix).
- **Grey dashed box** (`[write: …]`): empty; I write it from scratch.
- **Grey note** (`::: note`): notes and checklists for me; delete when done.
- **Dashed media box** (`[media: …]`): replace with a picture line, `![caption](path)`.
- **Yellow banner and the `noindex` tag**: added automatically to any page that still has one of the above, and gone once the page is clean.

Run `python tools/check_ready.py` to list what is left on each page, including empty page descriptions and broken local links.

## Ground rules

- The site's text is written by Claude at my request (decided 2026-12-15), and the footer on the home page says so. Every fact on it must be one I can stand behind in an interview: the grey notes list what still needs checking.
- The Harvest fuel transporter was my own work done without AI. Its page text is Claude's; my fuel transporter repo stays free of AI-written content.
- The Passport Mini Editor and Root Locus pages say plainly that Claude wrote their code.
- Teammates appear in photos or by name only with their OK.

## Adding media

Images: export at about 1600 px on the long side, JPEG quality ~80, so pages stay fast. Video: MP4 (H.264), short, with `muted playsinline controls`, and a poster frame. Keep large originals (the 600 MB match videos) out of the repo; cut a short clip instead.

## Publishing

**Host: GitHub Pages at `https://dclemen1.github.io`**, from the repo `dclemen1/dclemen1.github.io`, branch `main`, folder `/`. The address is also `SITE_URL` in `tools/build.py`, for link previews; `404.html` (from `content/404.md`) is the page GitHub shows for a missing address. `.nojekyll` tells GitHub to serve the files as they are.

To publish a change:

1. Edit `content/`, then `python tools/build.py` and `python tools/check_ready.py` ("All pages ready").
2. Commit here as usual.
3. `python tools/publish.py`. It sends GitHub a snapshot of the committed files as one new commit, so the local history (drafts, notes to self) stays on this PC. The live site updates a minute or two later.

`publish.py` first checks that GitHub has nothing this copy lacks: work published from another copy of the site (another PC or folder) would otherwise be undone. If it has, it lists that work and stops. `python tools/publish.py --pull` brings it in as one new commit, with the pages rebuilt; check the site, then publish again. If a source file was changed in the same place in both copies, it names the file for you to merge by hand. `--force` publishes over GitHub's work anyway.

`NOTES-TO-SELF.md` is git-ignored and never published.
