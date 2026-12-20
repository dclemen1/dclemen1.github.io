# Fuel transporter (Fusion "Chasis 2 v24"), glTF world mm, Y up; the wheels' axles run along Z.
# The yellow chassis is the base. Parts come off the way they'd be taken apart: wheels and gear motors
# out along the axles; the arm up off its bracket, opening along its servos' shafts (Z), with the plates
# that sandwich each servo coming off above and below it; the claw out of the arm's foot, its fingers
# opening, its servos lifting off and the fuel cup dropping out; the intake up out of the chassis along
# its motor's shaft, then apart along it: shroud, impeller, cover, pins, motor; its servo off its collar.
# The intake is one mesh in the export: split it first (see README):
#   split_solids.py IN OUT "Turbo Straight v10:1/COMPOUND/COMPOUND$" "Intake tube,Fan housing,Fan shroud,Housing pin"
AXIS = (0.695, 0.699, -0.171)  # the intake motor's shaft, measured from the model: up and out of the tube
along = lambda d: tuple(round(a * d) for a in AXIS)
ARM = 75   # the arm's lift off its bracket
FIT = 95   # the page backs the camera off to 95 % of the size ratio (default 80), so nothing near it is cut off
RULES = [
    # wheels and their gear motors
    (r"^Wheel v1:1$", (0, 0, 60)),
    (r"^Wheel v1\(Mirror\) \(1\):1$", (0, 0, 60)),
    (r"^Wheel v1\(Mirror\):1$", (0, 0, -60)),
    (r"^Wheel v1\(Mirror\)\(Mirror\):1$", (0, 0, -60)),
    (r"^GearedMotor 3-6V v2:1$", (0, 0, 30)),
    (r"^GearedMotor 3-6V v2\(Mirror\) \(1\):1$", (0, 0, 30)),
    (r"^GearedMotor 3-6V v2\(Mirror\):1$", (0, 0, -30)),
    (r"^GearedMotor 3-6V v2\(Mirror\)\(Mirror\):1$", (0, 0, -30)),
    # the arm: bracket off the chassis, the arm off the bracket; inside it, the two side plates and
    # the servo horns (adapters, pivot plates) come off the servos along the servos' shafts
    (r"^Arm Bracket:1$", (0, 35, 0)),
    (r"^ArmFinal v53:1$", (0, ARM, 0)),
    (r"^Arm:1$", (0, 0, -50)),
    (r"^Adapter:\d$", (0, 0, -25)),
    (r"^RightArm:1$", (0, 0, 50)),
    (r"^PivotPlate:\d$", (0, 0, 25)),
    (r"^ArmFinal_ServoPlate v2:[14]$", (0, 22, 0)),    # upper servo: plate above (:4 is a copy of :1)
    (r"^ArmFinal_ServoPlate v2:2$", (0, -22, 0)),      # and below
    (r"^ArmFinal_ServoPlate v2:3$", (0, 22, 0)),       # lower servo: above
    (r"^ArmFinal_ServoPlate v2:5$", (0, -22, 0)),      # and below
    # the claw, out of the arm's foot; then its fingers open, its servos lift off, the cup drops out
    (r"^grippler base bottom v77:1$", (45, 0, 0)),
    (r"^Component4:1$", (0, 0, 30)),
    (r"^Component25:1$", (0, 0, -30)),
    (r"grippler base bottom v77:1/SG90 - Micro Servo 9g - Tower Pro v6:[12]$", (0, 35, 0)),
    (r"^Component11:1$", (0, 60, 0)),
    (r"^Fuel Container Assembly v2:1$", (0, -45, 0)),
    # the intake: out of the chassis, then apart along the motor shaft; the servo off its collar
    (r"^Turbo Straight v10:1$", along(50)),
    (r"^Fan shroud$", along(25)),
    (r"^Turbo 5cm NEW v2:1$", along(50)),
    (r"^Fan housing$", along(80)),
    (r"^Housing pin$", along(105)),
    (r"^type_fa130 v2:1$", along(130)),
    (r"Turbo Straight v10:1/SG90 - Micro Servo 9g - Tower Pro v6:1$", (0, 0, -40)),
    # the upright at the back
    (r"^Component24:1$", (-60, 0, 0)),
]
