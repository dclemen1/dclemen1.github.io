---
title: Harvest fuel transporter
order: 4
description: A remote-controlled robot with a vacuum intake and a servo claw that placed 2nd of 8 in UNB's Harvest mechatronics competition.
intro: A remote-controlled robot that vacuums up its own cargo.
card: A remote-controlled robot that vacuums fuel cells (small balls) off the floor, drops them into a container it holds in a servo claw, and lifts the full container onto its base. Built with one teammate for a mechatronics competition; placed 2nd of 8.
result: 2nd of 8 teams
tags: Mechatronics, Embedded C, Competition
areas: Mechanical, Mechatronics
picture: ../../assets/img/fuel-transporter/lab-side.jpg
---

::: facts
When: Fall 2024
Course: ME 4683 Mechatronics Applications, University of New Brunswick
Team: Two students
Result: 2nd of 8 teams
Tools: dsPIC33CK microcontroller, C (MPLAB X IDE, XC-DSC compiler), FlySky radio control, 3D printing
Code: [github.com/dclemen1/Harvest-Fuel-Transporter](https://github.com/dclemen1/Harvest-Fuel-Transporter)
Report: [Final report (PDF)](https://github.com/dclemen1/Harvest-Fuel-Transporter/blob/main/docs/ME4683%20Milestone%204.pdf)
:::

![One full cycle in testing, sped up 2×: the transporter vacuums up fuel cells, carries the container to the base and lifts it onto the storage platform](../../assets/img/fuel-transporter/full-run-2x.mp4)

## The competition

"The Harvest" is a mechatronics competition at UNB that three courses share: electrical students build small rovers that unlock gates, and mechanical students build the vehicles that collect what is behind them. In ME 4683 my teammate, Sudhish Poojary, and I built a fuel transporter. Its job: gather fuel cells (small balls) off the arena floor, load them into a fuel container, and deliver the container to the storage platform in our base, starting inside a 20 × 20 cm box.

![The finished transporter in the lab](../../assets/img/fuel-transporter/lab-side.jpg)

## Strategy

Pick up one container, fill it with two cells as they are collected, then carry it home. Handling one container at a time kept the controls simple and the cells secure, at the cost of not hoarding cells.

## How it works

- **Vacuum intake.** Modelled on an automotive turbocharger: a motor spins an impeller that pulls air up a narrow pipe, so a fuel cell under the pipe's mouth is sucked up. A screw threaded into the pipe deflects the ball before it reaches the impeller, and it drops into a gate. A proximity sensor sees it there and a servo opens the gate, rolling the cell down a path into the container held in the claw. The first version was too big for the 20 × 20 cm footprint, so the impeller housing was halved and the gate made a separate part.
- **Claw and arm.** Two servos pinch the container below its lip. The claw sits on a two-servo arm, balanced by a counterweight, that lifts the container about 8.5 cm, high enough to clear the storage platform, and folds back inside the start box.
- **Drive and control.** Four TT gear motors (small hobby gear motors) on a 3D-printed chassis, driven from a FlySky transmitter. A dsPIC33CK microcontroller reads the radio receiver over iBUS, FlySky's serial link, turns the right stick's position into left and right motor power, and drives the five servos and the impeller. The firmware is in C (MPLAB X, XC-DSC).

[model: ../../assets/models/fuel-transporter.glb | Our final Fusion model of the transporter: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. The parts we designed have been coloured like the robot we built: yellow chassis, black intake, blue and green claw. The robot's white parts, such as the arm, are drawn grey so they stand out. The servos, gear motors and wheels are bought parts. The electronics and wiring aren't in the model, and the screws are left out | view: -45deg 65deg]

![Section through the vacuum intake's impeller housing, from the report: the impeller on its motor shaft](../../assets/img/fuel-transporter/turbo-cross-section.jpg)

## Competition and fixes

The transporter filled 3 to 4 containers a round and scored about 45 to 60 points, above the field average, finishing 2nd of 8 teams. Three problems came up, and each was fixed and retested:

- **Power.** The servos browned out because one motor driver board's built-in regulator powered both the microcontroller and five servos. Moving the servo board onto the impeller's regulator fixed it, but the battery then needed charging after every round; a separate supply per subsystem is the real fix.
- **Jammed intake.** On day two, cells stuck at the gate because the infrared sensor sat in their path. We changed the pipe angle and filed the gate interface, then passed 5 of 5 intake tests.
- **Claw tilt.** Driving both arm servos from one knob on the transmitter let the claw tip forward under load. We split them onto separate controls so the driver could hold the claw level, and it then passed 10 of 10 lift tests.

## My role

I designed the vacuum intake and the 3D-printed chassis, built the servo arm, worked out the logic that maps the transmitter's knobs to the arm servos, and wrote the final report. Sudhish Poojary built the servo claw and worked with me on the rest of the build. We wrote the firmware together, using the peripheral drivers from our instructor Dr. Yves Losier's course library, and ran and repaired the transporter through the competition.

## Status

Competed December 2024. The firmware, the final report and the build notes are on GitHub: [Harvest-Fuel-Transporter](https://github.com/dclemen1/Harvest-Fuel-Transporter).

## Skills

Mechatronic system design, embedded C on a dsPIC (PWM, UART, servo control), RC control mixing, design for 3D printing, debugging under competition pressure, test-and-fix iteration.
