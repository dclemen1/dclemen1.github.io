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

![45 seconds of play at twice speed: a PID script sows a Springbean, and the scope shows its height rise, overshoot once and settle on the setpoint while the plant grows. It is harvested with a grade of 0.81, above the 0.75 a prime (top-grade harvest) needs, and the script sows the next one](../../assets/img/root-locus/clip.mp4)

[embed: ../../play/root-locus/preview.html | Try it here: a short PID script holds a Springbean on its setpoint. Change a gain and press Run to see the scope change, or set kd to 0 and watch it overshoot and wilt. It runs in Chrome or Edge on a computer, and nothing is saved | poster: ../../assets/img/root-locus/preview-poster.webp]

## The idea

In Root Locus the player writes Python-like scripts that drive a bot, Lumen, around a plot of plants. Each plant is a plant in the control-theory sense: a small dynamic system that only grows while the script holds its output near a setpoint. Harvests pay for new language features, a faster clock, a bigger plot and harder species. I wanted a game that teaches control the way it is learned in practice: you reach for a new technique only after the old one has visibly failed.

## How it teaches

- **Six species, six control problems:** Lagwort, a first-order lag; Brimcup, an integrator with a drifting load; Droopbell, three lags in series with an unknown gain; Springbean, an underdamped second-order system; Echovine, a lag with dead time; and Teeterstalk, an unstable plant.
- **21 lessons**, from open loop and on-off control through proportional control, bias, integral action, windup, derivative action and the Smith predictor, to stabilizing an unstable plant. Each lesson starts from a problem the player has already seen on the in-game scope.
- **Code speed is control quality.** Every operation in the scripting language costs ticks, and the bot runs a fixed number of ticks per second, so the length of the control loop is its sample time. Leaner code or a clock upgrade gives a better harvest.
- **A mastery rule.** Each upgrade is paid for in top-grade harvests ("primes") of the species before it. The prime threshold sits between what the new technique earns and what the one below it earns, so the next lesson can't be bought without using the last one.

![The game running a PID script on a Springbean: the script on the left, the bot at its plant on the right, and the scope below showing the plant's height settling on its setpoint](../../assets/img/root-locus/game.png)

The scope for each species, running the game's own demo script for it:

![Lagwort, a first-order lag: proportional control with a bias brings it into its band](../../assets/img/root-locus/scope-lagwort.png)
![Brimcup, an integrator with a drifting load: PI holds the setpoint while the heat it needs drifts with the load](../../assets/img/root-locus/scope-brimcup.png)
![Droopbell, three lags with an unknown gain: a slow PI loop removes the offset that a bias can't](../../assets/img/root-locus/scope-droopbell.png)
![Springbean, an underdamped second-order plant: PID with derivative on the measurement, one overshoot and then settled](../../assets/img/root-locus/scope-springbean.png)
![Echovine, a lag with dead time: a Smith predictor, whose internal model (blue) runs ahead of the delayed measurement](../../assets/img/root-locus/scope-echovine.png)
![Teeterstalk, an unstable plant: a plain PD loop keeps it upright, but leaves it oscillating inside its band](../../assets/img/root-locus/scope-teeterstalk.png)

## Designed with simulation

The species were modelled in Python before any game code existed. The first simulation showed that integral action was a lesson in name only: on the early plants, proportional control with a bias beat PI. That is why the Droopbell exists. It has three lags in series and a gain that differs from plant to plant, so neither a bias nor a high gain reaches the setpoint, and only integral action closes the gap. Later benches ran 40 plants per case in the real game engine to set prices and prime thresholds. One of them caught a timing bug that crashed PID loops at high clock rates.

## Engineering

- An interpreter for a subset of Python (lexer, parser, interpreter) written in JavaScript, with a per-operation tick-cost model.
- A deterministic simulation engine (explicit Euler, seeded randomness, no UI code), so every run reproduces and the tests can pin exact numbers.
- Runs in Chrome or Edge from plain JavaScript modules with no build step. CodeMirror for the script editor, KaTeX for the maths in the lessons, and sound synthesized in code.
- 322 automated tests, run in headless Chrome.

## My role

I came up with the game and its central idea: control theory as the core mechanic of a programming game. From the first concept to the finished game I made most of the design decisions about how it plays and feels, including the learning path from simple control to harder concepts, heat as the input that drives every plant, time pausing while no script runs, and the bot's name, look and motion. I playtested it throughout. The code, lessons, Field Guide, art and sound were written by Claude, Anthropic's AI model, from written specifications, one work package at a time. Each package was reviewed and tested before it was merged. The game's credits say the same.

## Status

Playable; the balance pass is in progress.

**[Play Root Locus in your browser](../../play/root-locus/index.html)** (Chrome or Edge on a computer). The full game saves your progress in your own browser and sends nothing anywhere; the preview above saves nothing.

## Skills

Control design (PID, anti-windup, Smith predictor, stabilization), simulation-driven design, writing specifications for AI-built software and reviewing it, teaching design.
