---
title: Model predictive control of a DC motor
short: MPC of a DC motor
order: 2
description: System identification and model predictive control of a DC motor, from pseudo-random tests to a controller running in real time on hardware.
intro: From open-loop tests to a model predictive controller running on real hardware.
card: Identified a small DC motor from pseudo-random tests, then ran a model predictive controller on it in real time, with MATLAB in the loop and an Arduino as the I/O.
result: 90 % of a 200 RPM step in 0.21 s, no steady-state error
tags: System identification, MPC, MATLAB
areas: Mechatronics, Controls
picture: ../../assets/img/mpc/hardware-step.png
share: ../../assets/img/mpc/rig.jpg
---

::: facts
When: September - December 2025
Course: ME 6003 (graduate), University of New Brunswick
Result: 90 % of a 200 RPM step in 0.21 s, then held with no steady-state error
Hardware: Arduino, geared DC motor with encoder, L298N motor driver
Tools: MATLAB (System Identification app), Arduino C++
Code and data: [github.com/dclemen1/MPC-DC-Motor](https://github.com/dclemen1/MPC-DC-Motor)
:::

![The MPC on the real motor, sampling every 10 ms: a step from rest to 200 RPM, measured speed against the setpoint (top) and the command sent to the motor (bottom)](../../assets/img/mpc/hardware-step.png)

## The project

A term project in three stages: model a small DC motor and control it with a PI controller, design a model predictive controller (MPC) in simulation, then identify the motor properly and run the MPC on it.

![The rig: the geared DC motor and encoder in a printed mount (right) and the motor driver board (left). The Arduino is out of frame](../../assets/img/mpc/rig.jpg)

## A first model and a PI controller

Step tests from 10 to 100 % PWM gave a first-order model: about 1.22 RPM per PWM count, with a time constant that fell from 0.2 s at low speed to 0.09 s at full speed, a first sign that the motor isn't quite linear. I tuned a PI controller for 10 % overshoot and a 0.3 s settling time, and added anti-windup for when the PWM saturates.

## MPC in simulation

I followed Wang's formulation (*Model Predictive Control System Design and Implementation Using MATLAB*), where the controller chooses changes in the input, which gives it integral action. I varied the horizons and the weight on control effort in simulation to see what each one does before touching hardware.

## Identifying the motor properly

- **Test signal.** About 100 s of pseudo-random PWM between full reverse and full forward. One recording trained the models; a second one validated them.
- **Model choice.** I chose a two-pole transfer function, *G*(*s*) = 204.6 / (*s*<sup>2</sup> + 28.73 *s* + 164.7). A state-space model with a disturbance term fit best, but my controller had no disturbance model. The candidates fit the validation recording at 94-95 %, and the steady-state gain of 1.24 RPM per PWM count agrees with the first step tests.
- **A timing bug.** My first models were poor because I assumed a 20 ms sample time, when the real interval was 2 to 5 ms and irregular. Using the actual timestamps fixed them.

![Motor speed on the validation recording against the candidate models, with their fit percentages](../../assets/img/mpc/identification-validation.png)

## The controller on hardware

- **Result.** From rest to 200 RPM, the motor reached 90 % of the setpoint in 0.21 s and was within 5 % by 0.24 s, then held 200 RPM with no steady-state error. From 1 s on, the speed varied by 1.3 RPM (one standard deviation) and dipped at most 5.4 RPM below the setpoint.
- **How it runs.** Every 10 ms the Arduino sends the measured speed, MATLAB computes the control move, and the Arduino applies it. An observer estimates the states the encoder doesn't measure.
- **Tuning.** A 30-step prediction horizon, an 8-step control horizon and an effort weight of 0.25: deliberately on the fast side, accepting some jitter.
- **Tests.** Steps, ramps, sines, a chirp, a triangle wave and combinations of them, up to 200 RPM.

![A harder setpoint on the real motor, a sine multiplied by a chirp plus a triangle wave: measured speed against the setpoint (top) and the command (bottom)](../../assets/img/mpc/hardware-tracking.png)

## My role

I built the rig, wrote the Arduino and MATLAB code with help from AI tools, ran the tests, identified the model and tuned the controller.
