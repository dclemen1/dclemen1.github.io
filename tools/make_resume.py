"""Usage: python tools/make_resume.py   (then copy build/resume/resume.pdf to assets/resume.pdf)
Build a general (untailored) resume from Job Blaster's approved sentences and claimed skills.
Read-only on Job Blaster: renders with its own render() and locked resume.cls into a scratch folder."""
import sqlite3, sys, os, shutil, subprocess, re
# Job Blaster sits beside this repo (Workspace/Job-Blaster); JOB_BLASTER overrides that.
JB = os.environ.get("JOB_BLASTER") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "Job-Blaster")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "build", "resume")
sys.path.insert(0, JB)
from careerlib import tailor  # noqa: E402

con = sqlite3.connect(f"file:{os.path.join(JB, 'data', 'career.db')}?mode=ro", uri=True)
con.row_factory = sqlite3.Row
ctx = tailor.load_ctx(con, preview=True)

# public copy: no phone number
# the site goes in the phone slot (first on the line; the locked class prints a stray separator when phone is empty),
# so drop Job Blaster's website entry to avoid printing it twice
ctx["header"] = {k: v for k, v in ctx["header"].items() if k not in ("phone", "website")}
ctx["header"]["phone"] = "dclemen1.github.io"

# newest first: current UNB roles, then co-ops, then projects
order = ["unb_ta", "unb_makerspace", "dti_coop", "thermtest_coop", "bluedrop_coop", "cubesat",
         "unb_msce", "thesis", "unb_bsce", "capstone", "fuel_transporter", "eng_competitions"]
by = {e["slug"]: e for e in ctx["entries"]}
ctx["entries"] = [by[s] for s in order]
ctx["familiar"] = ["C++", "ROS 2", "Linux", "CAN bus", "KiCad"]

spec = {
    "section_order": ["education", "experience", "skills"],
    "summary": None,
    "entries": [
        # design and testing ahead of controls, for now (the user, 2026-12-19); the controls-first version is in git history
        {"entry": "thesis", "bullets": ["thesis:test_bench", "thesis:controllers", "thesis:paper"]},
        {"entry": "unb_bsce", "bullets": ["unb_bsce:mechatronics", "unb_bsce:coop", "unb_bsce:math_minor"]},
        {"entry": "capstone", "bullets": ["capstone:mechanism", "capstone:load_test"]},
        {"entry": "fuel_transporter", "bullets": ["fuel_transporter:design_firmware"]},
        {"entry": "eng_competitions", "bullets": ["eng_competitions:placings"]},
        {"entry": "unb_ta", "bullets": ["unb_ta:courses"]},
        {"entry": "dti_coop", "bullets": ["dti_coop:traffic_data"]},
        {"entry": "thermtest_coop", "bullets": ["thermtest_coop:adhesive_rig", "thermtest_coop:prototypes",
                                                 "thermtest_coop:python_scripts"]},
        {"entry": "bluedrop_coop", "bullets": ["bluedrop_coop:components"]},
        {"entry": "cubesat", "bullets": ["cubesat:recruited"]},
    ],
    "skills": [
        {"category": "Design & Analysis", "items": ["SolidWorks", "Fusion 360", "Autodesk Inventor", "GD&T",
                                                    "Technical drawings", "FEA"]},
        {"category": "Testing & Prototyping", "items": ["Test bench design", "Hardware-in-the-loop testing",
                                                        "Sensor integration", "Rapid prototyping", "3D printing",
                                                        "Laser cutting", "Soldering"]},
        {"category": "Programming", "items": ["Python", "NumPy / pandas", "MATLAB", "Simulink", "Embedded C firmware",
                                              "STM32", "I2C/SPI/UART", "Git"]},
        {"category": "Controls & Modelling", "items": ["Control systems", "System identification",
                                                       "Model predictive control", "PID control", "20-sim"]},
        {"category": "AI", "items": ["AI-assisted engineering with Claude Code: specifying, directing and verifying AI-written code and analysis"]},
    ],
}

# resume items worded longer than their bank skill: checked against that skill
ITEM_SKILL = {"AI-assisted engineering with Claude Code: specifying, directing and verifying AI-written code and analysis":
              "AI-assisted engineering"}

# every bullet must be an approved one
for e in spec["entries"]:
    for k in e["bullets"]:
        assert ctx["bullets"][k]["verification_status"] == "verified", k
# every skill must be claimed in the bank
import json
bank = json.load(open(os.path.join(JB, "candidate", "skills-bank.json"), encoding="utf-8"))["skills"]
claimed = {s["canonical"].lower() for s in bank if s["status"] == "claimed"}
if claimed is not None:
    for s in spec["skills"]:
        for it in s["items"]:
            for part in it.split("/") if it == "I2C/SPI/UART" else [it]:
                assert ITEM_SKILL.get(it, part).lower() in claimed, part

tex, plain, fam = tailor.render(spec, ctx)
# labels for the education projects (the class defaults every one to "Capstone Project")
for old, new in [("title={Thesis - Adaptive Multi-Model Control of a Buoy-Winch System}",
                  "label={Thesis}, title={Adaptive Multi-Model Control of a Buoy-Winch System}"),
                 ("title={Capstone - Hand Force Manipulandum}",
                  "label={Capstone}, title={Hand Force Manipulandum, UNB Institute of Biomedical Engineering}"),
                 ("title={Course Project - Harvest Fuel Transporter}",
                  "label={Course Project}, title={Harvest Fuel Transporter, ME 4683 Mechatronics Applications}"),
                 ("title={Engineering Design Competitions}", "label={Awards}, title={Engineering Design Competitions}")]:
    assert old in tex, old
    tex = tex.replace(old, new)
# the three degree notes on one line
three = [ctx["bullets"][k]["text_latex"] for k in ("unb_bsce:mechatronics", "unb_bsce:coop", "unb_bsce:math_minor")]
block = "".join(f"        \\item {t}\n" for t in three)
assert block in tex
tex = tex.replace(block, "        \\item " + "; ".join(three) + "\n")
# the phone slot prints plain text: make the site address a link
site = "phone={dclemen1.github.io}"
assert site in tex
tex = tex.replace(site, r"phone={\href{https://dclemen1.github.io}{dclemen1.github.io}}")
# plain hyphens only, never en or em dashes: LaTeX turns "--" into an en dash and "---" into an em dash
tex, n = re.subn(r"(\w) -- (\w)", r"\1 - \2", tex)
assert n > 0, "no date ranges found"
body = "\n".join(l.split("%")[0] for l in tex.splitlines())
assert "--" not in body and "\u2013" not in body and "\u2014" not in body, "a dash is left in the resume"
r = tailor.compile_tex(tex, OUT)
print(r)
fam_ok = {s["canonical"].lower() for s in bank if s["status"] == "familiar"}
assert all(x.lower() in fam_ok for x in ctx["familiar"]), ctx["familiar"]
print("checks passed")
