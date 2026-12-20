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
| `hero_model:` | Home page only: the 3D model beside your name, then `|` and its caption: `../assets/models/hfm.glb | Caption`. Delete the line for the plain hero. A model with an `explode` animation gets an Explode button |
| `picture:` | The card picture: `[media: …]` until there is one, then a path such as `../../assets/img/mpc/step.jpg` |

A value starting with `DRAFT:` is Claude's wording. Rewrite the text, then delete the `DRAFT:` prefix.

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
- Pictures: `![Caption shown under it](../../assets/img/mpc/step.jpg)`. The path is from this file's folder, so in `projects/` files it starts `../../assets/`. An `.mp4` path shows a video player instead. Picture lines written one under another, with no blank line between them, sit side by side in a row (good for tall photos).

- 3D models: `[model: ../../assets/models/hfm.glb | Caption shown under it]`, on a line of its own, shows a model visitors can turn and zoom (Google's model-viewer, loaded only on pages that have one). The model must be a `.glb` file; keep it under about 5 MB, as phones download all of it. To set the angle it starts at, add `| view: 45deg 70deg` before the closing bracket: the first angle turns around the model, the second is down from straight above. A picture next to the model named like it with `-poster` added (`hfm-poster.webp`, `.jpg` or `.png`) shows while it loads. If the model has an animation named `explode` (its parts moving apart), the viewer gets an Explode button by itself; there's nothing to write. All three models on the site have one.

- Live pages: `[embed: ../../play/root-locus/preview.html | Caption | poster: ../../assets/img/root-locus/preview-poster.webp]`, on a line of its own, shows the poster picture with a "Try it" button. The page loads into the box only when a visitor presses it, so it costs nothing until then. The box is wider than the text, to fit a game. On a phone the button is replaced by a note to open the page on a computer.

VS Code's Markdown preview (Ctrl+K then V) shows the text and pictures, but not the boxes' colours; use the browser for that.

## Before publishing

Run `python tools/check_ready.py`. It lists every draft, note, placeholder and missing description left on each page.
