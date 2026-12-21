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
Tools: Autodesk Fusion, 3D printing, load cells, ESP32
:::

![The final assembly, rendered in Fusion: the finger and thumb units around the electronics enclosure, each piston with a sliding potentiometer alongside it](../../assets/img/hfm/assembly.jpg)

## The problem

UNB's Institute of Biomedical Engineering (IBME) builds pattern-recognition models that control prosthetic hands from forearm muscle signals (electromyography, EMG). Those signals change with finger position and with how hard the muscles work, so the institute needed ground-truth data: the force and position of each finger while EMG is recorded. Our team of four (two mechanical, two electrical) designed and built that device over two terms, with IBME as the client.

## How it works

- **A passive hydraulic resistance for each finger and the thumb.** Each digit pushes a piston through a cylinder made from PEX pipe, sealed with nitrile O-rings. The fluid is forced through a shared manifold block, so the finger feels a purely viscous force: the faster it moves, the harder it pushes back. Five of these hydraulic units sit side by side.
- **Adjustable difficulty.** A rotary valve in the manifold restricts the flow to give three repeatable resistance settings, without taking anything apart.
- **Force and position sensing.** A load cell between a finger brace and each piston measures force in flexion and extension, moving or held still (isometric). A linear sliding potentiometer mounted directly to each piston measures its position, which the software turns into percent of range of motion (%ROM).
- **Electronics.** A custom PCB completes each load cell's bridge, amplifies it about 3600 times and low-pass filters it at 16 Hz. An ESP32 Feather samples all ten channels at 100 Hz and sends them over Bluetooth Low Energy to a PC program that logs to CSV and plots force against time. It runs from a 900 mAh LiPo, sized for more than four hours of recording.
- **Size.** The hand unit is 165 × 140 × 119 mm and is strapped to the palm, leaving the forearm free for the EMG electrodes.

[model: ../../assets/models/hfm.glb | The assembly as we built it, from our Fusion model: drag to turn it, scroll or pinch to zoom, and press Explode to take it apart. The parts are recoloured to tell them apart (white PEX cylinders, blue manifold blocks, orange rotary valves), and the screws and nuts are left out | view: 45deg 70deg]

![One finger's hydraulic unit, exploded: the piston (machined aluminum head, two nitrile O-rings, PLA rod) slides in a ½ in PEX cylinder that plugs into the manifold block, with the sliding potentiometer clipped to the piston rod. The manifold block is 3D-printed PLA, drawn grey only to make it easy to see. From our symposium slides](../../assets/img/hfm/piston-exploded.png)

![One finger unit cut down its centre in our Fusion model, with the base enlarged on the right: two ½ in PEX cylinders, each with an aluminum piston head and O-rings, plug into the manifold block, which joins them at the bottom. The rotary valve runs across the block beneath both cylinders, with its valve stop on the left](../../assets/img/hfm/finger-section.png)

![The manifold block, cut away, and the rotary valve that sets the resistance, exploded: a PLA valve with nitrile O-rings turning inside a ¾ in PEX sleeve, held by a valve stop marked with its settings. The manifold block and valve stop are 3D-printed PLA, drawn grey only to make them easy to see. From our symposium slides](../../assets/img/hfm/manifold-valve-section.png)

![Fitting the device to a hand at the UNB Design Symposium, April 2025, with the live force plot on the screen behind. Photo: UNB Media Services](../../assets/img/hfm/symposium-fitting.jpg)
![Me with the finished prototype at the symposium. Photo: UNB Media Services](../../assets/img/hfm/symposium-close.jpg)

## Testing, and what failed

Position measurement was repeatable to within 0.26 % of the finger's range of motion over five trials (the requirement was ±5 %). I ran the maximum isometric loading test: hanging weights from a finger attachment in 11 N steps and measuring the deflection. The finger unit returned to its original position up to 44 N, but deformed permanently at 55 N, short of the 75 N requirement. The failure was in the 3D-printed PLA piston rod, at the pin holes where its cross-section is smallest. We recommended machining the piston rods and the manifold blocks from aluminum: the rods to carry the load, and the manifold blocks to keep their seal at higher pressures, where the 3D-printed manifold leaked. We modelled a finger unit redesigned that way.

![One finger unit redesigned for machining, from our Fusion model: the manifold block (bottom) and the piston rod (above the cylinders) were to be machined from aluminum instead of 3D printed](../../assets/img/hfm/machined-unit.jpg)

## My role

I led the mechanical design of the mechanism: the hydraulic cylinders and pistons, the manifold and rotary valve, and how the force and position sensors mount to them. I wrote most of the mechanism section of the final design document and shared the structure, actuator and sensor sections with Philippe Belzile. I ran the isometric loading test and wrote it up, wrote the recommendation to machine the piston rods, and contributed to the bill of materials and the data-rate calculation. I modelled every part of the device in Fusion except the finger attachment loops, in a Fusion project I set up. Hailey Holland and Trevor Standen designed the PCB, the firmware, the PC software and the GUI.

## Status

Prototype completed and presented at the UNB Design Symposium in April 2025, then delivered to our client, UNB's Institute of Biomedical Engineering.

## Skills

Mechanical design for a medical-research client, hydraulic and fluid-power design, sensor integration (load cells, potentiometers), CAD in Fusion, design for 3D printing and machining, test planning and failure analysis, requirements-driven design.
