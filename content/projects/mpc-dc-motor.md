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
Code: [github.com/dclemen1/MPC-DC-Motor](https://github.com/dclemen1/MPC-DC-Motor)
:::

![The MPC on the real motor, sampling every 10 ms: a step from rest to 200 RPM, measured speed against the setpoint (top) and the command sent to the motor (bottom)](../../assets/img/mpc/hardware-step.png)

## The project

A term-long controls project in three stages, each presented to the class: model a small DC motor and control it with a PI controller; design a model predictive controller (MPC) and test it in simulation; then identify the motor properly and run the MPC on it.

![The rig: the geared DC motor and its encoder in a printed mount (right), the L298N H-bridge driver board (left) and the barrel-jack power input. The Arduino that reads the encoder and sets the PWM is off to the side](../../assets/img/mpc/rig.jpg)

## A first model and a PI controller

Open-loop step tests from 10 to 100 % PWM gave a first-order model: about 1.22 RPM per PWM count, with a time constant that fell from 0.2 s at low speed to 0.09 s at full speed, a first sign that the motor isn't quite linear. I tuned a PI controller for 10 % overshoot and a 0.3 s settling time, then fixed integrator windup at the PWM limits by unwinding the integral whenever the output saturates in the direction of the error.

## MPC in simulation

Following Wang's formulation (*Model Predictive Control System Design and Implementation Using MATLAB*), the plant is augmented with an integrator, so the controller chooses changes in the input rather than the input itself. I simulated step, ramp and sine setpoints while varying the prediction horizon, the control horizon and the weight on control effort, to see what each one does before touching hardware.

## Identifying the motor properly

- **Test signal.** The Arduino drove the motor with pseudo-random PWM between full reverse and full forward, each level held for 0.5 to 1 s, for about 100 s. MATLAB logged time, speed and command over serial. One recording trained the models; a second one validated them.
- **Model choice.** In MATLAB's System Identification app the best fit was a state-space model with a disturbance term, but my controller had no disturbance model, so I chose the next best: a two-pole transfer function (on the validation recording the candidate models fit at 94-95 %), *G*(*s*) = 204.6 / (*s*<sup>2</sup> + 28.73 *s* + 164.7), with poles at about −7.9 and −20.8 rad/s. Its steady-state gain, 1.24 RPM per PWM count, agrees with the 1.22 from the first step tests.
- **A timing bug.** My first models were poor because I assumed a 20 ms sample time, when the real interval was 2 to 5 ms and irregular. Once the logs used the actual timestamps, the models fit well.

![Motor speed on the validation recording against the outputs of the candidate models, with their fit percentages, in MATLAB's System Identification app](../../assets/img/mpc/identification-validation.png)

## The controller on hardware

- **Architecture.** MATLAB ran the controller; the Arduino was a simple I/O device. Every 10 ms the Arduino sent the measured speed, MATLAB computed the control move, clamped it to the PWM limits and sent it back, and the Arduino applied it. An observer estimated the states the encoder doesn't measure.
- **Tuning.** A longer prediction horizon reduced overshoot, with diminishing returns and more computation. A longer control horizon made the controller more aggressive, with more overshoot and jitter. A heavier weight on control effort, or slower observer poles, made it slower and smoother. The final choice was a 30-step prediction horizon, an 8-step control horizon, an effort weight of 0.25 and observer poles at 0.85, 0.9 and 0.95: deliberately on the fast side, accepting some jitter.
- **Tests.** Steps, ramps, sines, a chirp, a smooth sigmoid, a triangle wave, superimposed sines and random steps, up to 200 RPM.
- **Result.** On a step from rest to 200 RPM, the motor reached 90 % of the setpoint in 0.21 s and was within 5 % by 0.24 s, then held 200 RPM with no steady-state error. From 1 s on, the speed varied by 1.3 RPM (one standard deviation), and its largest dip was 5.4 RPM below the setpoint.

![A harder setpoint on the real motor, a sine multiplied by a chirp plus a triangle wave, dipping below zero: measured speed against the setpoint (top) and the command (bottom)](../../assets/img/mpc/hardware-tracking.png)

## My role

I built the rig, wrote the Arduino and MATLAB code with help from AI tools, ran the tests, identified the model and tuned the controller.

## Code and data

The MATLAB and Arduino code, both identification recordings, the System Identification session and the plots are on GitHub: [dclemen1/MPC-DC-Motor](https://github.com/dclemen1/MPC-DC-Motor).

## Skills

System identification, model predictive control, observer design, PI control with anti-windup, MATLAB, Arduino, real-time serial communication.
