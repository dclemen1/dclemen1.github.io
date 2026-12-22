---
title: Harvest fuel transporter
order: 4
description: A remote-controlled robot with a vacuum intake and a servo claw that placed 2nd of 8 in UNB's Harvest mechatronics competition.
intro: A remote-controlled robot that vacuums up its own cargo.
card: A remote-controlled robot that vacuums small balls off the floor into a container, then lifts the full container onto its base. Built with one teammate for a mechatronics competition.
result: 2nd of 8 teams
tags: Mechatronics, Embedded C, Competition
areas: Mechanical, Mechatronics
picture: ../../assets/img/fuel-transporter/lab-side.jpg
---

::: facts
When: Fall 2024 (competed in December)
Course: ME 4683 Mechatronics Applications, University of New Brunswick
Team: Two students
Result: 2nd of 8 teams
Tools: dsPIC33CK microcontroller, C (MPLAB X IDE, XC-DSC compiler), FlySky radio control, 3D printing
Code: [github.com/dclemen1/Harvest-Fuel-Transporter](https://github.com/dclemen1/Harvest-Fuel-Transporter)
Report: [Final report (PDF)](https://github.com/dclemen1/Harvest-Fuel-Transporter/blob/main/docs/ME4683%20Milestone%204.pdf)
:::

![One full cycle in testing, sped up 2×: the transporter vacuums up fuel cells, carries the container to the base and lifts it onto the storage platform](../../assets/img/fuel-transporter/full-run-2x.mp4)

## The competition

In UNB's "The Harvest" competition, electrical students build small rovers that unlock gates, and mechanical students build the vehicles that collect what is behind them. My teammate, Sudhish Poojary, and I built a fuel transporter. It had to gather fuel cells (small balls) off the floor, load them into a container and deliver it to a platform in our base, starting inside a 20 × 20 cm box.

![The finished transporter in the lab](../../assets/img/fuel-transporter/lab-side.jpg)

## Strategy

Fill one container with two cells, then carry it home. Handling one container at a time kept the controls simple and the cells secure.

## How it works

- **Vacuum intake.** Modelled on an automotive turbocharger: an impeller pulls air up a narrow pipe and sucks up the fuel cell under it. A screw in the pipe deflects the ball before it reaches the impeller, and it drops into a gate. A proximity sensor sees it there, and a servo opens the gate to let it roll into the container.
- **Claw and arm.** Two servos pinch the container below its lip. A two-servo arm with a counterweight lifts it about 8.5 cm, clear of the platform, and folds back inside the start box.
- **Drive and control.** Four hobby gear motors on a 3D-printed chassis, driven from a FlySky transmitter. A dsPIC33CK microcontroller reads the radio receiver, mixes the stick position into left and right motor power, and runs the five servos and the impeller.

[model: ../../assets/models/fuel-transporter.glb | Our final Fusion model: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. The electronics, wiring and screws are left out | view: -45deg 65deg]

![Section through the vacuum intake's impeller housing, from the report: the impeller on its motor shaft](../../assets/img/fuel-transporter/turbo-cross-section.jpg)

## Competition and fixes

The transporter filled 3 to 4 containers a round and scored about 45 to 60 points, above the field average, finishing 2nd of 8 teams. We fixed and retested three problems:

- **Power.** The servos browned out because one regulator powered both the microcontroller and five servos. Moving the servos to another regulator fixed it, but the battery then needed charging after every round. The real fix is a separate supply per subsystem.
- **Jammed intake.** On day two, cells stuck at the gate because the infrared sensor sat in their path. We changed the pipe angle and filed the gate, then passed 5 of 5 intake tests.
- **Claw tilt.** One knob drove both arm servos, so the claw tipped forward under load. With separate controls the driver could hold it level, and it passed 10 of 10 lift tests.

## My role

I designed the vacuum intake and the 3D-printed chassis, built the servo arm, worked out how the transmitter's knobs control it, and wrote the final report. Sudhish Poojary built the servo claw and worked with me on the rest of the build. We wrote the firmware together, using peripheral drivers from our instructor Dr. Yves Losier's course library.
