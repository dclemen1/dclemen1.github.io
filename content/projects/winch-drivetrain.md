---
title: Winch test bench: drivetrain characterization
short: Winch test bench
order: 1
description: How I characterized the drivetrain of my thesis winch: motor constants, friction, breakaway and backlash, each with its uncertainty, validated on runs the fit never saw.
intro: Measuring a winch drivetrain well enough to trust a model of it.
card: A test bench for my thesis winch, and the measurements behind its model: motor constants, friction, backlash and dynamics, checked against runs the fit never saw.
result: Model matches unseen runs within 1-2 % in speed
tags: System identification, Test & validation, Python
areas: Mechatronics, Controls, Testing
picture: ../../assets/img/winch/bench.jpg
---

::: facts
When: August 2026 - present
Context: MScE thesis, University of New Brunswick
Result: Drivetrain model reproduces motor speed within 1-2 % on runs it was never fitted to; torque constant repeatable to ±0.5 %
Paper: [Bond graph model of the winch, CAOS 2026 (IEEE)](https://doi.org/10.1109/CAOS69069.2026.11666346)
Hardware: DC motor, 13:1 planetary gearbox, 10:1 worm gearbox, drum; STM32F103 microcontroller, AMT22 absolute encoder, INA260 current and voltage sensor
Tools: C on STM32, Python, 20-sim
:::

![The winch test bench: the DC motor stands on the blue worm gearbox, which turns the drum between the two aluminum arms](../../assets/img/winch/bench.jpg)

![The drum and guide roller from the front, with a sling wound on the drum](../../assets/img/winch/bench-front.jpg)

## Why a test bench

My thesis is about controlling a winch that raises and lowers a sensor package below an ocean buoy. A controller is only as good as the model it is designed on, so first I needed a model of the drivetrain I could trust, and to know where it can't be trusted.

The bench is a dry version of the winch: a DC motor drives a drum through a 13:1 planetary gearbox and a 10:1 worm gear. An STM32 microcontroller runs scripted test profiles, reads the encoder and the current and voltage sensor, and streams everything to a PC every 2 ms.

![The bench from above, with its parts labelled](../../assets/img/winch/bench-layout.png)

## How I measured it

- **One stage at a time.** I tested the motor and planetary alone, then with the worm, then with the drum, to separate each stage's losses.
- **A test for each property.** Constant speeds map friction, slow triangles find the breakaway torque, and chirps from 0.5 to 12 Hz excite the dynamics. Ramps and step sweeps were kept out of every fit and used only for validation.
- **Uncertainty on the fits.** The motor and friction parameters have 95 % confidence intervals, using Newey-West standard errors because the residuals are correlated in time.
- **Known sensor errors removed first.** The encoder has a periodic angle error of about ±0.15° that biased the motor constants, so I fitted and removed it before anything else.

![A chirp test with a weight plate hanging from the sling, at real speed. And yes, the stand is a microwave](../../assets/img/winch/chirp-test.mp4)

## What I found

- **The motor constants are well determined.** The torque constant is 0.0293 N·m/A, repeatable to ±0.5 % between runs and days. The resistance is 0.74 Ω cold, lower than the 1 Ω assumed when the bench was built.
- **The motor and worm dominate the losses.** Of about 25 mN·m of no-load friction at half speed, the motor and planetary account for 15 mN·m, the worm for 9 mN·m, and the drum's bearing and slip ring for about 1.5 mN·m.
- **Starting takes more than running.** With the drum fitted, breakaway torque is 1.4 to 2.1 times the running friction.
- **The worm holds a resting load with the power off, up to a point.** It took the equivalent of 13 to 45 kg hanging on the drum before the worm slipped. Once it is turning, about 13 kg keeps it going, so a heavier load that is already moving would keep running out.

![Friction against motor speed for each stage of the drivetrain, in both directions, with linear fits](../../assets/img/winch/friction-map.png)

![Frequency response of the motor and worm from three chirp runs. A model with a short delay and one pole matches; without the delay (dashed) it misses the phase](../../assets/img/winch/chirp-bode.png)

## Checking the model

Driven with the logged voltage, the identified model reproduces the motor speed within 1-2 % on runs it was never fitted to. I then checked a 20-sim model of the whole bench against 25 runs from a different day: speed fits of 87-95 % on ramps, steps and slow reversals, and steady speeds within 1.7 % on average. Above about 3 Hz it is only approximate.

The validation also corrected the model. As first built, it rang after every stop and had a current limit the real driver doesn't have. Both were fixed on one day's data and confirmed on the other's.

![A step sweep held out of every fit: bench against 20-sim model. The bench current is plotted only on the steady plateaus, so the spikes at each step are the model's alone](../../assets/img/winch/twin-validation-stepsweep.png)

## What didn't hold up

The chirp data suggested almost no free play (backlash) between motor and drum, about 0.13°. Rocking the drum by hand between its stops measured 2.7 to 2.9°, twenty times more, so I corrected the earlier estimate.

No-load data also can't pin down the worm's efficiency in each direction or the drivetrain's stiffness: very different values fit equally well. I report those as unknown, and the loaded tests are designed to measure them.

## What's next

Loaded tests, to measure what no-load runs can't. The first runs, lifting and lowering a 4.5 kg weight, are done and being analysed. More weights and the tether come next, then closed-loop depth control on the bench.

## My role

I inherited an early design for the bench, rebuilt most of it, and ran every test on it. I developed the firmware, the PC tools, the test plans and the analysis with Claude, Anthropic's AI model. I checked every result against the hardware, and every number traces back to a logged run.
