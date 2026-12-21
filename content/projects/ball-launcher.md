---
title: Automatic ball launcher
order: 5
description: A tennis-ball launcher designed for a client's dog, with a sensor interlock and a gentle launch speed, documented in a 23-sheet drawing package.
intro: A tennis-ball launcher designed around one client requirement: don't hurt the dog.
card: A tennis-ball launcher for a senior client's dog, designed with a sensor interlock and a gentle launch so it can't hurt him. I made the 23-sheet drawing package.
result: 23-sheet drawing package, shafts checked for static and fatigue loads
tags: CAD, Engineering drawings, Machine design
areas: Mechanical
picture: ../../assets/img/ball-launcher/isometric.jpg
---

::: facts
When: Fall 2022
Course: ME 3345, University of New Brunswick
Team: Four students
Status: Designed and drawn, never built
Tools: Autodesk Inventor
Drawings: [Full assembly (PDF)](../../assets/docs/ball-launcher/DESIGN_TOPLEVEL.pdf), [launch subassembly (PDF)](../../assets/docs/ball-launcher/LAUNCH_SUB.pdf)
:::

![The launcher modelled in Inventor: an aluminum-angle frame on locking casters, with the PVC ball path inside](../../assets/img/ball-launcher/isometric.jpg)

## The brief

Our client, a senior, couldn't give their dog, Rex, enough exercise in the winter. They wanted a device that would launch a tennis ball down a 44-foot hallway for Rex to chase, on its own, until he was tired. In follow-up questions they ranked safety well above function, and function well above looks. The hallway has breakables on the walls. We set the device's limits at a one-foot cube and 20 lb, easy for the client to move.

## The design

- **Launch mechanism.** We compared spinning flywheels, belts and a catapult arm. Two flywheels won: compact, with a repeatable trajectory. Each flywheel has its own DC motor, which took fewer parts than driving both from one motor through gears.
- **Safety interlock.** The ball rolls from a tray on the back down a PVC path, where a half-gear on a stepper motor holds it. One infrared motion sensor sees the ball arrive; a second watches the launch path. Only when the path is clear do the flywheels start, and the stopper lets the ball through one second later.
- **Launch speed as a second safeguard.** If the sensors failed, the ball would still be gentle: 5 m/s at 10° from 10 inches up, peaking about a foot off the floor, below a collie's head and well below anything on the walls. It flies about 5.5 ft, then bounces and rolls down the hall. That needs the flywheels at about 1300 RPM.
- **Frame and power.** 6061 aluminum angle, bolted rather than welded to keep cost down, with acrylic panels, on locking casters; 10.5 × 11.5 × 12.5 in, half an inch over our limit on the longest side. Four rechargeable D cells give about 500 launches, or it runs from the hallway outlet. An Arduino runs the sensors and motors.

[model: ../../assets/models/ball-launcher.glb | The launcher's Inventor model in 3D: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. The acrylic panels are drawn see-through so the flywheels, motors and ball path inside can be seen. Screws, nuts and washers are left out | view: -135deg 60deg]

![The launch mechanism inside the frame, from the design presentation](../../assets/img/ball-launcher/launch-section.jpg)

## Analysis

We checked that the flywheels would grip the ball and pull it in, and that they would then throw it, by comparing the friction force with the normal and inertial forces. We then selected the motors from the torque and speed needed. The flywheel shafts are 1045 steel, stepped from 12 to 8 mm. Static and fatigue safety factors are about 1.35 at the step and 1.05 at the clip groove, the weakest point. The key, bearings and shaft coupler were also checked.

## Drawings

The drawing package has 23 sheets: the full assembly with and without its panels, the frame, launch and stopper subassemblies, the flywheels, every frame member and sheet panel (with DXF files for cutting), both shafts, the stopper gear and the PVC parts.

![The launch subassembly sheet: flywheels, motors, shafts, bearings and clamps, with its parts list](../../assets/img/ball-launcher/launch-subassembly-drawing.png)

Two of the sheets: [the launch subassembly (PDF)](../../assets/docs/ball-launcher/LAUNCH_SUB.pdf) and [the full assembly (PDF)](../../assets/docs/ball-launcher/DESIGN_TOPLEVEL.pdf). A note on the full assembly sheet calls the panels polycarbonate, but the design uses acrylic.

## My role

I built the whole CAD model of the launcher in Inventor and made all 23 drawings in the package.

## Status

The launcher was designed but never built. We submitted the report, model and drawings in December 2022.

## Looking back

The clip groove on the flywheel shafts came out with a safety factor of about 1.05, which I wouldn't accept today: I'd move the retaining clip off the loaded section or size the shaft up there. I'd also want the feed path and the sensor interlock prototyped early, since the whole safety case rests on them working as designed.

## Skills

Mechanical design to a client brief, CAD in Inventor, engineering drawings, shaft, key and bearing sizing, static and fatigue analysis, safety-driven design.
