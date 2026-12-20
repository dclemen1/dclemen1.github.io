# Ball launcher (Inventor TOPLEVEL), glTF world mm, Y up. Flywheel shafts are vertical: each drive
# stack (motor at the bottom, fixed) comes apart upward, out of the open top.
R = "Retaining_Ring90119A111_Low-Clearance External Retaining Rings"
B = "8600N13_Low-Profile Mounted Shielded Steel Ball Bearing"
RULES = [
    # the box: acrylic panels straight out
    (r"^SideSheet:1$", (170, 0, 0)),
    (r"^SideSheet:2$", (-170, 0, 0)),
    (r"^RearSheet:1$", (0, 0, 170)),
    (r"^FrontSheet:1$", (0, 0, -170)),
    (r"^TopSheet:1$", (0, 360, 0)),
    (r"^RampSheet:1$", (0, 360, 0)),
    # the two flywheel stacks, bottom to top
    (r"Shaft Couplings:\d$", (0, 20, 0)),
    (rf"^{B}:[34]$", (0, 55, 0)),
    (rf"^{R}:[35]$", (0, 85, 0)),
    (r"^Shaft:\d$", (0, 120, 0)),
    (r"^Shaft_Key:\d$", (0, 120, 0)),
    (r"Rubber Wheel:\d$", (0, 190, 0)),
    (rf"^{R}:[46]$", (0, 215, 0)),
    (rf"^{R}:[12]$", (0, 240, 0)),
    (rf"^{B}:[12]$", (0, 260, 0)),
    # the gate shaft across the top, out along its axis
    (rf"^{B}:5$", (60, 0, 0)),
    (rf"^{B}:6$", (-60, 0, 0)),
    (rf"^{R}:7$", (-85, 0, 0)),
    (r"^StepperMotor_SOLID:1$", (0, -50, 0)),
    # ball path, sensors, casters
    (r"^StraightPVC:1$", (0, 0, -110)),
    (r"^Sensor:1$", (0, 300, 0)),
    (r"^Sensor:2$", (0, 0, -90)),
    (r"T-Slotted Framing:\d$", (0, -60, 0)),
]
