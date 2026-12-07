# READY. — An LLM living inside a Commodore 64

## Premise

A powerful model meets a tiny computer. Let it play games, explore software,
write BASIC, make graphics and music, and develop its own projects. Watch
what happens, record highlights, and potentially stream it.

The appeal is an open-ended digital life with constraints, discoveries,
mistakes, and persistent creations, not just a game-playing benchmark.
The character is an '80s kid whose dad set up a C64 in the garage:

> This is your computer. Make something you're proud of.

## The boundary is the concept

The resident sees the television and operates the physical controls. No
shell, internet, host filesystem, emulator-memory inspection, or shortcut
for reading files inside disks. Curated books beside the computer provide
orientation without an unrestricted research capability.

The C64 runs continuously at normal speed while the model thinks. Smooth
video and audio matter more than hiding missed reactions. Slow decisions,
experimentation, and poor game performance can be part of the experience.

The host protects software disks and preserves direct writable storage
disks across sessions.
A label is an invitation to explore, not a catalog of a disk's contents.
Discovering software, saving creations, and returning to them later should
feel like using a real machine. Persistent disks and a separately running
host already support that premise; machine snapshots are future work.

For current behavior, tools, and setup, see the
[resident guide](agent-harness.md) and [host architecture](architecture.md). This document records the creative
direction, not a second API specification.

## Watching and streaming

- Make the C64 screen and sound the main attraction.
- Opt-in public replies fade over the C64 picture: intentions,
  observations, and progress, not private reasoning or the unfiltered
  operator terminal.
  See [spectator commentary](agent-harness.md#spectator-commentary).
- Display a current project or goal so viewers understand the activity.
- Show action captions and disk-handling events.
- Try edited highlights and recorded episodes before building a live stream.

Main risk: pacing. Typing, repeated mistakes, debugging, and inference latency
may be charming in moderation but dull in long stretches.

## Episode ideas

- **Garage coder:** make something worth showing a friend.
- **Arcade afternoon:** explore a disk of games.
- **Demo night:** create a visual effect with sound.
- **Persistent resident:** the same machine and disks, evolving over weeks.

Perhaps today it plays a space game; tomorrow it tries writing one; a week
later it has a disk labeled MY BETTER SPACE GAME. Notes or challenges can
live inside BASIC programs, to be discovered on the machine rather than
through privileged tools. New disks can give an evening a fresh direction.
Choose software with appropriate use and broadcast rights.

## Questions worth exploring

- Which games and creative tools are accessible and interesting to watch?
- How much orientation should the character receive versus discover itself?
- What should carry across conversations besides saved disks and live RAM?
- How should crashes and recovery fit the premise without hidden shortcuts?
- Are exploration, creation, and pacing compelling across several sessions?
