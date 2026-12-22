---
title: Root Locus
order: 9
section: ai
description: A programming game that teaches feedback control, from on-off switching to the Smith predictor, through six species of dynamic plant.
intro: A programming game where farming is feedback control.
card: A farming game that introduces controls engineering. Players write Python-like scripts to keep six kinds of dynamic plant on their setpoints, working up from on-off switching to the Smith predictor.
result: Playable in the browser
tags: Control design, Simulation, JavaScript
areas: Controls, Software
picture: ../../assets/img/root-locus/game.png
---

::: facts
When: 2026 (personal project)
Built with: JavaScript (no build step), CodeMirror, KaTeX; balance simulations in Python
Code by: Claude (Anthropic's AI model), from my design and specifications
:::

![45 seconds of play at twice speed: a PID script grows a Springbean, and the scope shows its height overshoot once and settle on the setpoint](../../assets/img/root-locus/clip.mp4)

[embed: ../../play/root-locus/preview.html | Try it here: change a gain and press Run, or set kd to 0 and watch the plant overshoot and wilt. It runs in Chrome or Edge on a computer, and nothing is saved | poster: ../../assets/img/root-locus/preview-poster.webp]

## The idea

The player writes Python-like scripts that drive a bot, Lumen, around a plot of plants. Each one is a plant in the control-theory sense: a small dynamic system that only grows while the script holds its output near a setpoint. The script does that by setting the heater in the plant's box. I wanted a game that teaches control the way it is learned in practice: you reach for a new technique only after the old one has visibly failed.

## How it teaches

- **Six species, six control problems**, each shown in the scope pictures below.
- **21 lessons**, from on-off control through PID and the Smith predictor to stabilizing an unstable plant. Each one starts from a problem the player has already seen on the in-game scope.
- **Code speed is control quality.** Every operation costs time, so the length of the control loop is its sample time. Leaner code gives a better harvest.
- **A mastery rule.** Upgrades are paid for in top-grade harvests, and the grade is set so the next lesson can't be bought without using the last one.

![The game running a PID script: the script on the left, the bot at its plant on the right, and the scope below](../../assets/img/root-locus/game.png)

The scope for each species, running the game's own demo script for it:

![Lagwort, a first-order lag: proportional control with a bias brings it into its band](../../assets/img/root-locus/scope-lagwort.png)
![Brimcup, an integrator with a drifting load: PI holds the setpoint while the heat it needs drifts with the load](../../assets/img/root-locus/scope-brimcup.png)
![Droopbell, three lags with an unknown gain: a slow PI loop removes the offset that a bias can't](../../assets/img/root-locus/scope-droopbell.png)
![Springbean, an underdamped second-order plant: PID with derivative on the measurement, one overshoot and then settled](../../assets/img/root-locus/scope-springbean.png)
![Echovine, a lag with dead time: a Smith predictor, whose internal model (blue) runs ahead of the delayed measurement](../../assets/img/root-locus/scope-echovine.png)
![Teeterstalk, an unstable plant: a plain PD loop keeps it upright, but leaves it oscillating inside its band](../../assets/img/root-locus/scope-teeterstalk.png)

## Designed with simulation

The species were modelled in Python before any game code existed. The first simulation showed that integral action was a lesson in name only: on the early plants, proportional control with a bias beat PI. That is why the Droopbell exists. It has three lags in series and a gain that differs from plant to plant, so only integral action closes the gap. Later tests ran 40 plants per case in the real game engine to set prices and grades.

## Engineering

- An interpreter for a subset of Python, written in JavaScript, that charges game time for every operation.
- A deterministic simulation engine, so every run reproduces and the tests can pin exact numbers.
- 337 automated tests, run in headless Chrome.

## My role

I came up with the game and its central idea: control theory as the core mechanic of a programming game. I made most of the design decisions about how it plays and feels, including the learning path, heat as the input that drives every plant, and the bot's name, look and motion. I playtested it throughout. The code, lessons, Field Guide, art and sound were written by Claude, Anthropic's AI model, from written specifications, and each piece was reviewed and tested before it was merged.

## Status

Playable; the balance pass is in progress.

**[Play Root Locus in your browser](../../play/root-locus/index.html)** (Chrome or Edge on a computer). It saves your progress in your own browser and sends nothing anywhere.
