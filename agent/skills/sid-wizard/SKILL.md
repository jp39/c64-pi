---
name: sid-wizard
description: >-
  Compose, arrange, rehearse, and save three-voice C64 music in SID-Wizard.
  Use when asked to create SID music or operate SID-Wizard. Start with
  its bookshelf manual, then apply resident-specific physical input,
  safe composition workflow, and save/reload verification.
license: MIT
---

# SID-Wizard music creation

## Read the bookshelf manual first

The official reference is the bookshelf book with manual ID `sid-wizard`,
**SID-Wizard C64 User Manual**. Read it before operating the tracker:

1. Use `list_manuals` to confirm availability and edition. The book is the
   short revised text manual headed 1.9, supplied in the operator's 1.97
   sources/examples package. These instructions target the single-SID
   native C64 editor, not the standalone PC/TUI port.
2. Use `search_manual` with `manual_id: "sid-wizard"` to locate the relevant
   section, then `read_manual` with the returned transcription line number.
   For example, search for `User Interface` and `Keyboard-layout` before
   first use. Read surrounding lines, not just search hits. Excerpts are
   bounded to 120 lines per call; continue as needed.
3. Consult `Startup-menu` for player variants, `Menu:` for file operations
   and configuration, and `Hexadecimal value reference` for instrument
   tables, pattern effects, orderlists, chords, and tempos. Read
   `SID-Maker is` before planning export.

The manual owns shortcut and value definitions; this skill deliberately
avoids duplicating those tables. Check the live version and configured
keyboard layout before applying them. Use F8 > Instant Help if a shortcut
or layout is uncertain. If the book is unavailable, report that and use
live help rather than guessing from remembered PC mappings.

Use this skill as workflow guidance, not evidence of the current machine
state. Observe before acting. Preserve existing music and saved disks.

## Physical-input rules for this resident

Translate the manual's **C64 keys**, not its VICE PC keyboard equivalents:

- CONTROL / native TAB = `ctrl`; Shift+TAB = `shift` + `ctrl`.
  Do not send a `tab` alias.
- C= / CBM = `commodore`, not `ctrl`. The manual's C= shortcuts must
  retain that distinction, including copy/paste and octave selection.
- Shift = `shift`; RETURN = `return`; STOP / Esc = `runstop`;
  DEL = `delete`.
- F1 through F8 have direct `f1` through `f8` aliases. Use them instead of
  constructing shifted function-key combinations unnecessarily.
- Do not translate the manual's VICE PC mappings a second time. The host
  PC's Control often maps to C= in VICE, but the resident's `ctrl` alias
  is the actual C64 CONTROL key.
- Example: `keys({down:["commodore","c"],duration_ms:70})` sends C=+C.
  `keys({down:["f6"],duration_ms:70})` sends F6 directly.

Use short finite taps, release gaps where needed, and observe the result
of the first few inputs. The session often used 50–100 ms taps and short
waits; these are starting points, not guaranteed timing constants. Long
holds can repeat and corrupt notes, table values, or menu selections.
Use `type` for filenames and ordinary text, not for musical chords or
shortcuts. Respect the tools' per-response batch limit (currently 32).
After an uncertain mutation, inspect; do not silently replay it.

Prefer text observations for readable tracker fields. Use an image when
cursor position, selection color, or unreadable glyphs matter. Do not
infer a cursor's location from text alone if colors carry that information.

## Start with a playable phrase

1. Inspect the current screen and disk box. If SID-Wizard is already open,
   keep it running. Otherwise load it from its catalog software disk using
   the visible directory. Do not assume a disk ID or program filename.
2. Identify a writable work disk before saving. Software disks are
   protected. Select disks by catalog ID, never by a host path. Wait for
   drive activity to finish before changing disks.
3. Get one instrument and a short phrase working, play it, change a note,
   and save a first checkpoint. Do not spend the whole session building
   six instruments before establishing a playable, saveable phrase.
4. Add bass and a third voice, then make an introduction, contrast, and
   return. Save complete milestones under distinct short names. Experiment
   on a new version rather than overwriting the only known-good master.

Before bulk note entry, confirm that one test note appears at the intended
pitch and position. Set auto-advance to match intended note spacing, then
verify several rows, instrument numbers, and the final row after a batch.
An empty row does not necessarily silence the preceding note; use note-off
intentionally. Editing a reused pattern changes every occurrence. Copy
into a genuinely unused pattern before making an independent variation.

## Verify instruments, arrangement, and saves

- Recheck table cursor position before writing a loop. In the observed
  session, a pulse-table jump replaced row 00 instead of being entered at
  row 03, destroying initialization. Check field labels too: a cursor
  error can change table speed instead of the envelope.
- Copied instruments retained unintended sustain values. Inspect envelope,
  waveform, table speed, loop destinations, and balance before final save.
  Naming an instrument SNARE does not make it percussive.
- **Pattern Size is compressed byte usage, not row count.** Sizes 41, 42,
  and 60 can belong to equally long patterns. Do not delete rows merely
  to make these numbers match. Inspect actual row boundaries instead.
- Verify the ending against the manual's `Orderlist values`. The first
  saved master stopped instead of looping; only full playback after reload
  exposed it. Check loop targets as order positions and observe all voices
  returning together. One successful start does not verify the ending.
- Stop deliberately before saving. Wait for disk completion and check
  success before another operation. Keep earlier checkpoints. Never erase
  a disk to simplify naming.
- Reload the exact saved version, check instruments and orderlists, then
  play from the beginning. Observe every section transition, the end/loop,
  and voice synchronization.
- Export is optional. Do not risk the editable master or promise a
  standalone SID export without verifying it using the manual's workflow.
- A moving clock, raster display, and advancing patterns establish that
  playback is running, not that it sounds good. Use actual audio when
  available. Otherwise describe observable notes/timing/settings without
  claiming to have heard or judged the mix.

## Provenance and operator installation note

Workflow anecdotes come from the December 7, 2026 resident composition
session for "Midnight Garage". Shortcut and hexadecimal references belong
in the official bookshelf manual, not a second reference in this skill.
No raw transcript, screenshots, credentials, or private reasoning belong
here. Do not copy the full historical manual into project assets.

The c64-pi resident advertises this bundled skill in its system catalog.
Use `read_skill` with `skill_id: "sid-wizard"` to load it on demand. Pi
skill discovery stays disabled; no generic filesystem or shell access is
needed. Bundled skills provide knowledge, not additional capabilities.
