---
title: Hand force manipulandum
order: 3
description: A hand-held device that measures each finger's force and position against a tunable hydraulic resistance, built for UNB's Institute of Biomedical Engineering.
intro: Measuring finger forces for prosthesis research.
card: A hand-held device for UNB's Institute of Biomedical Engineering that measures each finger's force and position against a tunable hydraulic resistance, and streams the data over Bluetooth to a PC. Senior design capstone; I led the mechanism.
result: Position repeatable to 0.26 % (spec ±5 %); delivered to the client
tags: Mechanical design, Hydraulics, Sensors, Testing
areas: Mechanical, Testing
picture: ../../assets/img/hfm/assembly.jpg
---

::: facts
When: September 2024 - April 2025
Course: ENGG 4000 Senior Design, University of New Brunswick
Client: UNB Institute of Biomedical Engineering
Team: Four students: two mechanical, two electrical
Result: Position repeatable to 0.26 % of range (requirement ±5 %); prototype delivered to the client
Size: 165 × 140 × 119 mm, strapped to the palm
Electronics: Custom PCB (about 3600× load-cell gain, 16 Hz low-pass filter); ESP32 Feather sampling ten channels at 100 Hz; 900 mAh LiPo, sized for more than four hours
Tools: Autodesk Fusion, 3D printing
:::

![The final assembly, rendered in Fusion: the finger and thumb units around the electronics enclosure, each piston with a sliding potentiometer alongside it](../../assets/img/hfm/assembly.jpg)

## The problem

UNB's Institute of Biomedical Engineering (IBME) builds models that control prosthetic hands from forearm muscle signals (electromyography, EMG). Those signals change with finger position and effort, so IBME needed the force and position of each finger recorded alongside the EMG. Our team of four designed and built the device over two terms.

## How it works

- **Hydraulic resistance.** Each finger and the thumb pushes a piston through a PEX cylinder, forcing fluid through a manifold block. The faster the finger moves, the harder it pushes back.
- **Adjustable difficulty.** A rotary valve in the manifold gives three repeatable resistance settings, without taking anything apart.
- **Force and position sensing.** A load cell between the finger brace and each piston measures force in both directions, moving or held still. A sliding potentiometer on the piston measures position.
- **Data.** The readings go over Bluetooth to a PC program that logs them and plots force against time. The forearm stays free for the EMG electrodes.

[model: ../../assets/models/hfm.glb | The assembly in 3D: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. The parts are recoloured (white cylinders, blue manifold blocks, orange rotary valves), and the screws and nuts are left out | view: 45deg 70deg]

![One finger's hydraulic unit, exploded: a piston with an aluminum head and O-rings slides in a PEX cylinder, with a sliding potentiometer clipped to its rod](../../assets/img/hfm/piston-exploded.png)

![One finger unit cut down its centre: the manifold block joins the two cylinders at the bottom, and the rotary valve runs across beneath them](../../assets/img/hfm/finger-section.png)

![The manifold block, cut away, and the rotary valve that sets the resistance. Both are 3D-printed PLA](../../assets/img/hfm/manifold-valve-section.png)

![Fitting the device to a hand at the UNB Design Symposium, April 2025, with the live force plot on the screen behind. Photo: UNB Media Services](../../assets/img/hfm/symposium-fitting.jpg)
![Me with the finished prototype at the symposium. Photo: UNB Media Services](../../assets/img/hfm/symposium-close.jpg)

## Testing, and what failed

Position was repeatable to within 0.26 % of the finger's range of motion over five trials (the requirement was ±5 %).

I ran the maximum loading test, hanging weights from a finger attachment in 11 N steps. The finger unit recovered fully up to 44 N but deformed permanently at 55 N, short of the 75 N requirement. The 3D-printed piston rod failed at its pin holes, where its cross-section is smallest.

We recommended machining the piston rods from aluminum to carry the load, and the manifold blocks too, because the printed manifold leaked at higher pressures. We modelled a finger unit redesigned that way.

![The redesigned finger unit: the manifold block (bottom) and piston rod (above the cylinders) were to be machined from aluminum](../../assets/img/hfm/machined-unit.jpg)

## My role

I led the mechanical design of the mechanism: the hydraulic cylinders and pistons, the manifold and rotary valve, and the sensor mounts. I modelled every part in Fusion except the finger attachment loops, ran the loading test, and wrote the recommendation to machine the piston rods. Philippe Belzile and I shared the structure, actuator and sensor sections of the design document. Hailey Holland and Trevor Standen designed the PCB, the firmware, the PC software and the GUI.
