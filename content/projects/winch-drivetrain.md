---
title: Winch test bench: drivetrain characterization
short: Winch test bench
order: 1
description: How I characterized the drivetrain of my thesis winch: motor constants, friction, breakaway and backlash, each with its uncertainty, validated on runs the fit never saw.
intro: Measuring a winch drivetrain well enough to trust a model of it.
card: A test bench for my thesis winch, and the measurements behind its model: motor constants, friction, breakaway, backlash and dynamics, each with its uncertainty, checked against runs the fit never saw.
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

![The winch test bench. The 42 mm planetary DC motor stands on the blue worm gearbox, which turns the drum between the two aluminum arms. The absolute encoder is on the gearbox's output shaft, and the guide roller runs the length of the drum](../../assets/img/winch/bench.jpg)

![The drum and the guide roller seen square-on from the front, with a sling wound on the drum and the worm gearbox at the right](../../assets/img/winch/bench-front.jpg)

## Why a test bench

My thesis is about controlling a winch that raises and lowers a sensor package below an ocean buoy. A controller is only as good as the model it is designed on, so before any control work I needed a model of the winch's drivetrain that I could trust, and to know where it can't be trusted.

The bench is a dry version of the winch: a DC motor drives a drum through a 13:1 planetary gearbox and a 10:1 worm gear. An STM32 microcontroller runs the motor through an H-bridge with scripted test profiles, reads an absolute encoder on the worm output and a current and voltage sensor on the supply, and streams everything to a PC every 2 ms.

![Layout of the bench from above, with its parts: motor and coupler, worm gearbox, absolute encoder, drum, slip ring, bearings and supports](../../assets/img/winch/bench-layout.png)

## How I measured it

- **One stage at a time.** The drivetrain was tested as motor and planetary alone, then with the worm, then with the drum, so each stage's losses could be separated from the others.
- **A test for each property.** Constant-speed plateaus map friction against speed. Slow triangles find the breakaway torque. Chirps from 0.5 to 12 Hz excite the dynamics. Ramps and step sweeps were kept out of every fit and used only for validation.
- **Uncertainty on every number.** The motor and friction parameters were fitted with 95 % confidence intervals. Because the residuals are correlated in time, the intervals use Newey-West standard errors, which allow for that correlation, rather than textbook ones, which would have been too narrow.
- **Known sensor errors removed first.** The encoder has a periodic angle error of about ±0.15°, sixteen times per revolution. Left in, it biased the motor constants, so it was fitted and removed before anything else.

![A chirp test with a weight plate hanging from the sling, at real speed. The motion is small: a chirp is designed for the data, not the camera. And yes, the stand is a microwave](../../assets/img/winch/chirp-test.mp4)

## What I found

- **The motor constants are well determined.** The torque constant is 0.0293 N·m/A, repeatable to ±0.5 % between runs and days. The resistance is 0.74 Ω cold and 8 % higher warm, lower than the 1 Ω assumed when the bench was built. The motor driver adds a 17 ms delay.
- **The worm and drum dominate the losses.** Of about 25 mN·m of no-load friction at half speed, the motor and planetary account for 15 mN·m, the worm for 9 mN·m, and the drum's bearing and slip ring for about 1.5 mN·m. Most of the speed-dependent loss is in the worm.
- **Starting takes more than running.** With the drum fitted, breakaway torque is 1.4 to 2.1 times the running friction.
- **The worm holds the load with the power off.** Pulling on the drum through a scale, it took the equivalent of 13 to 45 kg hanging on the drum before the worm slipped.
- **Smaller effects, still measurable.** A drum resonance at 6.2 to 6.5 Hz, and a drum imbalance of about 50 g at 10 cm, visible as a once-per-revolution ripple in the motor current.

![Friction at the motor shaft against motor speed, for each stage of the drivetrain in both directions, from constant-speed plateaus, with linear fits](../../assets/img/winch/friction-map.png)

![Frequency response of the motor and worm from 0.5-12 Hz chirps, three runs. A model with a short pure delay and one pole, fitted to speed and current together, matches both; a first-order model without the delay (dashed) misses the phase](../../assets/img/winch/chirp-bode.png)

## Checking the model

Driven with the logged voltage, the identified model reproduces the motor speed within 1-2 % on runs it was never fitted to. A 20-sim model of the whole bench, built from these parameters, was then checked against 25 runs recorded on a different day: speed fits of 87-95 % (normalized fit) on ramps, steps and slow reversals, and steady speeds within 1.7 % on average. Above about 3 Hz it is only approximate, and I say so wherever it is used.

The validation also corrected the model. As first built, the 20-sim model rang after every stop and had a current limit the real driver doesn't have. Both were fixed on one day's data and confirmed on the other's.

![A step sweep held out of every fit: drum speed and motor current measured on the bench against the 20-sim model, driven by the same logged voltage. The bench current is plotted only on the steady plateaus, so the spikes at each step are the model's alone](../../assets/img/winch/twin-validation-stepsweep.png)

## What didn't hold up

The chirp data suggested almost no free play (backlash) between motor and drum, about 0.13°. Rocking the drum by hand between its stops, with the encoder logging, measured 2.7 to 2.9°: twenty times more. The direct measurement wins, and I corrected the earlier estimate. The same validation showed that no-load data can't pin down the worm's efficiency in each direction or the drivetrain's stiffness: very different values fit equally well. Those are reported as unknown, and the loaded tests are designed to measure them.

## What's next

Tests with a hanging weight and with the tether, to measure what no-load runs can't, then closed-loop depth control on the bench.

## My role

I inherited an early design for the bench and rebuilt most of it. I built it, ran every test on it, including the hand tests that overturned the free-play estimate, and checked every result against the hardware. I developed the firmware, the PC tools, the test plans and the analysis with Claude, Anthropic's AI model, and every number they produced traces back to a logged run.

## Skills

Test design, system identification, uncertainty quantification, model validation on held-out data, data acquisition on an STM32, Python, 20-sim, AI-assisted engineering with Claude (specifying the work, setting its limits and checking every result against the hardware), reporting negative results.
