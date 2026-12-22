# How to edit the site

All the website's text lives in this `content/` folder: `home.md`, `about.md`, and one file per project in `projects/`. Edit these files only. The `.html` pages are rebuilt from them and get overwritten.

## See your changes

Run this once in a terminal and leave it running:

```
python tools/build.py --serve
```

Open <http://localhost:8790>. Each time you save a file here, the page rebuilds; refresh the browser to see it. Press Ctrl+C in the terminal to stop.

## The header at the top of each file

The lines between the two `---` lines set the page details:

| Line | What it does |
|---|---|
| `title:` | Page heading, tab title, and the card title on the home page |
| `short:` | Shorter title for the ← previous / next → links (optional) |
| `order:` | Position on the home page (1 = first) |
| `description:` | One sentence that search engines and link previews show. Must be filled before publishing |
| `intro:` | The large opening line under the title |
| `card:` | The short blurb on this project's home-page card |
| `tags:` | The card tags, separated by commas |
| `areas:` | Which filter buttons on the home page show this card, separated by commas: Mechanical, Mechatronics, Controls, Testing, Software. See "The home page filter" below |
| `section: ai` | For a project whose code Claude wrote. Adds the green strip saying who did what to its card and page, and puts it under the "Built with AI" filter button |
| `hero_model:` | Home page only: the 3D model beside your name, then `|` and its caption: `../assets/models/hfm.glb | Caption`. Delete the line for the plain hero. A model with an `explode` animation gets an Explode button |
| `picture:` | The card picture: `[media: …]` until there is one, then a path such as `../../assets/img/mpc/step.jpg` |

A value starting with `DRAFT:` is Claude's wording. Rewrite the text, then delete the `DRAFT:` prefix.

## The home page filter

The buttons above the project cards show one area at a time. The `areas:` line in a project's header sets which buttons include it, such as `areas: Mechanical, Testing`.

| Area | Use it when |
|---|---|
| Mechanical | You designed the mechanism or its parts |
| Mechatronics | You built hardware with motors, sensors and a microcontroller, and worked on more than the mechanics |
| Controls | You identified, modelled or controlled a dynamic system |
| Testing | You ran the tests, and they are a main part of the page |
| Software | The project is a program |

Only use an area the project's own page backs up, because an interviewer may ask about it. A project with no `areas:` line shows only under All.

To add an area, put its name in the `AREAS` list in `tools/build.py`, then use it in a project's header. The buttons follow the order of that list, and an area no project uses gets no button. If a header has a name that isn't in the list, the build stops and tells you which file it's in.

To send someone a filtered view, press the button and copy the address: `https://dclemen1.github.io/index.html?area=controls#projects`.

## Boxes in the text

| You see | What it is | When you're done |
|---|---|---|
| `::: draft` … `:::` | Yellow box: Claude's wording | Rewrite the text between the lines, then delete the `::: draft` line and its closing `:::` line |
| `::: note` … `:::` | Grey box: notes to yourself | Delete the whole box, lines and all |
| `[write: …]` | Empty spot to write | Replace the whole thing, brackets included, with your text |
| `[media: …]` | Placeholder for a picture or video | Replace with a picture line (below). `[media-small: …]` is the same, but smaller |
| `::: facts` … `:::` | The facts table: one `Label: value` per line | Edit freely; it stays |
| `::: titleblock` … `:::` | Home page: the framed row of facts under the hero, one `Label: value` per line (five fit across) | Edit freely; it stays |

## Writing text

- A blank line starts a new paragraph.
- `## Heading` and `### Smaller heading`.
- Capitalization: sentence case everywhere: page titles, card titles, headings, captions and labels. Capitalize only the first word and proper names: "Hand force manipulandum", "How it works". Proper names keep their capitals: product names (Passport Mini Editor, Root Locus), organizations (UNB, Fender), languages and tools (Python, STM32). Cite the formal title of a thesis or paper exactly as it was published. One exception, by choice: the home page title is "Derek Clement - Engineering Portfolio".
- `- item` for a bullet list.
- `**bold**`, `*italic*`, `` `code` ``.
- Links: `[text](https://example.com)`. To another page here, link the .md file: `[Root Locus](root-locus.md)`.
- Pictures: `![Caption shown under it](../../assets/img/mpc/step.jpg)`. The path is from this file's folder, so in `projects/` files it starts `../../assets/`. An `.mp4` path shows a video player instead. A picture next to the video named like it with `-poster` added (`clip-poster.webp`, `.jpg` or `.png`) shows until a visitor presses play, and the video isn't downloaded before then. Picture lines written one under another, with no blank line between them, sit side by side in a row (good for tall photos).

- 3D models: `[model: ../../assets/models/hfm.glb | Caption shown under it]`, on a line of its own, shows a model visitors can turn and zoom (Google's model-viewer, loaded only on pages that have one). The model must be a `.glb` file; keep it under about 5 MB, as phones download all of it. To set the angle it starts at, add `| view: 45deg 70deg` before the closing bracket: the first angle turns around the model, the second is down from straight above. A picture next to the model named like it with `-poster` added (`hfm-poster.webp`, `.jpg` or `.png`) shows while it loads. The home page's model uses `-hero` instead (`hfm-hero.webp`), a picture with a clear background so it suits both the light and dark themes. If the model has an animation named `explode` (its parts moving apart), the viewer gets an Explode button by itself; there's nothing to write. All three models on the site have one.

- Live pages: `[embed: ../../play/root-locus/preview.html | Caption | poster: ../../assets/img/root-locus/preview-poster.webp]`, on a line of its own, shows the poster picture with a "Try it" button. The page loads into the box only when a visitor presses it, so it costs nothing until then. The box is wider than the text, to fit a game. On a phone the button is replaced by a note to open the page on a computer.

VS Code's Markdown preview (Ctrl+K then V) shows the text and pictures, but not the boxes' colours; use the browser for that.

## Pictures and video files

- Pictures: about 1600 px on the long side, JPEG quality around 80, so pages stay fast. They go in `assets/img/<project>/`.
- Video: a short MP4 (H.264) with a `-poster` picture. Keep large originals, such as the 600 MB match videos, out of the repo and cut a short clip instead.

## Ground rules

- Claude writes the site's text at my request (decided 2026-12-15), and the home page footer says the site was built using Claude. Every fact must be one I can stand behind in an interview.
- The Harvest fuel transporter was done without AI. Claude wrote its page here, but the project's own repo stays free of AI-written content.
- The Passport Mini Editor and Root Locus pages say plainly that Claude wrote their code.
- Teammates appear in photos or by name only with their OK.

## Before publishing

Run `python tools/check_ready.py`. It lists every draft, note, placeholder, missing description and broken local link left on each page. A page with a draft, note or placeholder also gets a yellow banner and a `noindex` tag, which go away once it's clean.

## Publishing

GitHub Pages serves the site from the repo `dclemen1/dclemen1.github.io`, branch `main`, folder `/`. The built `.html` files stay in the repo for that reason. The address is also `SITE_URL` in `tools/build.py`, which link previews, `sitemap.xml` and `robots.txt` use. GitHub shows `404.html` (from `content/404.md`) for a missing address, and `.nojekyll` tells it to serve the files as they are.

To publish a change:

1. Edit `content/`, then run `python tools/build.py` and `python tools/check_ready.py` until it says "All pages ready".
2. Commit as usual.
3. Run `python tools/publish.py`. It sends GitHub the committed files as one new commit, so the local history stays on this computer. The live site updates a minute or two later.

`publish.py` first checks whether GitHub has work this copy lacks, published from another computer or folder. If so, it lists that work and stops. Then:

- `python tools/publish.py --pull` brings the work in as one new commit and rebuilds the pages. Check the site, then publish again. If both copies changed a source file in the same place, it names the file for you to merge by hand.
- `python tools/publish.py --force` publishes over GitHub's work anyway.

`NOTES-TO-SELF.md` is git-ignored and never published.
