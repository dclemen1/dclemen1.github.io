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

Our client, a senior, couldn't give their dog, Rex, enough exercise in the winter. They wanted a device that would launch a tennis ball down a 44-foot hallway, on its own, until Rex was tired. They ranked safety well above function, and function well above looks. We set the limits at a one-foot cube and 20 lb, so it would be easy to move.

## The design

- **Launch mechanism.** Two spinning flywheels, each with its own DC motor. We chose them over belts and a catapult arm because they are compact and throw the same way every time.
- **Safety interlock.** A stopper holds the ball until an infrared motion sensor shows the launch path is clear. Only then do the flywheels start, and the ball is let through one second later.
- **A gentle launch.** If the sensors failed, the ball would still leave at only 5 m/s and peak about a foot off the floor, below a collie's head. It flies about 5.5 ft, then bounces and rolls down the hall.
- **Frame and power.** Bolted 6061 aluminum angle with acrylic panels, on locking casters. It measures 10.5 × 11.5 × 12.5 in, half an inch over our limit on the longest side. Four rechargeable D cells give about 500 launches.

[model: ../../assets/models/ball-launcher.glb | The launcher in 3D: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. Panels are drawn see-through; screws, nuts and washers are left out | view: -135deg 60deg]

![The launch mechanism inside the frame, from the design presentation](../../assets/img/ball-launcher/launch-section.jpg)

## Analysis

We checked that the flywheels would grip the ball and throw it, then chose motors from the torque and speed needed. The flywheel shafts are 1045 steel, stepped from 12 to 8 mm. Their static and fatigue safety factors are about 1.35 at the step and 1.05 at the clip groove, the weakest point. We also checked the key, bearings and shaft coupler.

## Drawings

The package has 23 sheets: assemblies, subassemblies, every frame member and panel (with DXF files for cutting), the shafts, the stopper gear and the PVC parts. Two of them are linked at the top of the page. A note on the full assembly sheet calls the panels polycarbonate, but the design uses acrylic.

![The launch subassembly sheet: flywheels, motors, shafts, bearings and clamps, with its parts list](../../assets/img/ball-launcher/launch-subassembly-drawing.png)

## My role

I built the whole CAD model in Inventor and made all 23 drawings.

## Looking back

I wouldn't accept a safety factor of 1.05 today: I'd move the retaining clip off the loaded section or size the shaft up there. I'd also prototype the feed path and sensor interlock early, since the safety case rests on them.
