---
title: Guitar tone editor for the Fender Passport Mini amp
order: 8
section: ai
description: An editor for the Fender Passport Mini amp, built by reverse-engineering its USB protocol, that loads a song's guitar tone from about 8,800 community presets in one click.
intro: Reverse-engineering an amp's USB protocol to replace a discontinued app.
card: A replacement for Fender's discontinued amp editor, built by reverse-engineering the amp's USB protocol. It finds a song's guitar tone among ~8,800 community presets and loads it in one click.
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

![The editor in demo mode: the signal chain across the top, sliders for the amp and each effect, and the amp's 24 presets on the left](../../assets/img/passport/editor.png)

## The problem

The Fender Passport Mini is a small guitar amp, set up from a PC with Fender's FUSE app. Fender discontinued FUSE in 2020, and its online preset library is gone. I wanted a modern editor, and above all a quick way to get the tone for a song I want to play.

## Reverse-engineering the protocol

- **Hardware.** I opened the amp and found an STM32F103 microcontroller handling USB and a Freescale DSP56725 doing the audio.
- **Captures.** I recorded FUSE talking to the amp with Wireshark, one labelled action per recording, over 19 sessions.
- **Result.** A documented protocol, with FUSE's full packet for 53 of the amp's 54 amp and effect models. Every claim in the document names the capture that shows it.
- **Clean room.** The protocol was learned from traffic only, never by decompiling FUSE. An open-source, GPL-licensed editor for related amps was used only as a source of facts, never copied.

## Writing to the amp safely

The tools send only packets whose format appeared in a FUSE capture, and never firmware traffic. Every write test reads the change back from the amp. The first sent 264 commands, all acknowledged. The first save-and-restore test made 26 writes, and all read back exactly. The editor backs up all 24 presets before the first save of each session.

## The editor

A web app for Chrome or Edge, in plain JavaScript, using WebHID (the browser's interface to USB devices).

- **Live editing** of the amp and its four effects, with changes read back from the amp.
- **Song search** over 8,843 community presets made for Fender's Mustang amps, in about 20 ms. Of the original archive, 86.5% use only models the Passport has; the rest need at least one substitute.
- **Forgiving matching.** "Reptillia" finds "Reptilia" and "acdc" finds "AC/DC", and each result shows why it matched.
- **Presets.** Try one live, save it to one of the amp's 24 slots, and back up or restore them all.
- **Logs.** Every session is recorded. The logs traced a failed connection after power-on to the amp's empty first reply, and a FUSE capture confirmed the fix.

## My role

I opened the amp, set up the capture rig, and ran every capture and every test on the amp. I set the safety rule: send only commands that FUSE itself had sent. I also made the product decisions: song tones first, my own code rather than building on the GPL project, and sliders instead of knobs. Claude, Anthropic's AI model, wrote the decoding, tools and editor code within that rule, and I confirmed each step on the amp before the next one was built on it.

## Status

Editing, song search, save, backup and restore all work on the amp (November 2026). Next: building a preset when the library has none.

<p class="disclaimer">Not affiliated with or endorsed by Fender.</p>
