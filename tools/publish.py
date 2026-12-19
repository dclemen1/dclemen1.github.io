"""Usage: python tools/publish.py
Publish the committed site to GitHub Pages (github.com/dclemen1/dclemen1.github.io) as a snapshot.

GitHub gets one new commit per publish whose files are exactly this repo's current commit (HEAD), stacked on
what GitHub already has. The local history, with its drafts and notes to self, never leaves this PC.
Commit your changes first; uncommitted edits are not published."""
import subprocess
import sys

REMOTE, BRANCH = "origin", "main"


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout.strip()


if git("status", "--porcelain", "--untracked-files=no"):
    sys.exit("Uncommitted changes: commit them first (only committed files are published).")

git("fetch", "-q", REMOTE)
tree = git("rev-parse", "HEAD^{tree}")
try:
    parent = git("rev-parse", f"{REMOTE}/{BRANCH}")
except subprocess.CalledProcessError:
    parent = None
if parent and git("rev-parse", f"{parent}^{{tree}}") == tree:
    sys.exit("GitHub already has these files: nothing to publish.")

message = git("log", "-1", "--format=%B", "HEAD")
args = ["commit-tree", tree, "-m", message] + (["-p", parent] if parent else [])
commit = git(*args)
git("push", "-q", REMOTE, f"{commit}:refs/heads/{BRANCH}")
print(f"Published {commit[:7]} (snapshot of {git('rev-parse', '--short', 'HEAD')}). "
      "GitHub Pages updates in a minute or two: https://dclemen1.github.io/")
