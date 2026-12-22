# Derek Clement - Engineering portfolio

The source of my portfolio site, live at **https://dclemen1.github.io**.

I'm a mechanical engineering graduate student finishing an MScE at the University of New Brunswick. I work on the design, testing and control of mechatronic systems.

## Projects

| Project | What it is |
|---|---|
| [Winch test bench](https://dclemen1.github.io/projects/winch-drivetrain.html) | A test bench for my thesis winch, and the measurements behind its model. The model matches unseen runs within 1-2 % in speed |
| [Model predictive control of a DC motor](https://dclemen1.github.io/projects/mpc-dc-motor.html) | A small DC motor identified from pseudo-random tests, then run by a model predictive controller in real time |
| [Hand force manipulandum](https://dclemen1.github.io/projects/hand-force-manipulandum.html) | A hand-held device that measures each finger's force and position, for UNB's Institute of Biomedical Engineering. Senior design capstone; I led the mechanism |
| [Harvest fuel transporter](https://dclemen1.github.io/projects/fuel-transporter.html) | A remote-controlled robot that vacuums up small balls and lifts a full container of them onto its base. Built with one teammate; placed 2nd of 8 |
| [Automatic ball launcher](https://dclemen1.github.io/projects/ball-launcher.html) | A tennis-ball launcher for a dog, designed and drawn in Inventor but never built. I made the 23-sheet drawing package |
| [Guitar tone editor for the Fender Passport Mini amp](https://dclemen1.github.io/projects/passport-mini-editor.html) | A replacement for Fender's discontinued FUSE amp editor. Code by Claude |
| [Root Locus](https://dclemen1.github.io/projects/root-locus.html) | A farming game that introduces controls engineering, playable in the browser. Code by Claude |

## How it's built

The site is plain HTML and one stylesheet, with no external fonts or trackers. The text is Markdown in [`content/`](content), and [`tools/build.py`](tools/build.py) turns it into pages using only Python's standard library. The one outside script is Google's model-viewer, loaded only on pages with a 3D model.

To see it on your own computer, run this and open http://localhost:8790:

```
python tools/build.py --serve
```

[content/HOW-TO-EDIT.md](content/HOW-TO-EDIT.md) covers editing and publishing.

## Use of AI

Claude, Anthropic's AI model, built this site and wrote its text at my request. Every fact on it must be one I can stand behind in an interview. Claude also wrote the code for the Passport Mini Editor and Root Locus, and their pages say which parts were mine. The Harvest fuel transporter was done without AI.
