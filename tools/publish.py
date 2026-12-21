"""Usage: python tools/publish.py [--pull | --force]
Publish the committed site to GitHub Pages (github.com/dclemen1/dclemen1.github.io) as a snapshot.

GitHub gets one new commit per publish whose files are exactly this repo's current commit (HEAD), stacked on
what GitHub already has. The local history, with its drafts and notes to self, never leaves this PC.
Commit your changes first; uncommitted edits are not published. It rebuilds the pages and runs check_ready.py
first, and stops if a page is out of date with its Markdown or not ready.

First it checks that GitHub has nothing this copy lacks. Work published from another copy of the site (another
PC or folder) isn't in this one, and publishing over it would undo it, so then publish.py stops and lists it.
  --pull   bring that work into this copy as one new commit (pages rebuilt), then stop: check it, publish again.
  --force  publish anyway, replacing what GitHub has with this copy's files."""
import subprocess
import sys

sys.stdout.reconfigure(line_buffering=True)  # keep this script's lines in order with build.py's
from pathlib import Path

REMOTE, BRANCH = "origin", "main"
SITE = Path(__file__).resolve().parent.parent


def git(*args, may_fail=False):
    """Run git and return its output. If it fails, stop with git's own message (or return None if may_fail)."""
    r = subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8", cwd=SITE)
    if r.returncode:
        if may_fail:
            return None
        sys.exit(f"git {args[0]} failed:\n{(r.stderr or r.stdout).strip()}")
    return r.stdout.strip()


def built_page(path):
    """True if build.py makes this file (so a conflict in it is fixed by rebuilding), judged by HEAD's copy."""
    first = git("show", f"HEAD:{path}", may_fail=True) or ""
    return "Built from content/" in first[:300]


flags = set(sys.argv[1:])
if flags - {"--pull", "--force"} or len(flags) > 1:
    sys.exit(__doc__)
if git("status", "--porcelain", "--untracked-files=no"):
    sys.exit("Uncommitted changes: commit them first (only committed files are published).")

if "--pull" not in flags:
    # The pages must match their Markdown and be finished: rebuild, and stop if that changed anything.
    subprocess.run([sys.executable, str(SITE / "tools" / "build.py")], check=True, cwd=SITE)
    if git("status", "--porcelain", "--untracked-files=no"):
        sys.exit("The pages were out of date with their Markdown and have just been rebuilt.\n"
                 "Check them, commit them, then publish again.")
    if subprocess.run([sys.executable, str(SITE / "tools" / "check_ready.py")], cwd=SITE).returncode:
        sys.exit("Not published: check_ready.py found unfinished pages (see above).")

git("fetch", "-q", REMOTE)
tree = git("rev-parse", "HEAD^{tree}")
parent = git("rev-parse", "--verify", "-q", f"{REMOTE}/{BRANCH}", may_fail=True)
if parent and git("rev-parse", f"{parent}^{{tree}}") == tree:
    sys.exit("GitHub already has these files: nothing to publish.")

if parent and "--force" not in flags:
    # GitHub's history isn't this copy's, so match by files: the newest GitHub commit whose files are those of a
    # commit in this copy's history is where the two last agreed. Whatever GitHub changed since then must be in
    # HEAD too: merging it into HEAD (from that point) must leave HEAD's files as they are.
    mine = set(git("log", "--format=%T", "HEAD").split())
    base = next((h for h, t in (line.split() for line in git("log", "--format=%H %T", parent).splitlines())
                 if t in mine), None)
    merged, conflicts = None, []
    if base:
        r = subprocess.run(["git", "merge-tree", "--write-tree", "--name-only", "--no-messages",
                            f"--merge-base={base}", "HEAD", parent], capture_output=True, text=True, encoding="utf-8", cwd=SITE)
        if r.returncode > 1:
            sys.exit(f"git merge-tree failed:\n{r.stderr.strip()}")
        merged, *conflicts = [line for line in r.stdout.splitlines() if line]
    if merged != tree:
        since = f"{base}..{parent}" if base else parent
        print("GitHub has work this copy doesn't have, published from another copy of the site:")
        print("  " + git("log", "--format=%h %ad  %s", "--date=short", *([] if base else ["-5"]), since)
              .replace("\n", "\n  "))
        if not base:
            sys.exit("\nNo GitHub commit matches anything in this copy's history, so publish.py can't tell what's "
                     "new there.\nBring it in by hand, or publish over it with --force.")
        if "--pull" not in flags:
            sys.exit("\nPublishing now would undo it. Bring it in first: python tools/publish.py --pull\n"
                     "(or publish over it anyway: python tools/publish.py --force)")
        unbuilt = [c for c in conflicts if not built_page(c)]   # e.g. play/: not made by build.py
        if unbuilt:
            sys.exit("\nThese files were changed both here and there, in the same places; merge them by hand:\n  "
                     + "\n  ".join(unbuilt))
        # Pages changed on both sides are rebuilt from the merged sources, which replaces their conflict marks.
        git("read-tree", "-u", "-m", "HEAD", merged)
        subprocess.run([sys.executable, str(SITE / "tools" / "build.py")], check=True, cwd=SITE)
        git("add", "-u")
        subjects = git("log", "--format=- %s", since)
        git("commit", "-q", "-m", f"pull: work published from another copy of the site\n\n{subjects}")
        print(f"\nPulled it in as {git('rev-parse', '--short', 'HEAD')}. Check the site "
              "(python tools/build.py --serve), then run python tools/publish.py again.")
        sys.exit(0)

message = git("log", "-1", "--format=%B", "HEAD")
args = ["commit-tree", tree, "-m", message] + (["-p", parent] if parent else [])
commit = git(*args)
git("push", "-q", REMOTE, f"{commit}:refs/heads/{BRANCH}")
print(f"Published {commit[:7]} (snapshot of {git('rev-parse', '--short', 'HEAD')}). "
      "GitHub Pages updates in a minute or two: https://dclemen1.github.io/")
