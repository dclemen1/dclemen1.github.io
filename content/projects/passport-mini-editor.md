---
title: Passport Mini Editor
order: 8
section: ai
description: An editor for the Fender Passport Mini amp, built by reverse-engineering its USB protocol, that loads a song's guitar tone from about 8,800 community presets in one click.
intro: Reverse-engineering an amp's USB protocol to replace a discontinued app.
card: A replacement for Fender's discontinued FUSE amp editor, built by reverse-engineering the amp's USB protocol from captured traffic. It finds a song's guitar tone among ~8,800 community presets and loads it onto the amp in one click.
result: Editing, song search, backup and restore work on the amp
tags: USB protocol analysis, Test design, JavaScript
areas: Testing, Software
picture: ../../assets/img/passport/editor.png
---

::: facts
When: 2026 (personal project)
Built with: Wireshark and USBPcap, Python, JavaScript with WebHID
Code by: Claude (Anthropic's AI model), directed and tested by me
:::

![The editor in demo mode, on settings recorded from the amp: the signal chain across the top (overdrive, amp, chorus, tape delay switched off, plate reverb), sliders for the amp and each effect, and the amp's 24 presets on the left](../../assets/img/passport/editor.png)

## The problem

The Fender Passport Mini is a small modelling guitar amp, set up from a PC over USB with Fender's FUSE app. Fender discontinued FUSE in 2020. It still runs but needs Microsoft Silverlight, and its online preset library is gone. I wanted a modern editor, and above all a quick way to get the tone for a song I want to play.

## Reverse-engineering the protocol

- Opened the amp to identify the hardware: an STM32F103 microcontroller handling USB and a Freescale DSP56725 doing the audio. The amp shows up as a USB HID control interface (64-byte reports) plus USB audio.
- Recorded FUSE talking to the amp with Wireshark and USBPcap, one labelled action per recording: 19 capture sessions covering the handshake, the full settings dump, front-panel events, every command FUSE sent, and sweeps of every control.
- Result: a documented protocol, a close variant of Fender's Mustang v1 protocol, with FUSE's full packet for 53 of the amp's 54 amp and effect models. Every claim in the protocol document names the capture that shows it.
- Clean-room approach: the protocol was learned from traffic only, never by decompiling FUSE. An open-source, GPL-licensed editor for related amps was used only as a source of facts, restated and never copied.

## Writing to the amp safely

The tools send only packets whose format appeared in a FUSE capture, and never firmware traffic. Every write test reads the change back from the amp. The first test sent 264 commands, all acknowledged. The first save-and-restore test saved two songs to the amp, then restored all 24 of its presets from the backup. All 26 writes read back exactly. The editor backs up all 24 of the amp's presets before the first save of each session.

## The editor

A web app for Chrome or Edge using WebHID (the browser's interface to USB devices), in plain JavaScript, served locally.

- Live editing with sliders for the amp and its four effects, with changes read back from the amp.
- Song search over a community archive of about 9,900 FUSE presets made for Fender's Mustang amps. A survey of the archive showed that 86.5% use only models the Passport has, so they convert directly; the rest need at least one substitute model. With duplicates merged, the index holds 8,843 entries, and a search takes about 20 ms.
- Forgiving search shaped by real use. It tolerates typos ("Reptillia" finds "Reptilia") and run-together words ("acdc" finds "AC/DC"), and it shows why each result matched.
- Try a preset live, save it to one of the amp's 24 slots, and back up or restore all of them.
- Every session is logged, packets and actions both, so bugs can be diagnosed from the log. A failed connect after power-on was traced to the amp's empty answer to the first hello. A capture of FUSE meeting the same empty answer confirmed the fix. The same logs exposed leaked event listeners that made the interface flicker.

## My role

I opened the amp, set up the capture rig, traced an early detection failure to a faulty USB cable, and ran every capture and every test on the amp. I set the safety rule: send the amp only commands that FUSE itself had sent. I made the product decisions too: song tones first, my own code rather than building on the GPL project, and sliders instead of knobs. The decoding, tools and editor code were written by Claude, Anthropic's AI model, within that rule, and I confirmed each step on the amp before the next one was built on it.

## Status

Editing, song search, save, backup and restore all work on the amp (November 2026). Next: building a preset when the library has none.

## Skills

USB protocol analysis (Wireshark, USBPcap, HID), embedded hardware identification, test design with read-back verification, WebHID and JavaScript, Python tooling, directing AI-built software and reviewing it.

<p class="disclaimer">Not affiliated with or endorsed by Fender.</p>
