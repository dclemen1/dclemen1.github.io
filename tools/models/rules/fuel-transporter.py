# Fuel transporter (Fusion "Chasis 2 v24"), glTF world mm, Y up; the wheels' axles run along Z.
# The yellow chassis is one body and stays put. The black intake tube is one body with the cup under
# the claw, so it stays too; the fan and its motor slide out along the tube's axis.
AXIS = (0.67, 0.71, -0.22)  # up the intake tube, from the chassis to the fan
along = lambda d: tuple(round(a * d) for a in AXIS)
RULES = [
    # wheels and their gear motors, straight out along the axles
    (r"^Wheel v1:1$", (0, 0, 60)),
    (r"^Wheel v1\(Mirror\) \(1\):1$", (0, 0, 60)),
    (r"^Wheel v1\(Mirror\):1$", (0, 0, -60)),
    (r"^Wheel v1\(Mirror\)\(Mirror\):1$", (0, 0, -60)),
    (r"^GearedMotor 3-6V v2:1$", (0, 0, 30)),
    (r"^GearedMotor 3-6V v2\(Mirror\) \(1\):1$", (0, 0, 30)),
    (r"^GearedMotor 3-6V v2\(Mirror\):1$", (0, 0, -30)),
    (r"^GearedMotor 3-6V v2\(Mirror\)\(Mirror\):1$", (0, 0, -30)),
    # the arm lifts off its bracket; the claw comes forward off the arm, and the two arm plates part
    (r"^Arm Bracket:1$", (0, 45, 0)),
    (r"^ArmFinal v53:1$", (0, 95, 0)),
    (r"^grippler base bottom v77:1$", (55, 0, 0)),
    (r"^Arm:1$", (0, 0, -30)),
    (r"^RightArm:1$", (0, 0, 30)),
    # the intake: fan and motor out along the tube, servo housing and servo off its side
    (r"^Turbo 5cm NEW v2:1$", along(60)),
    (r"^type_fa130 v2:1$", along(115)),
    (r"^ServoHousing:1$", (0, 0, -30)),
    (r"^SG90 - Micro Servo 9g - Tower Pro v6:1$", (0, 0, -30)),
    # the upright at the back
    (r"^Component24:1$", (-60, 0, 0)),
]
