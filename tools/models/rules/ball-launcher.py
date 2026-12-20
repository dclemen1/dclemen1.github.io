# Ball launcher (Inventor TOPLEVEL), glTF world mm, Y up. The flywheel shafts are vertical.
# The shafts, the PVC elbow and the gate shaft are the core and stay. The frame comes apart around them:
# each aluminium angle moves straight out from the core (corner posts diagonally, side posts sideways,
# rails and bars out from the face they're on), and the panels move out past it. The bottom sheet drops
# out with everything standing on it (motors, battery, Arduino, motor clamps); the drive parts come off
# each shaft downward (bearing, coupling, motor) and upward (key, flywheel, rings, top bearing); the top
# sheet and ramp lift off.
import re
R = "Retaining_Ring90119A111_Low-Clearance External Retaining Rings"
B = "8600N13_Low-Profile Mounted Shielded Steel Ball Bearing"
DOWN = -210   # the bottom sheet and what is fixed to it
OUT, UP = 70, 50   # the frame's angles: out sideways, and up or down for the top and bottom ones
FRAME = {  # each angle of ExtFrame1: (sideways x, up y, sideways z) as -1, 0 or 1, from its place in the box
    "8) - 12:1": (-1, 0, -1), "8) - 12:2": (1, 0, -1), "8) - 12:7": (1, 0, 1), "8) - 12:8": (-1, 0, 1),  # corner posts
    "8) - 11.625:13": (1, 0, 0), "8) - 11.625:16": (1, 0, 0),        # side posts
    "8) - 11.625:14": (-1, 0, 0), "8) - 11.625:15": (-1, 0, 0),
    "8) - 10.5:1": (1, 1, 0), "8) - 10.5:2": (-1, 1, 0),             # side rails, top and bottom
    "8) - 10.5:3": (-1, -1, 0), "8) - 10.5:4": (1, -1, 0),
    "8) - 11.25:9": (0, -1, 1), "8) - 11.25:10": (0, 1, 1),          # front and back rails
    "8) - 11.25:11": (0, -1, -1), "8) - 11.25:12": (0, 1, -1),
    "8) - 11.25:15": (0, 0, -1),     # the top bar under the top bearings: forward, clear of the flywheels
    "AISC - L 1 x 1 x 1_8 - 11.250000000:1": (0, 0, -1),           # the inner bars
    "AISC - L 1 x 1 x 1_8 - 11.250000000:3": (0, 0, -1),
    "AISC - L 1 x 1 x 1_8 - 11.250000000:4": (0, -1, -1),
    "AISC - L 1 x 1 x 1_8 - 11:1": (0, 0, 1),
}
CASTER_CORNER = {1: (1, 1), 2: (1, -1), 3: (-1, -1), 4: (-1, 1)}  # caster: corner post it hangs under (x, z)
FIT = 95   # the page backs the camera off to 95 % of the size ratio (default 80), so nothing near it is cut off
RULES = [
    # panels
    (r"^SideSheet:1$", (150, 0, 0)),
    (r"^SideSheet:2$", (-150, 0, 0)),
    (r"^RearSheet:1$", (0, 0, 150)),
    (r"^FrontSheet:1$", (0, 0, -150)),
    (r"^TopSheet:1$", (0, 240, 0)),
    (r"^RampSheet:1$", (0, 240, 0)),
    (r"^Sensor:1$", (0, 200, 0)),          # under the top sheet, watching the ball inlet
    # the bottom: the bottom sheet and its parts out of the frame (the casters are at the end)
    (r"^BottomSheet:1$", (0, DOWN, 0)),
    (r"Battery Holder:\d$", (0, DOWN, 0)),
    (r"^Arduino:1$", (0, DOWN, 0)),
    (r"^Sensor:2$", (0, DOWN, 0)),
    (r"Routing Clamp:\d$", (0, DOWN, 0)),
    # each drive, below its shaft: motor lifted out of its clamp, coupling, lower bearing
    (r"^DC_Motor:\d$", (0, DOWN + 80, 0)),
    (r"Shaft Couplings:\d$", (0, -70, 0)),
    (rf"^{B}:[34]$", (0, -25, 0)),
    # each drive, above: the shaft stays in the frame; key, flywheel, rings and top bearing lift off
    (r"^Shaft_Key:\d$", (0, 100, 0)),
    (r"Rubber Wheel:\d$", (0, 130, 0)),
    (rf"^{R}:[46]$", (0, 140, 0)),
    (rf"^{R}:[12]$", (0, 110, 0)),
    (rf"^{B}:[12]$", (0, 140, 0)),
    # the gate shaft across the top: bearings and end ring slide off along it, the stepper backs
    # away from the spur gear along its own shaft
    (rf"^{B}:5$", (45, 0, 0)),
    (rf"^{B}:6$", (-45, 0, 0)),
    (rf"^{R}:7$", (-100, 0, 0)),
    (r"^StepperMotor_SOLID:1$", (70, 0, 0)),
    # the ball path: the straight pipe slides off the elbow
    (r"^StraightPVC:1$", (0, 0, -110)),
]
RULES += [("^" + re.escape(name) + "$", (sx * OUT, sy * UP, sz * OUT)) for name, (sx, sy, sz) in FRAME.items()]
# the casters drop off their corner posts and follow them out
RULES += [(rf"T-Slotted Framing:{k}$", (sx * OUT, DOWN - 50, sz * OUT)) for k, (sx, sz) in CASTER_CORNER.items()]
